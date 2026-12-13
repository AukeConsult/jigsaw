import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { documentExists } from "./jigsaw-image";
import { PieceStore } from "./jigsaw-pieces";
import type { ChallengeBook } from "./challenge-book";
import { Challenges, CutShapes, JIGSAW_MAX_SIDE, JigsawPiece, JigsawPieces, JigsawSpec, JigsawTexts, Translations, JIGSAW, PLAYS, PLAY_PIECES, PLAY_POSITIONS_DOC, PLAY_STATE, PieceMove, PlayChoice, PlayPositions, PlaySpec, Plays, PlayLookSetup } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import { TtlCache } from "../common/ttl-cache";
import { REASONS } from "../models/shared/reasons";

// The plays of a jigsaw: one game each, `jigsaw/<id>/plays/<play id>`, with the positions of its pieces in one document under it, `state/positions`.

/** The most plays of one jigsaw that are listed for a user. */
const LIST_LIMIT = 100;
/** How many pieces are written in one Firestore batch. */
const PIECES_BATCH = 400;

/** Whether this can be the id of a round (what comes from an address or a header is checked before it is asked about). */
export const isPlayId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id);

/** The play and where its pieces are, together. */
export interface PlayRecord {
  play: PlaySpec;
  positions: PlayPositions;
}

/** Where the plays are kept (Firestore in the app, memory in the tests). */
export interface PlayStore {
  /** Makes a play (its id is made here); the positions are kept with it, and the pieces of the cut it has of its own (a round of a picture) under it. */
  create(jigsawId: string, play: Omit<PlaySpec, "id">, positions: PlayPositions, pieces?: JigsawPiece[]): Promise<PlaySpec>;
  /** the pieces of the cut a round has of its own (`play.cut`), by number: the documents under the round, the same as the pieces under a jigsaw */
  roundPieces(jigsawId: string, playId: string): Promise<JigsawPiece[]>;
  /** the plays of a jigsaw, newest first; of one user when a user is given */
  list(jigsawId: string, userId?: string): Promise<PlaySpec[]>;
  /** the rounds of one jigsaw that carry this challenge id (the rounds of one challenge), in no order: one equality inside one jigsaw, no index needed */
  ofChallenge(jigsawId: string, challengeId: string): Promise<PlaySpec[]>;
  /** the challenges the rounds of this jigsaw are part of (each once), with whose they are: only those two fields are read */
  challenged(jigsawId: string): Promise<{ challengeId: string; challengeOwner?: string }[]>;
  /** the rounds of one user on every jigsaw, each with the jigsaw it is on: one question, not one for each jigsaw */
  listOfUser(userId: string): Promise<{ jigsawId: string; play: PlaySpec }[]>;
  /**
   * The rounds of all the players on every jigsaw in which a piece has been moved, the last worked on first: at most `limit` of those worked on before `before` (milliseconds since 1970; all when left out). `next` is
   * what to ask `before` for the ones after them, left out when there are none. One question (it needs the index of `plays.updatedAt` over the whole collection group, see `firestore.indexes.json`).
   */
  latest(limit: number, before?: number): Promise<{ rounds: { jigsawId: string; play: PlaySpec }[]; next?: number }>;
  /** the play alone, without where its pieces are (a fake store may leave it out: `get` is used then) */
  playOf?(jigsawId: string, playId: string): Promise<PlaySpec | null>;
  get(jigsawId: string, playId: string): Promise<PlayRecord | null>;
  /** Changes a play as one step (nothing happens in between, so two saves do not lose each other): `change` gets the play as it is and returns it as it is to be; null when there is no such play. */
  update(jigsawId: string, playId: string, change: (current: PlayRecord) => PlayRecord): Promise<PlayRecord | null>;
  remove(jigsawId: string, playId: string): Promise<boolean>;
  /** whether the jigsaw has been played (it has at least one play in which a piece has been moved: a round that is only opened is not a play yet) */
  has(jigsawId: string): Promise<boolean>;
  /** how many rounds have been played of each jigsaw (those in which a piece has been moved), the jigsaws with none left out: one question over all the rounds, with nothing of them read but where they are */
  playedCounts(): Promise<ReadonlyMap<string, number>>;
  /** takes away the rounds nobody has moved a piece in (the jigsaw is changed, so their pieces are out of date) */
  removeFresh(jigsawId: string): Promise<void>;
  /** takes all the plays of a jigsaw away (the jigsaw is deleted) */
  removeAll(jigsawId: string): Promise<void>;
}

