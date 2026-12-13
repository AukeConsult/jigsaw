import express from "express";
import { ChallengeListing, ChallengeSpec, Challenges, JigsawSpec, JigsawUsers, PlaySpec, Plays } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import type { ChallengeStore } from "./challenge-store";
import { PlayStore, UserGame, gameOf, namedJigsaw } from "./plays";
import { REASONS } from "../models/shared/reasons";

// Everybody's rounds (`/play/rounds`) and their challenges. The rounds are read the last worked on first, a batch at a time, keeping what the asker may see; the challenges are read from their documents (`ChallengeSpec`).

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
  /** the ids of the pictures of an account whose rounds can be in a list for `me`: those with a finished public round (the counts say which), and those `me` has a round on */
  playedOf: (account: string, me: string | undefined) => Promise<string[]>;
}

/**
 * **The public rounds** (scope `public`): reads the rounds with a piece moved, the last worked on first, until about `ALL_PAGE` answers are made (or the reads are used up), and gives each round that is public (`Plays.listedPublic`), **another's only when finished** (`Plays.worthListing`), of a jigsaw that is
 * listed for the asker to `answer`. **Never a private round, the asker's own not either**: those are in the scope `mine`. An admin is shown no more than others. `next` is what to ask `before` for
 * more (left out: there is no more); an answer can hold fewer (also none) and still have one, when much of what was read is not for the list.
 */
async function readListed(plays: PlayStore, deps: RoundListDeps, me: string | undefined, before: number | undefined): Promise<{ items: { play: PlaySpec; jigsaw: JigsawSpec }[]; next?: number }> {
  /** the jigsaws asked about so far (nothing: it is gone), and whether the rounds of others of it are listed */
  const known = new Map<string, { jigsaw: JigsawSpec; forAll: boolean } | undefined>();
  const items: { play: PlaySpec; jigsaw: JigsawSpec }[] = [];
  let next = before;
  for (let asked = 0; asked < ALL_READS; asked++) {
    const read = await plays.latest(ALL_READ, next);
    const open = read.rounds.filter((r) => Plays.listedPublic(r.play) && Plays.worthListing(r.play, me));
    const unknown = [...new Set(open.map((r) => r.jigsawId))].filter((id) => !known.has(id));
    for (const id of unknown) known.set(id, undefined);
    if (unknown.length) {
      await Promise.all((await deps.jigsaws(unknown)).map(async (jigsaw) => known.set(jigsaw.id, { jigsaw, forAll: await deps.listed(jigsaw, me) })));
    }
    for (const r of open) {
      const found = known.get(r.jigsawId);
      if (found?.forAll) items.push({ play: r.play, jigsaw: found.jigsaw });
    }
    next = read.next;
    if (next === undefined || items.length >= ALL_PAGE) break;
  }
  return { items, ...(next !== undefined ? { next } : {}) };
}

/** The played pictures of an account whose public rounds are in the lists for whoever asks. */
async function listedOf(deps: RoundListDeps, account: string, me: string | undefined): Promise<JigsawSpec[]> {
  const jigsaws = await deps.jigsaws(await deps.playedOf(account, me));
  const listed = await Promise.all(jigsaws.map((jigsaw) => deps.listed(jigsaw, me)));
  return jigsaws.filter((_, i) => listed[i]);
}

/** **The games on one account's pictures** (`/play/<alias>/rounds`): the same rules as everybody's (`readListed`), read picture by picture, since those of one account are few among all. */
async function readAccount(plays: PlayStore, deps: RoundListDeps, account: string, me: string | undefined, before: number | undefined): Promise<{ games: UserGame[]; next?: number }> {
  const found = await Promise.all((await listedOf(deps, account, me)).map(async (jigsaw) => (await plays.list(jigsaw.id)).filter((p) => !p.fresh && Plays.listedPublic(p) && Plays.worthListing(p, me)).map((play) => ({ play, jigsaw }))));
  const all = found
    .flat()
    .filter((r) => before === undefined || Plays.lastActive(r.play) < before)
    .sort((a, b) => Plays.lastActive(b.play) - Plays.lastActive(a.play));
  const part = all.slice(0, ALL_PAGE);
  const games = await Promise.all(part.map(async (r) => gameOf(r.play, r.jigsaw, await deps.noShare(r.jigsaw))));
  return { games, ...(all.length > ALL_PAGE ? { next: Plays.lastActive(part[part.length - 1].play) } : {}) };
}

