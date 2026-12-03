import express from "express";
import { ChallengeListing, Challenges, JigsawSpec, PlaySpec, Plays } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import { PlayStore, UserGame, gameOf } from "./plays";

// Everybody's rounds (`/play/rounds`), as the rounds themselves and as challenges. Both read the rounds worked on last a batch at a time and keep what the asker may see; they differ in what one answer holds.

/** About how many are answered at a time, how many rounds are read in one question, and how many questions one answer asks at most (many may be left out: private, or of a picture that is not public). */
const ALL_PAGE = 20;
const ALL_READ = 20;
const ALL_READS = 5;

/** What the lists of everybody's rounds ask of the rest of the service. */
export interface RoundListDeps {
  jigsaws: (ids: readonly string[]) => Promise<JigsawSpec[]>;
  /** whether the rounds of others of this jigsaw are in the list for whoever asks (`me`): it is neither private nor hidden, and they may see it */
  listed: (jigsaw: JigsawSpec, me: string | undefined) => Promise<boolean>;
  /** whether nothing of this jigsaw may be shared */
  noShare: (jigsaw: JigsawSpec) => Promise<boolean>;
}

/** A round that the asker may see in a list, with its jigsaw and whether the rounds of others of that jigsaw are listed for the asker. */
interface ListedRound {
  jigsawId: string;
  play: PlaySpec;
  jigsaw: JigsawSpec;
  forAll: boolean;
}

/**
 * Reads the rounds with a piece moved, the last worked on first, until about `ALL_PAGE` answers are made (or the reads are used up), and gives each round the asker may see to `answer`, which says what it is in the answer (nothing, one or more). The
 * rounds of others are those that are not private, of jigsaws that are listed for the asker; **the asker's own are always there**, private or not and whatever the jigsaw is. An admin is shown no more than others. `next` is what to ask `before` for
 * more (left out: there is no more); `fields` are the only fields of a round that are read, where the answer needs no more (`select`); an answer can hold fewer (also none) and still have one, when much of what was read is not for the list.
 */
async function readListed<T>(plays: PlayStore, deps: RoundListDeps, me: string | undefined, before: number | undefined, answer: (round: ListedRound) => Promise<T[]>, fields?: readonly string[]): Promise<{ items: T[]; next?: number }> {
  /** the jigsaws asked about so far (nothing: it is gone), and whether the rounds of others of it are listed */
  const known = new Map<string, { jigsaw: JigsawSpec; forAll: boolean } | undefined>();
  const items: T[] = [];
  let next = before;
  for (let asked = 0; asked < ALL_READS; asked++) {
    const read = await plays.latest(ALL_READ, next, fields);
    const open = read.rounds.filter((r) => Plays.listedForAll(r.play, me));
    const unknown = [...new Set(open.map((r) => r.jigsawId))].filter((id) => !known.has(id));
    for (const id of unknown) known.set(id, undefined);
    if (unknown.length) {
      await Promise.all((await deps.jigsaws(unknown)).map(async (jigsaw) => known.set(jigsaw.id, { jigsaw, forAll: await deps.listed(jigsaw, me) })));
    }
    for (const r of open) {
      const found = known.get(r.jigsawId);
      if (found && (r.play.userId === me || found.forAll)) items.push(...(await answer({ jigsawId: r.jigsawId, play: r.play, ...found })));
    }
    next = read.next;
    if (next === undefined || items.length >= ALL_PAGE) break;
  }
  return { items, ...(next !== undefined ? { next } : {}) };
}

/** The `before` of a request: a time in milliseconds, or none. */
function beforeOf(req: express.Request, res: express.Response): number | undefined | false {
  const before = req.query.before === undefined ? undefined : Number(req.query.before);
  if (before !== undefined && !(Number.isSafeInteger(before) && before > 0)) return bad(res, "`before` is a time in milliseconds."), false;
  return before;
}

/**
 * Everybody's rounds, `/jigsaw-rounds`: GET ?before=: `{games, next?}`, the rounds of all the players, the last worked on first, about `ALL_PAGE` at a time: the public ones (`Plays.listedForAll`) on the jigsaws that are
 * listed for whoever asks, and **always their own**, private or not and whatever the jigsaw is. `next` is what to send as `before` for more (see `readListed`).
 */