/** The plays in the subcollection of the jigsaw document. */
export function firestorePlayStore(): PlayStore {
  const db = () => getFirestore();
  const plays = (jigsawId: string) => db().collection(JIGSAW).doc(jigsawId).collection(PLAYS);
  const positionsRef = (jigsawId: string, playId: string) => plays(jigsawId).doc(playId).collection(PLAY_STATE).doc(PLAY_POSITIONS_DOC);
  const piecesRef = (jigsawId: string, playId: string) => plays(jigsawId).doc(playId).collection(PLAY_PIECES);
  const readPlay = (id: string, data: unknown): PlaySpec => ({ id, ...(Plays.stored(data as Omit<PlaySpec, "id">) as Omit<PlaySpec, "id">) });

  /** Counted by Firestore, not read: all the rounds minus those that are only opened (`fresh` is only stored when it is true, so the rest are the played ones). Nothing is sent but two numbers. */
  const playedCount = async (jigsawId: string): Promise<number> => {
    const [all, fresh] = await Promise.all([plays(jigsawId).count().get(), plays(jigsawId).where("fresh", "==", true).count().get()]);
    return all.data().count - fresh.data().count;
  };

  /** the round of a document found over the whole collection group, with its jigsaw; nothing for a `plays` that is not under a jigsaw */
  const ofGroup = (d: FirebaseFirestore.QueryDocumentSnapshot): { jigsawId: string; play: PlaySpec }[] => {
    const jigsaw = d.ref.parent.parent;
    return jigsaw?.parent.id === JIGSAW ? [{ jigsawId: jigsaw.id, play: readPlay(d.id, d.data()) }] : [];
  };

  const store: PlayStore = {
    async latest(limit, before) {
      // only a round in which a piece has been moved has `updatedAt`, so the rounds that are only opened are not read
      const all = db().collectionGroup(PLAYS).orderBy("updatedAt", "desc");
      const asked = (before === undefined ? all : all.where("updatedAt", "<", before)).limit(limit);
      const snap = await asked.get();
      return { rounds: snap.docs.flatMap(ofGroup), ...(snap.size === limit ? { next: snap.docs[snap.size - 1].get("updatedAt") as number } : {}) };
    },
    async playOf(jigsawId, playId) {
      const play = await plays(jigsawId).doc(playId).get();
      return play.exists ? readPlay(playId, play.data()) : null;
    },
    async create(jigsawId, play, positions, pieces) {
      const ref = plays(jigsawId).doc();
      // the pieces of its own cut first (in batches: a batch holds 500 writes), then the round itself, so a round is never there without its pieces
      const chunks: JigsawPiece[][] = [];
      for (let i = 0; i < (pieces?.length ?? 0); i += PIECES_BATCH) chunks.push(pieces!.slice(i, i + PIECES_BATCH));
      await Promise.all(
        chunks.map((list) => {
          const chunk = db().batch();
          for (const piece of list) chunk.set(piecesRef(jigsawId, ref.id).doc(piece.id), JigsawPieces.stored(piece));
          return chunk.commit();
        }),
      );
      const batch = db().batch();
      batch.set(ref, Plays.stored(play));
      batch.set(positionsRef(jigsawId, ref.id), { data: Plays.positionsToText(positions) });
      await batch.commit();
      return { id: ref.id, ...Plays.stored(play) };
    },
    async list(jigsawId, userId) {
      const snap = await (userId ? plays(jigsawId).where("userId", "==", userId) : plays(jigsawId)).get(); // no index needed: one equality, sorted here
      return snap.docs
        .map((d) => readPlay(d.id, d.data()))
        .sort((a, b) => Plays.lastActive(b) - Plays.lastActive(a))
        .slice(0, LIST_LIMIT);
    },
    async ofChallenge(jigsawId, challengeId) {
      const snap = await plays(jigsawId).where("challengeId", "==", challengeId).get(); // one equality inside one jigsaw: no index needed
      return snap.docs.map((d) => readPlay(d.id, d.data()));
    },
    async challenged(jigsawId) {
      const snap = await plays(jigsawId).where("challengeId", ">", "").select("challengeId", "challengeOwner").get(); // only the rounds that have one; one field: no index needed
      const found = new Map<string, { challengeId: string; challengeOwner?: string }>();
      for (const d of snap.docs) {
        const owner = d.get("challengeOwner") as string | undefined;
        found.set(`${owner}/${d.get("challengeId")}`, { challengeId: d.get("challengeId") as string, ...(owner ? { challengeOwner: owner } : {}) });
      }
      return [...found.values()];
    },
    async listOfUser(userId) {
      try {
        // all the `plays` of the database with this user, in one question (it needs the index of `plays.userId` over the whole collection group, see `firestore.indexes.json`);
        // the jigsaw is the document above the collection, and only the plays under a jigsaw are the ones wanted
        const snap = await db().collectionGroup(PLAYS).where("userId", "==", userId).get();
        return snap.docs.flatMap(ofGroup);
      } catch (err) {
        if ((err as { code?: number }).code !== 9) throw err; // 9: the index is not deployed yet (`npm run sync:firestore`): ask each jigsaw instead, which needs none
        const ids = (await db().collection(JIGSAW).select().get()).docs.map((d) => d.id);
        const each = await Promise.all(ids.map(async (jigsawId) => (await store.list(jigsawId, userId)).map((play) => ({ jigsawId, play }))));
        return each.flat();
      }
    },
    async roundPieces(jigsawId, playId) {
      const snap = await piecesRef(jigsawId, playId).get();
      return snap.docs.map((d) => d.data() as JigsawPiece).sort((a, b) => a.number - b.number);
    },
    async get(jigsawId, playId) {
      const [play, state] = await Promise.all([plays(jigsawId).doc(playId).get(), positionsRef(jigsawId, playId).get()]);
      if (!play.exists) return null;
      return { play: readPlay(playId, play.data()), positions: Plays.positionsFromText(state.data()?.data) };
    },
    async update(jigsawId, playId, change) {
      const ref = plays(jigsawId).doc(playId);
      const stateRef = positionsRef(jigsawId, playId);
      return db().runTransaction(async (tx) => {
        const [play, state] = await Promise.all([tx.get(ref), tx.get(stateRef)]);
        if (!play.exists) return null;
        const next = change({ play: readPlay(playId, play.data()), positions: Plays.positionsFromText(state.data()?.data) });
        tx.set(ref, Plays.stored(next.play));
        tx.set(stateRef, { data: Plays.positionsToText(next.positions) });
        return { play: { id: playId, ...Plays.stored(next.play) }, positions: next.positions };
      });
    },
    async remove(jigsawId, playId) {
      const ref = plays(jigsawId).doc(playId);
      if (!(await documentExists(ref))) return false;
      await db().recursiveDelete(ref);
      return true;
    },
    async playedCounts() {
      // only a round in which a piece has been moved has `updatedAt` (so it is the played ones that are met), and the index of `latest` serves this too; of each only what says whether it is counted is read
      const snap = await db().collectionGroup(PLAYS).orderBy("updatedAt", "desc").select("private", "userName", "fresh", "status").get();
      const counts = new Map<string, number>();
      for (const d of snap.docs) {
        const jigsaw = d.ref.parent.parent;
        if (jigsaw?.parent.id === JIGSAW && Plays.countsPublicly(d.data() as PlaySpec)) counts.set(jigsaw.id, (counts.get(jigsaw.id) ?? 0) + 1);
      }
      return counts;
    },
    async has(jigsawId) {
      return (await playedCount(jigsawId)) > 0;
    },
    async removeFresh(jigsawId) {
      const snap = await plays(jigsawId).where("fresh", "==", true).select().get(); // one equality: no index needed; only the references are wanted
      await Promise.all(snap.docs.map((d) => db().recursiveDelete(d.ref)));
    },
    async removeAll(jigsawId) {
      await db().recursiveDelete(plays(jigsawId));
    },
  };
  return store;
}