/** The `account` of a request: the one whose pictures the list is about, or none; false when it is not an id. */
function accountOfList(req: express.Request, res: express.Response): string | undefined | false {
  const { account } = req.query;
  if (account === undefined) return undefined;
  if (typeof account === "string" && !JigsawUsers.idError(account)) return account;
  return bad(res, "`account` is the id of an account."), false;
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
  return me ?? (bad(res, "Say who you are to see your own games.", 401), false);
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
 * The rounds, `/jigsaw-rounds`: GET ?scope=&before=: `{games, next?}`, the last worked on first, about `ALL_PAGE` at a time. **`scope=public`** (what none says, the Rounds page): the public rounds of all the players (`Plays.listedPublic`) on the
 * jigsaws that are listed for whoever asks, **never a private one, the asker's own not either**. **`scope=mine`** (My rounds): all of the asker's own rounds, public and private, and no other player's (401 when nobody says who asks). `next` is what to send as `before` for more.
 */
export function allRoundsRouter(plays: PlayStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    const scope = scopeOf(req, res);
    const account = accountOfList(req, res);
    if (before === false || scope === false || account === false) return;
    if (scope === "mine") {
      const me = askerOfMine(req, res);
      return me === false ? undefined : void res.json(await readMine(plays, deps, me, before));
    }
    if (account) return void res.json(await readAccount(plays, deps, account, askerOf(req), before));
    const { items, next } = await readListed(plays, deps, askerOf(req), before);
    const games = await Promise.all(items.map(async (r) => gameOf(r.play, r.jigsaw, await deps.noShare(r.jigsaw))));
    res.json({ games, ...(next !== undefined ? { next } : {}) });
  });
  return router;
}

/** One challenge as it is answered: the rules of the list are `Challenges`; the picture is named as in a list of rounds, and the rounds are told as everybody is told a round. */
export interface ChallengeCard extends Omit<ChallengeListing, "rounds" | "jigsawId"> {
  jigsaw: UserGame["jigsaw"];
  rounds: PlaySpec[];
}

/** The finished rounds of the asker, by the challenge they are in (`challengeId`): what tells which round is theirs in each. */
function byChallenge(rounds: readonly PlaySpec[]): Map<string, PlaySpec[]> {
  const found = new Map<string, PlaySpec[]>();
  for (const p of rounds) if (p.challengeId && Challenges.counts(p)) found.set(p.challengeId, [...(found.get(p.challengeId) ?? []), p]);
  return found;
}

/** The round of the asker that is their best in a challenge (the one their Challenge button shares), or none. */
const bestOf = (own: readonly PlaySpec[] | undefined): string | undefined => (own?.length ? Challenges.ranked(own)[0].id : undefined);

/** A public challenge as everybody sees it in a list: the picture, its public rounds, and which of them is the asker's best. */
async function openCard(deps: RoundListDeps, challenge: ChallengeSpec, jigsaw: JigsawSpec, mine: ReadonlyMap<string, PlaySpec[]>): Promise<ChallengeCard> {
  const { jigsawId: _same, rounds, ...card } = Challenges.card(challenge, challenge.open!, bestOf(mine.get(challenge.id)?.filter((p) => !Plays.isPrivate(p, jigsaw))));
  return { ...card, jigsaw: namedJigsaw(jigsaw, await deps.noShare(jigsaw)), rounds: rounds.map((p) => Plays.publicOf(p, jigsaw)) };
}

/** Whether a challenge is in the list of everybody: public, with two public finished rounds, on a jigsaw that is listed. */
const inPublicList = (challenge: ChallengeSpec): boolean => !!challenge.open && Challenges.isListed(challenge);