export function allRoundsRouter(plays: PlayStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    if (before === false) return;
    const { items: games, next } = await readListed(plays, deps, askerOf(req), before, async (r) => [gameOf(r.play, r.jigsaw, await deps.noShare(r.jigsaw))]);
    res.json({ games, ...(next !== undefined ? { next } : {}) });
  });
  return router;
}

/** One challenge as it is answered: the rules of the list are `Challenges`; the picture is named as in a list of rounds, and the rounds are told as everybody is told a round. */
export interface ChallengeCard extends Omit<ChallengeListing, "rounds" | "jigsawId"> {
  jigsaw: UserGame["jigsaw"];
  rounds: PlaySpec[];
}

/**
 * Everybody's challenges, `/jigsaw-challenges`: GET ?before=: `{challenges, next?}`, **one entry for each challenge: the finished rounds of one picture with the same number of pieces and the same difficulty, two or more** (`Challenges`), the one
 * with the latest work first, about `ALL_PAGE` at a time. A challenge has the rounds that **the asker may see** (the same as in everybody's rounds: others' public rounds of jigsaws listed for the asker, and always the asker's own), the shortest time
 * first; a challenge of fewer than two such rounds is not listed. It is read in the same batches as the rounds, a challenge met when its latest round is (`Challenges.head`), so each is listed once and in its place. `before` and `next`
 * are as in everybody's rounds.
 */
export function challengesRouter(plays: PlayStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  // GET /:jigsawId/:playId: `{rounds}`, **the whole challenge of that round** (the page of a challenge), the shortest time first. `Challenges.results`: the finished rounds of that size and difficulty that the asker may see (the same test as the lists:
  // others' public rounds of a jigsaw that is listed for the asker, and always their own), and the round itself when it is finished: **whoever holds the id of a round sees it** (the link is the right to it). Nothing of a jigsaw that may not be shared.
  router.get("/:jigsawId/:playId", async (req, res) => {
    const me = askerOf(req);
    const [jigsaw] = await deps.jigsaws([req.params.jigsawId]);
    const lead = jigsaw && (await plays.get(jigsaw.id, req.params.playId))?.play;
    if (!jigsaw || !lead || (await deps.noShare(jigsaw))) return bad(res, "No such challenge.", 404);
    const forAll = await deps.listed(jigsaw, me);
    const seen = (await plays.ofSize(jigsaw.id, lead.total)).filter((p) => p.id === lead.id || (Plays.listedForAll(p, me) && (p.userId === me || forAll)));
    res.json({ rounds: Challenges.results(jigsaw, lead, seen).map((p) => Plays.publicOf(p, jigsaw)) });
  });
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    if (before === false) return;
    const me = askerOf(req);
    /** the rounds of a jigsaw with a number of pieces, asked once however many of them are met */
    const asked = new Map<string, Promise<PlaySpec[]>>();
    const { items: challenges, next } = await readListed<ChallengeCard>(plays, deps, me, before, async ({ jigsawId, play, jigsaw, forAll }) => {
      if (!Challenges.counts(play)) return []; // a round that is not finished is in no challenge: nothing more is read for it
      const key = `${jigsawId}/${play.total}`;
      if (!asked.has(key)) asked.set(key, plays.ofSize(jigsawId, play.total));
      // the rounds of this challenge that the asker may see, by the very test of the list of rounds
      const seen = (await asked.get(key)!).filter((p) => Challenges.same(jigsaw, p, play) && Plays.listedForAll(p, me) && (p.userId === me || forAll));
      if (Challenges.head(seen)?.id !== play.id) return []; // listed with its latest round (and not at all when there is only one), not again with an older one
      const { jigsawId: _same, rounds, ...card } = Challenges.listing(jigsaw, seen, me)!;
      const { jigsaw: named } = gameOf(play, jigsaw, await deps.noShare(jigsaw));
      return [{ ...card, jigsaw: named, rounds: rounds.map((p) => Plays.publicOf(p, jigsaw)) }];
    }, Challenges.FIELDS); // a round is read with the fields the list uses only
    res.json({ challenges, ...(next !== undefined ? { next } : {}) });
  });
  return router;
}