/** A game of a user, with the jigsaw it is a game of (enough to show it in a list). */
export interface UserGame {
  play: PlaySpec;
  /** `noShare`: nothing of it may be shared (`JigsawVisibilities.noSharing`) */
  /** `onlyPrivate`: its rounds are private, whatever their player would like (`Plays.onlyPrivate`) */
  /** `ownerPublic`: it is owner public, and a round of it that is not private is called that */
  /** `packaged`: it is in a package, so its rounds have no Challenge in a list (`Challenges.offered`) */
  /** `untimed`: the jigsaw has no clock, so its rounds can not be challenged (`Challenges.timed`; a round of a picture says its own) */
  jigsaw: { id: string; name: string; language?: string; translations?: Translations; pictureAt?: number; noShare?: true; onlyPrivate?: true; ownerPublic?: true; untimed?: true; packaged?: true };
}

/** A round and the jigsaw it is a round of, as a list of rounds is answered: the round as everybody is told it, and of the jigsaw its name (in its languages). */
export function gameOf(play: PlaySpec, jigsaw: JigsawSpec, noShare: boolean): UserGame {
  return { play: Plays.publicOf(play, jigsaw), jigsaw: namedJigsaw(jigsaw, noShare) };
}

/** The jigsaw as a list of rounds or of challenges names it: its name (in its languages), its picture's version, and whether it can be shared and whether its rounds are private. */
export function namedJigsaw(jigsaw: JigsawSpec, noShare: boolean): UserGame["jigsaw"] {
  const { id, name, language, translations, pictureAt } = jigsaw;
  const words = { name, ...(language ? { language } : {}), ...(translations ? { translations: JigsawTexts.namesOnly(translations) } : {}) };
  return { id, ...words, ...(pictureAt ? { pictureAt } : {}), ...(noShare ? { noShare: true as const } : {}), ...(Plays.onlyPrivate(jigsaw) ? { onlyPrivate: true as const } : {}), ...(jigsaw.visibility === "shared" ? { ownerPublic: true as const } : {}), ...(jigsaw.timed === false ? { untimed: true as const } : {}), ...(jigsaw.packageId ? { packaged: true as const } : {}) };
}