/** **The challenges on one account's pictures**: those the rounds of its pictures are part of, under the same rules as everybody's, the latest work first. */
async function readAccountChallenges(plays: PlayStore, challenges: ChallengeStore, deps: RoundListDeps, account: string, me: string | undefined, before: number | undefined): Promise<{ challenges: ChallengeCard[]; next?: number }> {
  const jigsaws = new Map((await listedOf(deps, account, me)).map((j) => [j.id, j]));
  const refs = (await Promise.all([...jigsaws.keys()].map((id) => plays.challenged(id)))).flat().flatMap((r) => (r.challengeOwner ? [{ ownerId: r.challengeOwner, id: r.challengeId }] : []));
  const mine = byChallenge(me ? (await plays.listOfUser(me)).map((r) => r.play) : []);
  const found = (await challenges.many(refs))
    .filter((c) => inPublicList(c) && jigsaws.has(c.jigsawId) && (before === undefined || c.listedAt! < before))
    .sort((a, b) => b.listedAt! - a.listedAt!);
  const part = found.slice(0, ALL_PAGE);
  const cards = await Promise.all(part.map((c) => openCard(deps, c, jigsaws.get(c.jigsawId)!, mine)));
  return { challenges: cards, ...(found.length > ALL_PAGE ? { next: part[part.length - 1].listedAt } : {}) };
}

/**
 * **Scope `public`, the challenges**: the challenges that are in everybody's list (`ChallengeSpec.listedAt`: a public challenge with two or more public finished rounds), the latest work first, read from their documents a batch at a time, keeping those of jigsaws
 * that are listed for the asker. **Only public rounds are in it** (`ChallengeSpec.open`), the asker's own private ones not either.
 */
async function readOpenChallenges(plays: PlayStore, challenges: ChallengeStore, deps: RoundListDeps, me: string | undefined, before: number | undefined): Promise<{ challenges: ChallengeCard[]; next?: number }> {
  const own = me ? (await plays.listOfUser(me)).map((r) => r.play) : [];
  const mine = byChallenge(own);
  const cards: ChallengeCard[] = [];
  let next = before;
  for (let asked = 0; asked < ALL_READS; asked++) {
    const batch = await challenges.listed(ALL_READ, next);
    const jigsaws = new Map((await deps.jigsaws([...new Set(batch.map((c) => c.jigsawId))])).map((j) => [j.id, j]));
    for (const challenge of batch) {
      const jigsaw = jigsaws.get(challenge.jigsawId);
      if (!jigsaw || !inPublicList(challenge) || !(await deps.listed(jigsaw, me))) continue;
      cards.push(await openCard(deps, challenge, jigsaw, mine));
    }
    next = batch.length === ALL_READ ? batch[batch.length - 1].listedAt : undefined;
    if (next === undefined || cards.length >= ALL_PAGE) break;
  }
  return { challenges: cards, ...(next !== undefined ? { next } : {}) };
}

/**
 * **Scope `mine`, the challenges**: every challenge the asker has a finished round in, whatever its visibility (**both players of a private challenge have it on their list**), found by their own rounds (each carries the
 * challenge it is in, and whose it is: `challengeId`, `challengeOwner`) and read from the documents (not those without a clock). A challenge of a jigsaw that may not be shared shows only the asker's own rounds. Two finished rounds or more make a challenge;
 * the latest work first, `ALL_PAGE` at a time, `before` and `next` as in the rounds.
 */
