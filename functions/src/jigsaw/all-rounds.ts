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
  /** whether the public rounds of this jigsaw are in the list for whoever asks (`me`): it is neither private nor hidden, and they may see it */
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
 * **The public rounds** (scope `public`): reads the rounds with a piece moved, the last worked on first, until about `ALL_PAGE` answers are made (or the reads are used up), and gives each round that is public (`Plays.listedPublic`) of a jigsaw that is
 * listed for the asker to `answer`, which says what it is in the answer (nothing, one or more). **Never a private round, the asker's own not either**: those are in the scope `mine`. An admin is shown no more than others. `next` is what to ask `before` for
 * more (left out: there is no more); `fields` are the only fields of a round that are read, where the answer needs no more (`select`); an answer can hold fewer (also none) and still have one, when much of what was read is not for the list.
 */
async function readListed<T>(plays: PlayStore, deps: RoundListDeps, me: string | undefined, before: number | undefined, answer: (round: ListedRound) => Promise<T[]>, fields?: readonly string[]): Promise<{ items: T[]; next?: number }> {
  /** the jigsaws asked about so far (nothing: it is gone), and whether the rounds of others of it are listed */
  const known = new Map<string, { jigsaw: JigsawSpec; forAll: boolean } | undefined>();
  const items: T[] = [];
  let next = before;
  for (let asked = 0; asked < ALL_READS; asked++) {
    const read = await plays.latest(ALL_READ, next, fields);
    const open = read.rounds.filter((r) => Plays.listedPublic(r.play));
    const unknown = [...new Set(open.map((r) => r.jigsawId))].filter((id) => !known.has(id));
    for (const id of unknown) known.set(id, undefined);
    if (unknown.length) {
      await Promise.all((await deps.jigsaws(unknown)).map(async (jigsaw) => known.set(jigsaw.id, { jigsaw, forAll: await deps.listed(jigsaw, me) })));
    }
    for (const r of open) {
      const found = known.get(r.jigsawId);
      if (found?.forAll) items.push(...(await answer({ jigsawId: r.jigsawId, play: r.play, ...found })));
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

/** The two lists of rounds, one component and one reader (`rounds-and-plays.md`, "Two lists of rounds"): what the Rounds page asks for, and what My rounds asks for. */
type Scope = "public" | "mine";

/** The `scope` of a request: `public` when none is said; false when another is (it is answered 400). */
function scopeOf(req: express.Request, res: express.Response): Scope | false {
  const scope = req.query.scope === undefined ? "public" : req.query.scope;
  if (scope === "public" || scope === "mine") return scope;
  return bad(res, "`scope` is public or mine."), false;
}

/** The asker of the scope `mine`: it is their own rounds, so there must be one (401 otherwise). */
function askerOfMine(req: express.Request, res: express.Response): string | false {
  const me = askerOf(req);
  return me ?? (bad(res, "Say who you are to see your own rounds.", 401), false);
}

/**
 * **Scope `mine`, the rounds**: all of the asker's own rounds, public and private, a piece moved in them, the last worked on first, `ALL_PAGE` at a time (`next` is the `before` of the rest, as everywhere). Never another player's round.
 * A round whose jigsaw is gone is left out.
 */
async function readMine(plays: PlayStore, deps: RoundListDeps, me: string, before: number | undefined): Promise<{ games: UserGame[]; next?: number }> {
  const own = (await plays.listOfUser(me))
    .filter((r) => !r.play.fresh && (before === undefined || Plays.lastActive(r.play) < before))
    .sort((a, b) => Plays.lastActive(b.play) - Plays.lastActive(a.play));
  const part = own.slice(0, ALL_PAGE);
  const jigsaws = new Map((await deps.jigsaws([...new Set(part.map((r) => r.jigsawId))])).map((j) => [j.id, j]));
  const games = await Promise.all(part.flatMap((r) => (jigsaws.has(r.jigsawId) ? [deps.noShare(jigsaws.get(r.jigsawId)!).then((noShare) => gameOf(r.play, jigsaws.get(r.jigsawId)!, noShare))] : [])));
  return { games, ...(own.length > ALL_PAGE ? { next: Plays.lastActive(part[part.length - 1].play) } : {}) };
}

/**
 * **Scope `mine`, the challenges**: every challenge the asker has a finished round in, whatever its visibility, so **both players of a private challenge have it on their list**. The rounds of a challenge are the asker's own, **the rounds in its
 * circle** (they share its `challengeId`: a friend's private round too, `Challenges.inCircle`; nothing of a jigsaw that may not be shared) and the public rounds of jigsaws listed for the asker; two or more finished rounds make a challenge.
 * A challenge stands where its latest round does, and is listed once; `ALL_PAGE` at a time, `before` and `next` as in the rounds.
 */
async function readMineChallenges(plays: PlayStore, deps: RoundListDeps, me: string, before: number | undefined): Promise<{ challenges: ChallengeCard[]; next?: number }> {
  const finished = (await plays.listOfUser(me)).filter((r) => Challenges.counts(r.play));
  const jigsaws = new Map((await deps.jigsaws([...new Set(finished.map((r) => r.jigsawId))])).map((j) => [j.id, j]));
  // the asker's finished rounds, by picture and number of pieces: one question about all the rounds of that size for each
  const sizes = new Map<string, { jigsaw: JigsawSpec; total: number; own: PlaySpec[] }>();
  for (const { jigsawId, play } of finished) {
    const jigsaw = jigsaws.get(jigsawId);
    if (!jigsaw) continue;
    const key = `${jigsawId}/${play.total}`;
    sizes.set(key, { jigsaw, total: play.total, own: [...(sizes.get(key)?.own ?? []), play] });
  }
  const found: { at: number; id: string; card: ChallengeCard }[] = [];
  await Promise.all(
    [...sizes.values()].map(async ({ jigsaw, total, own }) => {
      const [all, forAll, noShare] = await Promise.all([plays.ofSize(jigsaw.id, total), deps.listed(jigsaw, me), deps.noShare(jigsaw)]);
      const covered = new Set<string>();
      for (const lead of own) {
        if (covered.has(lead.id)) continue;
        const mine = own.filter((p) => Challenges.same(jigsaw, p, lead)); // the asker's rounds in this challenge (one size and difficulty)
        for (const p of mine) covered.add(p.id);
        const circle = noShare ? new Set<string>() : Challenges.circleOf(mine);
        const seen = all.filter((p) => Challenges.same(jigsaw, p, lead) && (p.userId === me || Challenges.inCircle(p, circle) || (forAll && Plays.listedPublic(p))));
        const head = Challenges.head(seen);
        const listing = Challenges.listing(jigsaw, seen, me);
        if (!head || !listing) continue;
        const { jigsawId: _same, rounds, ...card } = listing;
        found.push({ at: Plays.lastActive(head), id: head.id, card: { ...card, jigsaw: gameOf(head, jigsaw, noShare).jigsaw, rounds: rounds.map((p) => Plays.publicOf(p, jigsaw)) } });
      }
    }),
  );
  found.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
  const rest = before === undefined ? found : found.filter((f) => f.at < before);
  const part = rest.slice(0, ALL_PAGE);
  return { challenges: part.map((f) => f.card), ...(rest.length > ALL_PAGE ? { next: part[part.length - 1].at } : {}) };
}

/**
 * The rounds, `/jigsaw-rounds`: GET ?scope=&before=: `{games, next?}`, the last worked on first, about `ALL_PAGE` at a time. **`scope=public`** (what none says, the Rounds page): the public rounds of all the players (`Plays.listedPublic`) on the
 * jigsaws that are listed for whoever asks, **never a private one, the asker's own not either**. **`scope=mine`** (My rounds): all of the asker's own rounds, public and private, and no other player's (401 when nobody says who asks). `next` is what to send as `before` for more.
 */
export function allRoundsRouter(plays: PlayStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    const scope = scopeOf(req, res);
    if (before === false || scope === false) return;
    if (scope === "mine") {
      const me = askerOfMine(req, res);
      return me === false ? undefined : void res.json(await readMine(plays, deps, me, before));
    }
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
 * The challenges, `/jigsaw-challenges`: GET ?scope=&before=: `{challenges, next?}`, **one entry for each challenge: the finished rounds of one picture with the same number of pieces and the same difficulty, two or more** (`Challenges`), the one
 * with the latest work first, about `ALL_PAGE` at a time. **`scope=public`** (what none says): only public rounds of jigsaws listed for the asker count, the asker's own private ones not either. **`scope=mine`**: every challenge the asker has a finished
 * round in, private ones too, with the asker's own rounds, the rounds in its circle (`challengeId`) and the public ones (`readMineChallenges`). The shortest time first; a challenge of fewer than two such rounds is not listed. The public ones are read in the
 * same batches as the rounds, a challenge met when its latest round is (`Challenges.head`), so each is listed once and in its place. `before` and `next` are as in the rounds.
 */
export function challengesRouter(plays: PlayStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  // GET /:jigsawId/:playId: `{rounds}`, **the whole challenge of that round** (the page of a challenge), the shortest time first. `Challenges.results`: the finished rounds of that size and difficulty that the asker may see: their own, the rounds in
  // the circle of that round (they share its `challengeId`, private too) and the public rounds of a jigsaw that is listed for the asker, and the round itself when it is finished: **whoever holds the id of a round sees it** (the link is the right to it).
  // Nothing of a jigsaw that may not be shared.
  router.get("/:jigsawId/:playId", async (req, res) => {
    const me = askerOf(req);
    const [jigsaw] = await deps.jigsaws([req.params.jigsawId]);
    const lead = jigsaw && (await plays.get(jigsaw.id, req.params.playId))?.play;
    if (!jigsaw || !lead || (await deps.noShare(jigsaw))) return bad(res, "No such challenge.", 404);
    const forAll = await deps.listed(jigsaw, me);
    const circle = Challenges.circleOf([lead]);
    const seen = (await plays.ofSize(jigsaw.id, lead.total)).filter((p) => p.id === lead.id || p.userId === me || Challenges.inCircle(p, circle) || (Plays.listedPublic(p) && forAll));
    res.json({ rounds: Challenges.results(jigsaw, lead, seen).map((p) => Plays.publicOf(p, jigsaw)) });
  });
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    const scope = scopeOf(req, res);
    if (before === false || scope === false) return;
    if (scope === "mine") {
      const mine = askerOfMine(req, res);
      return mine === false ? undefined : void res.json(await readMineChallenges(plays, deps, mine, before));
    }
    const me = askerOf(req);
    /** the rounds of a jigsaw with a number of pieces, asked once however many of them are met */
    const asked = new Map<string, Promise<PlaySpec[]>>();
    const { items: challenges, next } = await readListed<ChallengeCard>(plays, deps, me, before, async ({ jigsawId, play, jigsaw, forAll }) => {
      if (!Challenges.counts(play)) return []; // a round that is not finished is in no challenge: nothing more is read for it
      const key = `${jigsawId}/${play.total}`;
      if (!asked.has(key)) asked.set(key, plays.ofSize(jigsawId, play.total));
      // the rounds of this challenge that the asker may see, by the very test of the list of rounds: public ones only
      const seen = (await asked.get(key)!).filter((p) => Challenges.same(jigsaw, p, play) && Plays.listedPublic(p) && forAll);
      if (Challenges.head(seen)?.id !== play.id) return []; // listed with its latest round (and not at all when there is only one), not again with an older one
      const { jigsawId: _same, rounds, ...card } = Challenges.listing(jigsaw, seen, me)!;
      const { jigsaw: named } = gameOf(play, jigsaw, await deps.noShare(jigsaw));
      return [{ ...card, jigsaw: named, rounds: rounds.map((p) => Plays.publicOf(p, jigsaw)) }];
    }, Challenges.FIELDS); // a round is read with the fields the list uses only
    res.json({ challenges, ...(next !== undefined ? { next } : {}) });
  });
  return router;
}