/**
 * The games of one user over all the jigsaws, `/jigsaw-users/:id/plays`: GET: the rounds worked on last first, from one question over the plays of every jigsaw (`PlayStore.listOfUser`).
 * Only the jigsaws of the games listed are read. At most `LIST_LIMIT` games (what the band of the rounds going and the solved marks read). **My rounds does not read this**: it reads `/jigsaw-rounds?scope=mine`, a part at a time
 * (`all-rounds.ts`), the same reader as the Rounds page.
 */
/** Moves that would pull apart pieces that stick together (see `Plays.bondsError`): they are refused, 409. */
class BondBroken extends Error {}

export function userPlaysRouter(
  plays: PlayStore,
  deps: {
    /** these jigsaws, to name them and to see who may see them */
    jigsaws: (ids: readonly string[]) => Promise<JigsawSpec[]>;
    userOf: (userId: string) => Promise<{ id: string } | null>;
    /** whether nothing of this jigsaw may be shared */
    noShare: (jigsaw: JigsawSpec) => Promise<boolean>;
  },
): express.Router {
  const router = apiRouter({ mergeParams: true });

  /** The rounds of the user the asker may list, the last worked on first (not yet cut to a part); nothing is sent when the answer was a refusal. */
  const listable = async (req: express.Request, res: express.Response) => {
    const userId = String((req.params as { id?: string }).id);
    const error = Plays.userIdError(userId);
    if (error) return void bad(res, error);
    const [user, rounds] = await Promise.all([deps.userOf(userId), plays.listOfUser(userId)]); // asked at the same time
    if (!user) return void bad(res, REASONS.noAccount, 404);
    const me = askerOf(req);
    const sorted = rounds
      .filter((r) => !r.play.fresh && Plays.mayList(r.play, me)) // a round nobody has moved a piece in is not listed; a private round is its player's
      .sort((a, b) => Plays.lastActive(b.play) - Plays.lastActive(a.play));
    return { sorted, me };
  };

  /** Tells these rounds as a list does: only the jigsaws of these rounds are read (however old), to name them; a round whose jigsaw is gone is left out. */
  const told = async (latest: { jigsawId: string; play: PlaySpec }[], me: string | undefined): Promise<UserGame[]> => {
    const named = new Map((await deps.jigsaws([...new Set(latest.map((r) => r.jigsawId))])).map((j) => [j.id, j]));
    // every round of a private or hidden jigsaw is private, which only the jigsaw says: another's is left out here, as a private round is in every list
    const shown = latest.filter((r) => named.has(r.jigsawId) && Plays.mayList(r.play, me, false, named.get(r.jigsawId)));
    const unshared = new Map(await Promise.all([...named].map(async ([id, jigsaw]) => [id, await deps.noShare(jigsaw)] as const)));
    return shown.map((r) => gameOf(r.play, named.get(r.jigsawId)!, unshared.get(r.jigsawId)!));
  };

  router.get("/", async (req, res) => {
    const found = await listable(req, res);
    if (found) res.json(await told(found.sorted.slice(0, LIST_LIMIT), found.me));
  });

  return router;
}

/** Where the plays come from: the jigsaw a play belongs to, and its pieces (the cut, which all plays share). */
export interface PlayDeps {
  jigsaw: (id: string) => Promise<JigsawSpec | null>;
  pieces: PieceStore;
  /** the user with this UID, or null (a play is played by a user that exists: it keeps the UID and the name of the user) */
  userOf: (userId: string) => Promise<{ id: string; name: string; firebaseUids?: string[] } | null>;
  /** whether the account that asks may change and delete the rounds of others too (an admin) */
  mayManage?: (me: string | undefined) => Promise<boolean>;
  /** whether this PLAYER may start a round of it as far as packages go: a picture of a package is for its owner, the owner of the package (to try it out) and an account that has the package; **and for whoever holds a link to it** (`req`: its key, or the round of a challenge). Nobody else, an admin neither (`BoughtPackages.mayUse`) */
  mayStart?: (jigsaw: JigsawSpec, userId: string, req: express.Request) => Promise<boolean>;
  /** numbers from 0 up to 1 for the cut of a picture (the tests give their own) */
  random?: () => number;
  /** the challenges: made the first time one is accepted */
  challenges: ChallengeBook;
}

/** How long the pieces of a round are kept (milliseconds), and of how many rounds at most. */
const PIECES_KEEP_MS = 10 * 60_000;
const PIECES_KEPT = 100;