async function readMineChallenges(plays: PlayStore, challenges: ChallengeStore, deps: RoundListDeps, me: string, before: number | undefined): Promise<{ challenges: ChallengeCard[]; next?: number }> {
  const own = byChallenge((await plays.listOfUser(me)).map((r) => r.play));
  const refs = new Map<string, { ownerId: string; id: string }>();
  for (const rounds of own.values()) for (const p of rounds) if (p.challengeOwner) refs.set(`${p.challengeOwner}/${p.challengeId}`, { ownerId: p.challengeOwner, id: p.challengeId! });
  const documents = await challenges.many([...refs.values()]);
  const jigsaws = new Map((await deps.jigsaws([...new Set(documents.map((c) => c.jigsawId))])).map((j) => [j.id, j]));
  const found: { at: number; id: string; card: ChallengeCard }[] = [];
  for (const challenge of documents) {
    const jigsaw = jigsaws.get(challenge.jigsawId);
    if (!jigsaw || !challenge.timed) continue; // a challenge is against the clock (`Challenges.timed`)
    const noShare = await deps.noShare(jigsaw);
    const rounds = own.get(challenge.id) ?? [];
    const summary = noShare ? Challenges.summarize(challenge.id, rounds, jigsaw) : challenge.all;
    if (!summary || summary.count < Challenges.MIN) continue;
    const { jigsawId: _same, rounds: top, ...card } = Challenges.card(challenge, summary, bestOf(rounds));
    found.push({ at: summary.lastAt, id: challenge.id, card: { ...card, jigsaw: namedJigsaw(jigsaw, noShare), rounds: top.map((p) => Plays.publicOf(p, jigsaw)) } });
  }
  found.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
  const rest = before === undefined ? found : found.filter((f) => f.at < before);
  const part = rest.slice(0, ALL_PAGE);
  return { challenges: part.map((f) => f.card), ...(rest.length > ALL_PAGE ? { next: part[part.length - 1].at } : {}) };
}

/**
 * The challenges, `/jigsaw-challenges`: GET ?scope=&before=: `{challenges, next?}`, **one entry for each challenge document** (`ChallengeSpec`: always rounds with the same cut and difficulty, two or more finished), the one
 * with the latest work first, about `ALL_PAGE` at a time. **`scope=public`** (what none says): the challenges with two or more public finished rounds, of jigsaws listed for the asker, with their public rounds only
 * (`readOpenChallenges`). **`scope=mine`**: every challenge the asker has a finished round in, private ones too (`readMineChallenges`). The shortest time first. `before` and `next` are as in the rounds.
 */
export function challengesRouter(plays: PlayStore, challenges: ChallengeStore, deps: RoundListDeps): express.Router {
  const router = apiRouter();
  // GET /:jigsawId/:playId: `{rounds, private}` (`private`: whether the challenge, or the round that would make one, is private: what a round that takes it is), **the whole challenge of that round** (the page of a challenge), the shortest time first: every finished round that carries the challenge id of that round (`Challenges.results`), private ones too:
  // **whoever holds the id of a round sees the challenge it is in** (the link is the right to it). A round that is in no challenge is a result alone, when it is finished. Nothing of a jigsaw that may not be shared.
  router.get("/:jigsawId/:playId", async (req, res) => {
    const [jigsaw] = await deps.jigsaws([req.params.jigsawId]);
    const lead = jigsaw && (await plays.get(jigsaw.id, req.params.playId))?.play;
    if (!jigsaw || !lead || (await deps.noShare(jigsaw))) return bad(res, REASONS.noChallenge, 404);
    const rounds = lead.challengeId ? await plays.ofChallenge(jigsaw.id, lead.challengeId) : [lead];
    const document = lead.challengeId && lead.challengeOwner ? await challenges.get(lead.challengeOwner, lead.challengeId) : null;
    const isPrivate = Plays.onlyPrivate(jigsaw) || (document?.private ?? Plays.isPrivate(lead, jigsaw));
    res.json({ rounds: Challenges.results(rounds).map((p) => Plays.publicOf(p, jigsaw)), private: isPrivate });
  });
  router.get("/", async (req, res) => {
    const before = beforeOf(req, res);
    const scope = scopeOf(req, res);
    const account = accountOfList(req, res);
    if (before === false || scope === false || account === false) return;
    if (scope === "mine") {
      const mine = askerOfMine(req, res);
      return mine === false ? undefined : void res.json(await readMineChallenges(plays, challenges, deps, mine, before));
    }
    if (account) return void res.json(await readAccountChallenges(plays, challenges, deps, account, askerOf(req), before));
    res.json(await readOpenChallenges(plays, challenges, deps, askerOf(req), before));
  });
  return router;
}