/**
 * The plays of a jigsaw, `/jigsaw/:id/plays`:
 *  GET /summary: {played, rounds, players}: whether anyone has started a game of it, how many finished public rounds and by how many accounts. GET ?userId=: its plays (of that user), newest first. POST {userId}: starts a play for the user with that UID, who has to be the one who asks (`X-Jigsaw-User`; an admin may start for another; 403) (the play keeps the UID and the name of the user) (the pieces are scattered); with {challengeOf: playId} it gets the exact cut, difficulty and clock of that round (one whoever asks may open: `Plays.mayOpen`); 403 when it is a picture of a package that player does not have.
 *  GET: the plays of all the users can be read (a round of another player can be looked at). Starting, changing or deleting a round needs the header `X-Jigsaw-User` to be its player (403 otherwise).
 *  GET /:playId: the play, the settings it is played with, and the pieces as it has them. **Whoever holds its id may read it**, also a private one (`Plays.mayOpen`); **the rounds of a private or hidden jigsaw are all private** (`Plays.onlyPrivate`).
 *  PATCH /:playId/positions {moves, storeWidth?, elapsedMs?}: where pieces are now (how wide the store of this game has grown to, and how long it has been played: that only grows); how many are in place and whether the game is solved follows from that. DELETE /:playId.
 */
export function playsRouter(plays: PlayStore, deps: PlayDeps): express.Router {
  const router = apiRouter({ mergeParams: true });
  const idOf = (req: express.Request) => String(req.params.id);

  /** the jigsaw of the request, or the answer that there is none */
  const jigsawOf = async (req: express.Request, res: express.Response): Promise<JigsawSpec | null> => {
    const jigsaw = await ((res.locals.jigsaw as Promise<JigsawSpec | null> | undefined) ?? deps.jigsaw(idOf(req))); // read already by what let the call in
    if (!jigsaw) bad(res, REASONS.noJigsaw, 404);
    return jigsaw;
  };

  /**
   * A round can be looked at by anyone but changed only by its player: the request says who it is from in the header `X-Jigsaw-User` (the UID), and it has to be the
   * player of the round. There is no sign-in yet, so the header can be written by anyone: this keeps the app honest, it is not a lock. A real one comes with sign-in.
   */
  const ownRound: express.RequestHandler = async (req, res, next) => {
    const [jigsawId, playId] = [idOf(req), String(req.params.playId)];
    const play = plays.playOf ? await plays.playOf(jigsawId, playId) : (await plays.get(jigsawId, playId))?.play; // where its pieces are is not asked for here
    const me = askerOf(req);
    if (play && me !== play.userId && !(await deps.mayManage?.(me))) return bad(res, REASONS.notYourRound, 403);
    res.locals.round = play ?? undefined; // already read: the pieces of the round are found from it without another read
    next(); // no such round: the handler says so
  };

  // The pieces of a round do not change while it is there (a jigsaw that has been played keeps its cut, and a change before that takes the rounds that are only opened away), and every piece that is
  // dropped asks for them: they are kept by the round, so a move does not read all the pieces again. An empty answer is not kept.
  const keptPieces = new TtlCache<JigsawPiece[]>(PIECES_KEEP_MS, PIECES_KEPT);
  /** the pieces a round is played with: those of the cut it has of its own (a round of a picture), else the jigsaw's, as always */
  const piecesOf = async (jigsaw: JigsawSpec, round: PlaySpec | undefined): Promise<JigsawPiece[]> => {
    if (!round) return deps.pieces.list(jigsaw.id);
    const key = `${jigsaw.id}/${round.id}`;
    const found = await keptPieces.get(key, () => (round.cut ? plays.roundPieces(jigsaw.id, round.id) : deps.pieces.list(jigsaw.id)));
    if (!found.length) keptPieces.forget(key);
    return found;
  };

  router.get("/", async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;
    if (userId !== undefined) {
      const error = Plays.userIdError(userId);
      if (error) return bad(res, error);
    }
    const me = askerOf(req);
    const admin = !!(await deps.mayManage?.(me));
    res.json((await plays.list(idOf(req), userId)).filter((p) => !p.fresh && Plays.mayList(p, me, admin, jigsaw) && Plays.worthListing(p, me)).map((p) => Plays.publicOf(p, jigsaw))); // a round nobody has moved a piece in is not listed; a private one, and an unfinished one, is its player's
  });

  router.post("/", async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const userId = (req.body as { userId?: unknown } | undefined)?.userId;
    const error = Plays.userIdError(userId);
    if (error) return bad(res, error);
    // a round is started by its player: the account named has to be the one that asks (the gate checks the login of the one that asks, so a locked account is covered), or an admin asks
    const me = askerOf(req);
    if (me !== userId && !(await deps.mayManage?.(me))) return bad(res, "A game is started by its own player: you can not start one for another account.", 403);
    const user = await deps.userOf(userId as string);
    if (!user) return bad(res, "No such account: choose an account first.", 404);
    // a picture is cut in the round: the person chooses the number of pieces and the difficulty (a ready jigsaw has its own and refuses a choice)
    const body = req.body as { columns?: unknown; rows?: unknown; snapPercent?: unknown; timed?: unknown; private?: unknown; cutShape?: unknown; challengeOf?: unknown };
    // a round of a private or hidden jigsaw, and a round of an account without a name (which shares nothing), is private whatever is asked
    if (Plays.onlyPrivate(jigsaw) || !user.name) body.private = true;
    // a challenge is taken with the exact cut of the other round; a ready jigsaw's round is the same for everybody, and is started as any other. Both rounds are marked with the id of the challenge, and a round that takes one is public or private as the challenge is, whatever is asked
    let other: PlaySpec | null = null;
    if (body.challengeOf !== undefined) {
      other = await challenged(req, jigsaw.id, body.challengeOf);
      if (!other) return bad(res, REASONS.noPlay, 404);
      if (!Challenges.timed(jigsaw, other)) return bad(res, REASONS.noClock, 409);
    }
    // a round of a picture of a package is only for a player who has it (asked for the player of the round, not for who sends the request), or who holds a link to it: a challenge of a round of it, or the key of its link
    if (!other && deps.mayStart && !(await deps.mayStart(jigsaw, user.id, req))) return bad(res, REASONS.packageNeeded, 403);
    if (other?.cut) return startOfChallenge(res, jigsaw, user, other, await plays.list(jigsaw.id, user.id));
    const asked = body.columns !== undefined || body.rows !== undefined || body.snapPercent !== undefined ? { columns: body.columns, rows: body.rows, snapPercent: body.snapPercent, ...(body.timed !== undefined ? { timed: body.timed } : {}), ...(body.private !== undefined ? { private: body.private } : {}), ...(body.cutShape !== undefined ? { cutShape: body.cutShape } : {}) } : undefined;
    const wrong = Plays.choiceError(jigsaw, asked) || Plays.privateError(body.private);
    if (wrong) return bad(res, wrong);
    // a jigsaw that the user has solved is not played again by them (it can be looked at, or the solved round deleted)
    const theirs = await plays.list(jigsaw.id, user.id);
    if (asked) return startOfPicture(res, jigsaw, user, asked as PlayChoice, theirs);
    if (theirs.some((p) => p.status === "solved")) return bad(res, REASONS.solved, 409);
    // opening a jigsaw again does not make another round: the player's round with no piece moved in it is the one to go on with
    const waiting = theirs.find((p) => p.fresh);
    if (waiting && !other) return void res.status(200).json(Plays.publicOf(waiting, jigsaw));
    if (waiting && other) {
      const challenge = await deps.challenges.ensure(jigsaw, other, waiting);
      if (!challenge) return unfit(res);
      const saved = await plays.update(jigsaw.id, waiting.id, (cur) => ({ ...cur, play: Plays.joined(cur.play, challenge.mark, challenge.isPrivate) }));
      return void res.status(200).json(Plays.publicOf(saved?.play ?? waiting, jigsaw));
    }
    const started = Plays.start(jigsaw, { id: user.id, name: user.name }, await deps.pieces.list(jigsaw.id), Date.now());
    if ("error" in started) return bad(res, started.error, 409);
    if (!other) return keepStarted(res, jigsaw, user, started, body.private);
    const challenge = await deps.challenges.ensure(jigsaw, other, started.play);
    if (!challenge) return unfit(res);
    await keepStarted(res, jigsaw, user, { ...started, play: Plays.joined(started.play, challenge.mark, challenge.isPrivate) });
  });

  /** **A challenge is always rounds with the same cut and difficulty**: a round that does not fit the challenge it would take is refused, and nothing is made. */
  const unfit = (res: express.Response): void => void bad(res, REASONS.notSameCut, 409);

  /** Keeps a round that was just started, private when that was asked, and answers 201 with it. A login of the account that plays marks it (its UID is kept for later use; the page is told only that the round is protected). */
  const keepStarted = async (res: express.Response, jigsaw: JigsawSpec, user: { id: string; name: string; firebaseUids?: string[] }, started: { play: Omit<PlaySpec, "id">; positions: PlayPositions; pieces?: JigsawPiece[] }, isPrivate?: unknown): Promise<void> => {
    const marked = Plays.withPrivacy(Plays.marked(started.play, user, res.locals.logonUid as string | undefined), isPrivate);
    res.status(201).json(Plays.publicOf(await plays.create(jigsaw.id, marked, started.positions, started.pieces), jigsaw));
  };

  /** Changes the play of the round of the address (not where its pieces are), and answers with it. */
  const changePlay = async (req: express.Request, res: express.Response, jigsaw: JigsawSpec, change: (play: PlaySpec) => PlaySpec): Promise<void> => {
    const saved = await plays.update(idOf(req), String(req.params.playId), (cur) => ({ ...cur, play: change(cur.play) }));
    if (!saved) return bad(res, REASONS.noPlay, 404);
    res.json(Plays.publicOf(saved.play, jigsaw));
  };

  /** Starts a round of a picture: not at a size the user has solved, not while another is going; a round only opened is gone on with when the choice is the same and replaced when it is not. */
  const startOfPicture = async (res: express.Response, jigsaw: JigsawSpec, user: { id: string; name: string; firebaseUids?: string[] }, choice: PlayChoice, theirs: PlaySpec[]) => {
    const blocked = Plays.blockedBy(theirs, choice.columns * choice.rows) || Plays.goingError(theirs);
    if (blocked) return bad(res, blocked, 409);
    const waiting = theirs.filter((p) => p.fresh);
    const same = waiting.find((p) => p.cut?.columns === choice.columns && p.cut?.rows === choice.rows && p.snapPercent === choice.snapPercent && (p.timed === false) === (choice.timed === false) && (p.private === true) === (choice.private === true) && CutShapes.of(p.cut?.shape) === CutShapes.of(choice.cutShape));
    if (same) return void res.status(200).json(Plays.publicOf(same, jigsaw));
    await Promise.all(waiting.map((p) => plays.remove(jigsaw.id, p.id))); // nothing was moved in them: nothing is lost
    const started = Plays.startOwn(jigsaw, { id: user.id, name: user.name }, choice, Date.now(), deps.random);
    if ("error" in started) return bad(res, started.error, 409);
    await keepStarted(res, jigsaw, user, started, choice.private);
  };

  /** Whether whoever asks may open this round by its address (`Plays.mayOpen`). */
  const mayOpen = async (req: express.Request, play: PlaySpec): Promise<boolean> => {
    const me = askerOf(req);
    return Plays.mayOpen(play, me, !!(await deps.mayManage?.(me)));
  };

  /** The round a challenge is about: one whoever asks may open, or nothing. */
  const challenged = async (req: express.Request, jigsawId: string, playId: unknown): Promise<PlaySpec | null> => {
    if (!isPlayId(playId)) return null;
    const play = (await plays.get(jigsawId, playId))?.play;
    return play && (await mayOpen(req, play)) ? play : null;
  };

  /** Starts a round with the cut of the challenger's: by the same rules as any round of a picture (not at a size solved, not while another is going). */
  const startOfChallenge = async (res: express.Response, jigsaw: JigsawSpec, user: { id: string; name: string; firebaseUids?: string[] }, other: PlaySpec, theirs: PlaySpec[]) => {
    const blocked = Plays.blockedBy(theirs, other.total) || Plays.goingError(theirs);
    if (blocked) return bad(res, blocked, 409);
    const started = Plays.startLike(other, await plays.roundPieces(jigsaw.id, other.id), { id: user.id, name: user.name }, Date.now(), deps.random);
    if ("error" in started) return bad(res, started.error, 409);
    // the challenge is made now when it is the first time it is accepted (its document is under the account whose round it was taken from), and both rounds are marked with it
    const challenge = await deps.challenges.ensure(jigsaw, other, started.play);
    if (!challenge) return unfit(res);
    await Promise.all(theirs.filter((p) => p.fresh).map((p) => plays.remove(jigsaw.id, p.id))); // nothing was moved in them: nothing is lost
    await keepStarted(res, jigsaw, user, { ...started, play: Plays.joined(started.play, challenge.mark, challenge.isPrivate) });
  };

  router.get("/summary", async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    // `played`: whether anyone has started a game of it, private too (if not, the whole jigsaw can still be edited). `rounds` and `players` are the numbers people read (the star of a picture, "Games finished"): **public games that are finished only** (`Plays.countsPublicly`), so they
    // are not more than the list shows everybody (all rounds of a private or hidden picture are private). A round nobody has moved a piece in is none.
    const all = (await plays.list(idOf(req))).filter((p) => !p.fresh);
    const open = Plays.onlyPrivate(jigsaw) ? [] : all.filter((p) => Plays.countsPublicly(p));
    res.json({ played: all.length > 0, rounds: open.length, players: new Set(open.map((p) => p.userId)).size });
  });

  router.get("/:playId", async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const record = await plays.get(jigsaw.id, req.params.playId);
    if (!record) return bad(res, REASONS.noPlay, 404);
    if (!(await mayOpen(req, record.play))) return bad(res, REASONS.noPlay, 404);
    const pieces = await piecesOf(jigsaw, record.play);
    const layout = Plays.jigsawFor(jigsaw, record.play);
    const { positions } = Plays.currentPlaces(record.play, record.positions, pieces, layout); // a round saved before is shown as places are written now (it is rewritten when something is saved)
    // a round of a picture says the size of its picture area, its grid and its store (it has a cut of its own); another round is answered as it was
    res.json({ play: Plays.publicOf(record.play, jigsaw), settings: Plays.effective(jigsaw, record.play), pieces: Plays.piecesOf(pieces, positions), ...(record.play.cut ? { layout: { width: layout.width, height: layout.height, gridSize: layout.gridSize } } : {}) });
  });

  // starts this round over: the pieces are scattered anew and the time is back to nothing (the same round, not another one)
  router.post("/:playId/restart", ownRound, async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const round = res.locals.round as PlaySpec | undefined;
    const pieces = await piecesOf(jigsaw, round);
    const layout = round ? Plays.jigsawFor(jigsaw, round) : jigsaw; // the picture area of the round's own cut
    let failed = "";
    let solved = false;
    const saved = await plays.update(jigsaw.id, req.params.playId, (cur) => {
      if (cur.play.status === "solved") {
        solved = true; // a solved round stays solved: it is not played over
        return cur;
      }
      const again = Plays.restart(cur.play, layout, pieces, Date.now());
      if ("error" in again) {
        failed = again.error;
        return cur;
      }
      return again;
    });
    if (solved) return bad(res, REASONS.solvedOver, 409);
    if (failed) return bad(res, failed, 409);
    if (!saved) return bad(res, REASONS.noPlay, 404);
    res.json({ matched: saved.play.matched, total: saved.play.total, status: saved.play.status });
  });

  router.patch("/:playId/positions", ownRound, async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const { moves, storeWidth, elapsedMs } = (req.body ?? {}) as { moves?: unknown; storeWidth?: unknown; elapsedMs?: unknown };
    const error = Plays.movesError(moves);
    if (error) return bad(res, error);
    if (elapsedMs !== undefined) {
      const late = Plays.elapsedError(elapsedMs);
      if (late) return bad(res, late);
    }
    if (storeWidth !== undefined && !(typeof storeWidth === "number" && Number.isInteger(storeWidth) && storeWidth >= 0 && storeWidth <= JIGSAW_MAX_SIDE)) {
      return bad(res, `The store must be a whole number of pixels from 0 to ${JIGSAW_MAX_SIDE} wide.`);
    }
    const round = res.locals.round as PlaySpec | undefined;
    const pieces = await piecesOf(jigsaw, round);
    const layout = round ? Plays.jigsawFor(jigsaw, round) : jigsaw;
    let saved;
    try {
      saved = await plays.update(jigsaw.id, req.params.playId, (stored) => {
      const cur = Plays.currentPlaces(stored.play, stored.positions, pieces, layout); // a round saved before is rewritten first, so old and new places are never mixed
      const next = Plays.moved(cur.play, pieces, cur.positions, moves as PieceMove[], Date.now());
      const broken = Plays.bondsError(pieces, cur.positions, next.positions); // a bond between pieces is never broken
      if (broken) throw new BondBroken(broken);
      const grown = typeof storeWidth === "number" ? { ...next, play: { ...next.play, storeWidth } } : next; // the store of this game grew (pieces were collected over the whole frame)
      return typeof elapsedMs === "number" ? { ...grown, play: Plays.withElapsed(grown.play, elapsedMs) } : grown; // the time played so far
      });
    } catch (err) {
      if (err instanceof BondBroken) return bad(res, err.message, 409);
      throw err;
    }
    if (!saved) return bad(res, REASONS.noPlay, 404);
    res.json({ moved: (moves as PieceMove[]).length, matched: saved.play.matched, total: saved.play.total, status: saved.play.status });
  });

  // PATCH /:playId/privacy {private}: the player makes the round private (listed for them only) or public again (not a round of a private or hidden jigsaw). A round in a challenge is changed by who made the challenge only, and that changes the whole challenge
  router.patch("/:playId/privacy", ownRound, async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const flag = (req.body as { private?: unknown } | undefined)?.private;
    if (typeof flag !== "boolean") return bad(res, "Say whether the game is private: yes or no.");
    if (flag === false && (res.locals.round as PlaySpec | undefined)?.userName === "") return bad(res, REASONS.noNameShare, 409);
    if (flag === false && Plays.onlyPrivate(jigsaw)) return bad(res, REASONS.privateRound, 409);
    const round = res.locals.round as PlaySpec | undefined;
    if (!round?.challengeId) return changePlay(req, res, jigsaw, (play) => Plays.withPrivacy(play, flag));
    if (!Plays.choosesPrivacy(round)) return bad(res, REASONS.challengeMaker, 409);
    await deps.challenges.choose(jigsaw.id, round, flag);
    const now = await plays.get(jigsaw.id, round.id);
    if (!now) return bad(res, REASONS.noPlay, 404);
    res.json(Plays.publicOf(now.play, jigsaw));
  });

  // PATCH /:playId/look {look}: the pieces, effects and sound of this round only (its table is the account's, `PlayLooks.shown`), or {look: null}: the round follows its player's preference again
  router.patch("/:playId/look", ownRound, async (req, res) => {
    const jigsaw = await jigsawOf(req, res);
    if (!jigsaw) return;
    const look = (req.body as { look?: unknown } | undefined)?.look;
    const wrong = Plays.lookError(look);
    if (wrong) return bad(res, wrong, 400);
    await changePlay(req, res, jigsaw, (play) => Plays.withLook(play, look as PlayLookSetup | null));
  });

  // the jigsaw is not asked for: a round that is left of a picture that is gone is deleted like any other
  router.delete("/:playId", ownRound, async (req, res) => {
    if (!(await plays.remove(idOf(req), req.params.playId))) return bad(res, REASONS.noPlay, 404);
    res.status(204).end();
  });

  return router;
}
