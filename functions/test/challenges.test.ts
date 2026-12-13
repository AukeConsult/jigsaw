import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { ChallengeBook, withChallenges } from "../src/jigsaw/challenge-book";
import { namedJigsaw } from "../src/jigsaw/plays";
import { ChallengeSpec, Challenges, JigsawCut, PlaySpec, Plays } from "../src/models";
import type { JigsawSpec } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryChallenges, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// **Challenges are documents** (`jigsaw-users/<account>/challenges/<id>`, `ChallengeSpec`). Rule 1: every challenge id has one, under the account that made it; it is made the first time the challenge is accepted. Rule 2: a challenge is always
// rounds with the same cut and difficulty. Rule 3: it is public or private as a whole, as the round it was made from, and who made it changes it. Rule 4: it is worked out again from its rounds every time one is finished, deleted or made private or public, never counted up. The model first (the rules), then the routes.

const round = (id: string, over: Partial<PlaySpec> = {}): PlaySpec => ({
  id,
  jigsawId: "j",
  userId: id,
  userName: id,
  status: "active",
  startedAt: 100,
  updatedAt: 200,
  matched: 0,
  total: 20,
  storeWidth: 100,
  overrides: {},
  ...over,
});
const solved = (id: string, elapsedMs: number | undefined, over: Partial<PlaySpec> = {}) => round(id, { status: "solved", matched: 20, solvedAt: 300, ...(elapsedMs === undefined ? {} : { elapsedMs }), ...over });
const picture = { snapPercent: 25 };
const spec = (over: Partial<ChallengeSpec> = {}): ChallengeSpec => ({ id: "c", ownerId: "anna", jigsawId: "j", pieces: 20, snapPercent: 25, timed: true, createdAt: 1, ...over });

describe("a challenge (the model)", () => {
  it("puts the shortest time first, a round with no time after those with one, and breaks every tie the same way", () => {
    expect(Challenges.ranked([solved("slow", 90_000), solved("fast", 60_000), solved("mid", 70_000)]).map((p) => p.id)).toEqual(["fast", "mid", "slow"]);
    const ranked = Challenges.ranked([solved("b", undefined, { solvedAt: 500 }), solved("a", undefined, { solvedAt: 400 }), solved("timed", 999_000), solved("y", 5, { solvedAt: 300 }), solved("x", 5, { solvedAt: 300 })]);
    expect(ranked.map((p) => p.id)).toEqual(["x", "y", "timed", "a", "b"]);
  });

  it("lets only finished rounds take part: not one going, nor one only opened", () => {
    const rounds = [solved("a", 2), round("going", { updatedAt: 400 }), round("opened", { updatedAt: undefined, fresh: true }), solved("b", 1), solved("fresh", 1, { fresh: true })];
    expect(Challenges.results(rounds).map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("is always rounds with the same number of pieces, the same difficulty, the same clock and the same cut", () => {
    const cut = { columns: 5, rows: 4, grid: 50 };
    const first = round("a", { cut });
    expect(Challenges.identityOf(picture, first)).toEqual({ pieces: 20, snapPercent: 25, timed: true, cut });
    const made = Challenges.identityOf(picture, first);
    expect(Challenges.fits(made, picture, round("b", { cut: { ...cut } }))).toBe(true);
    expect(Challenges.fits(made, picture, round("b", { cut, snapPercent: 25 }))).toBe(true); // the picture's difficulty is the round's when it has none of its own
    expect(Challenges.fits(made, picture, round("b", { cut, total: 40 }))).toBe(false);
    expect(Challenges.fits(made, picture, round("b", { cut, snapPercent: 10 }))).toBe(false);
    expect(Challenges.fits(made, picture, round("b", { cut, timed: false }))).toBe(false);
    expect(Challenges.fits(made, picture, round("b", { cut: { ...cut, columns: 4, rows: 5 } }))).toBe(false);
    expect(Challenges.fits(made, picture, round("b", { cut: { ...cut, shape: "round" } }))).toBe(false);
    expect(Challenges.fits(made, picture, round("b"))).toBe(false); // a round with no cut of its own is not of a challenge that has one
    expect(Challenges.fits(Challenges.identityOf(picture, round("a")), picture, round("b"))).toBe(true); // a ready jigsaw is cut once for everybody
    expect(Challenges.identityOf({ ...picture, timed: false }, round("a")).timed).toBe(false); // a jigsaw with no clock has none in any round
  });

  it("keeps the number of finished rounds and the best few, and leads to the round it was made from when that is finished, else to the first started", () => {
    const rounds = [solved("c", 80_000, { startedAt: 50 }), solved("a", 10_000, { startedAt: 60 }), ...["d", "e", "f", "g"].map((id, i) => solved(id, 20_000 + i, { startedAt: 70 + i })), round("going")];
    const all = Challenges.summarize("c", rounds)!;
    expect(all).toMatchObject({ count: 6, leadId: "c", lastAt: 200 }); // when the latest piece was moved (`updatedAt`)
    expect(all.top.map((r) => r.id)).toEqual(["a", "d", "e"]);
    expect(Challenges.summarize("c", rounds.slice(1))!.leadId).toBe("a"); // the round it was made from is not among them
    expect(Challenges.summarize("c", [round("going")])).toBeUndefined();
  });

  it("works the document out from the rounds, every time: the public ones apart, and listed only with two or more of them", () => {
    const jigsaw = { visibility: "everyone" };
    const rounds = [solved("a", 100_000, { startedAt: 10, updatedAt: 500 }), solved("b", 50_000, { startedAt: 20, updatedAt: 600, private: true })];
    const one = Challenges.refreshed(spec(), jigsaw, rounds);
    expect(one.all).toMatchObject({ count: 2 });
    expect(one.all!.top.map((r) => [r.id, r.private])).toEqual([["b", true], ["a", undefined]]);
    expect(one.open).toMatchObject({ count: 1, lastAt: 500 }); // the private round is not in the public ones
    expect(one).not.toHaveProperty("listedAt");
    const two = Challenges.refreshed(one, jigsaw, [...rounds.slice(0, 1), solved("c", 70_000, { updatedAt: 700 })]);
    expect(two.open!.count).toBe(2);
    expect(two.listedAt).toBe(700);
    expect(two.all!.count).toBe(2); // worked out again from these rounds, not added to what was there
    expect(Challenges.refreshed(two, jigsaw, [])).not.toHaveProperty("all"); // no round is finished: nothing is kept of the results
    expect(Challenges.refreshed(two, { visibility: "owner" }, [solved("a", 1), solved("b", 2)])).not.toHaveProperty("listedAt"); // a round of a private picture is private
    expect(Challenges.refreshed(two, jigsaw, [solved("a", 1), solved("x", 2, { userName: "" })])).not.toHaveProperty("listedAt"); // so is one of an account without a name
  });

  it("is stored with the known fields only, and read back the same", () => {
    const made = Challenges.refreshed(spec({ cut: { columns: 5, rows: 4, grid: 50, shape: "round" } }), { visibility: "everyone" }, [solved("a", 1, { updatedAt: 5 }), solved("b", 2, { updatedAt: 6 })]);
    const kept = Challenges.stored({ ...made, extra: "x" } as ChallengeSpec);
    expect(kept).not.toHaveProperty("extra");
    expect(kept).not.toHaveProperty("id");
    expect(Challenges.fromStored("c", kept)).toEqual(made);
    expect(Challenges.fromStored("c", { nothing: 1 })).toBeUndefined();
  });

  it("is a card with the best rounds as rounds, how many more there are, and the round of whoever asks", () => {
    const rounds = [...["a", "b", "c", "d", "e"].map((id, i) => solved(id, 10_000 + i, { updatedAt: 300 + i }))];
    const made = Challenges.refreshed(spec({ id: "made-from-another" }), { visibility: "everyone" }, rounds);
    const card = Challenges.card(made, made.all!, "e");
    expect(Challenges.gamesOf(card)).toBe(made.all!.count); // the ones shown and the ones left out
    expect(card).toMatchObject({ jigsawId: "j", pieces: 20, snapPercent: 25, leadId: "a", more: 2, mine: "e" });
    expect(card.rounds.map((p) => [p.id, p.userId, p.status, p.elapsedMs])).toEqual([["a", "a", "solved", 10_000], ["b", "b", "solved", 10_001], ["c", "c", "solved", 10_002]]);
    expect(Challenges.card(made, made.all!)).not.toHaveProperty("mine");
  });
});

// ---- the routes ----

const sizes = JigsawCut.pieceChoices(1200, 800);
const choice = sizes[0];

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

async function setup() {
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const docs = memoryChallenges();
  const users = memoryUsers("anna", "bo", "cy", "di", "ed", "flo");
  const app = createJigsawApp({ now: () => 1_000_000, shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsaw: jigsaws, jigsawPieces: memoryPieces(), jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id), plays, challenges: docs, users, feedPackages: { list: async () => [] } as never, bought: { list: async () => [] } as never });
  const picture = async (name: string, visibility = "everyone") =>
    (await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "anna").send({ name, kind: "picture", width: 1200, height: 800, gridSize: 0, gridVisible: false, placed: [], visibility })).body as JigsawSpec;
  const url = (jigsawId: string) => `/jigsaw/api/jigsaw/${jigsawId}/plays`;
  /** the round, and where its pieces are (what the page reads) */
  const pieces = async (jigsawId: string, playId: string, as: string) => ((await request(app).get(`${url(jigsawId)}/${playId}`).set("X-Jigsaw-User", as)).body as { pieces: { id: string; col: number; row: number; size: number; centerX: number; centerY: number; layer: number }[] }).pieces;
  /** puts every piece in its place, in `elapsedMs`: the round is finished (as it is when the player does it) */
  const finish = async (jigsawId: string, playId: string, as: string, at: number, elapsedMs: number) => {
    vi.setSystemTime(at);
    const moves = (await pieces(jigsawId, playId, as)).map((p, i) => ({ id: p.id, centerX: p.col * p.size + p.size / 2, centerY: p.row * p.size + p.size / 2, layer: 2 + i }));
    const done = await request(app).patch(`${url(jigsawId)}/${playId}/positions`).set("X-Jigsaw-User", as).send({ moves, elapsedMs });
    expect(done.body).toMatchObject({ status: "solved" });
  };
  /**
   * A round with a piece moved, started at `at`: a plain one, or one that takes the challenge of `of`. `elapsedMs` finishes it in that time; without it the round is going.
   */
  const played = async (jigsawId: string, userId: string, at: number, how: { of?: string; elapsedMs?: number; private?: boolean; snap?: number; size?: number } = {}): Promise<PlaySpec> => {
    vi.setSystemTime(at);
    const start = how.of ? { userId, challengeOf: how.of, ...(how.private ? { private: true } : {}) } : { userId, columns: (sizes[how.size ?? 0] ?? choice).columns, rows: (sizes[how.size ?? 0] ?? choice).rows, snapPercent: how.snap ?? 25, ...(how.private ? { private: true } : {}) };
    const made = await request(app).post(url(jigsawId)).set("X-Jigsaw-User", userId).send(start);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const play = made.body as PlaySpec;
    if (how.elapsedMs !== undefined) await finish(jigsawId, play.id, userId, at, how.elapsedMs);
    else {
      const [first] = await pieces(jigsawId, play.id, userId);
      await request(app).patch(`${url(jigsawId)}/${play.id}/positions`).set("X-Jigsaw-User", userId).send({ moves: [{ id: first.id, centerX: first.centerX, centerY: first.centerY, layer: first.layer }] });
    }
    return (await plays.get(jigsawId, play.id))!.play;
  };
  const challenges = (query = "", as?: string) => request(app).get(`/jigsaw/api/jigsaw-challenges${query}`).set(as ? { "X-Jigsaw-User": as } : {});
  const as = (user: string) => ({ "X-Jigsaw-User": user });
  /** the document of a challenge */
  const doc = (ownerId: string, id: string) => docs.all.get(`${ownerId}/${id}`);
  /** whether these rounds are private, as they are stored */
  const modes = async (jigsawId: string, ...rounds: PlaySpec[]) => Promise.all(rounds.map(async (r) => !!(await plays.get(jigsawId, r.id))!.play.private));
  const privacy = (jigsawId: string, playId: string, who: string, isPrivate: boolean) => request(app).patch(`${url(jigsawId)}/${playId}/privacy`).set(as(who)).send({ private: isPrivate });
  const whole = (jigsawId: string, playId: string) => request(app).get(`/jigsaw/api/jigsaw-challenges/${jigsawId}/${playId}`);
  return { app, plays, docs, users, picture, played, finish, challenges, url, as, doc, modes, privacy, whole };
}

type Answer = { challenges: { leadId: string; more: number; mine?: string; pieces: number; jigsaw: { id: string; name: string }; rounds: PlaySpec[] }[]; next?: number };
const names = (a: Answer) => a.challenges.map((c) => c.rounds.map((r) => r.userId));

describe("a challenge is made the first time it is accepted (rule 1)", () => {
  it("has no document before, makes one under the account whose round it was taken from, with the id of that round, and marks both rounds", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    expect(first).not.toHaveProperty("challengeId"); // a round nobody has taken a challenge from has none, and so no document
    expect(t.docs.all.size).toBe(0);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    expect([...t.docs.all.keys()]).toEqual([`anna/${first.id}`]);
    expect(second).toMatchObject({ challengeId: first.id, challengeOwner: "anna" });
    expect((await t.plays.get(harbour.id, first.id))!.play).toMatchObject({ challengeId: first.id, challengeOwner: "anna" });
    expect(t.doc("anna", first.id)).toMatchObject({ id: first.id, ownerId: "anna", jigsawId: harbour.id, createdAt: 1_000_000 });
    // a third takes up the challenge of the second: the same challenge, still made by anna
    const third = await t.played(harbour.id, "cy", 300, { of: second.id });
    expect(third).toMatchObject({ challengeId: first.id, challengeOwner: "anna" });
    expect(t.docs.all.size).toBe(1);
  });

  it("makes none when the round is refused, and none for a plain round", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const again = await request(t.app).post(t.url(harbour.id)).set(t.as("anna")).send({ userId: "anna", challengeOf: first.id }); // anna's round is going: no second one
    expect(again.status).toBe(409);
    expect(t.docs.all.size).toBe(0);
    await t.played(harbour.id, "bo", 150);
    expect(t.docs.all.size).toBe(0);
  });

  it("gives a round that was marked before the owner was kept the player of the round the challenge was made from", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    // as the database was before: ids on the rounds, no owner, no document
    for (const p of [first, second]) await t.plays.update(harbour.id, p.id, (cur) => { const { challengeOwner: _gone, ...rest } = cur.play; return { ...cur, play: rest }; });
    t.docs.all.clear();
    const third = await t.played(harbour.id, "cy", 300, { of: second.id });
    expect(third).toMatchObject({ challengeId: first.id, challengeOwner: "anna" });
    expect([...t.docs.all.keys()]).toEqual([`anna/${first.id}`]);
    expect((await t.plays.get(harbour.id, second.id))!.play.challengeOwner).toBe("anna");
  });
});

describe("a challenge is rounds with the same cut and difficulty (rule 2)", () => {
  it("keeps the number of pieces, difficulty, clock and cut of the round it was made from, and the rounds that take it have them", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { snap: 10 });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    expect(t.doc("anna", first.id)).toMatchObject({ pieces: choice.columns * choice.rows, snapPercent: 10, timed: true, cut: first.cut });
    expect(second).toMatchObject({ cut: first.cut, snapPercent: 10, total: first.total }); // the same pieces and edges
  });

  it("refuses a round that does not fit the challenge, and changes nothing", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    await t.played(harbour.id, "bo", 200, { of: first.id });
    t.doc("anna", first.id)!.snapPercent = 10; // the challenge is of another difficulty than the round that is taken it from
    const refused = await request(t.app).post(t.url(harbour.id)).set(t.as("cy")).send({ userId: "cy", challengeOf: first.id });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatch(/same cut and difficulty/);
    expect((await t.plays.list(harbour.id, "cy")).length).toBe(0);
  });
});

describe("a challenge is against the clock (rule 2b)", () => {
  it("takes the clock from the round and from the picture, and a challenge without one is not listed", () => {
    expect(Challenges.timed({}, {})).toBe(true);
    expect(Challenges.timed({ timed: false }, {})).toBe(false);
    expect(Challenges.timed({ timed: true }, { timed: false })).toBe(false);
    expect(Challenges.isListed({ listedAt: 1, private: false, timed: true })).toBe(true);
    expect(Challenges.isListed({ listedAt: 1, private: false, timed: false })).toBe(false);
  });

  it("is not taken from a round without a clock: nothing is made, and no round", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const untimed = await request(t.app).post(t.url(harbour.id)).set(t.as("anna")).send({ userId: "anna", columns: choice.columns, rows: choice.rows, snapPercent: 25, timed: false });
    expect(untimed.status).toBe(201);
    const refused = await request(t.app).post(t.url(harbour.id)).set(t.as("bo")).send({ userId: "bo", challengeOf: untimed.body.id });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatch(/without a clock/);
    expect(t.docs.all.size).toBe(0);
    expect((await t.plays.list(harbour.id, "bo")).length).toBe(0);
  });

  it("leaves a challenge without a clock, made before the rule, out of both lists", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    await t.finish(harbour.id, first.id, "anna", 300, 100_000);
    await t.finish(harbour.id, second.id, "bo", 310, 90_000);
    expect(names((await t.challenges()).body as Answer)).toHaveLength(1);
    t.doc("anna", first.id)!.timed = false;
    expect(names((await t.challenges()).body as Answer)).toEqual([]);
    expect(names((await t.challenges("?scope=mine", "anna")).body as Answer)).toEqual([]);
  });

  it("is told to a list of rounds when the jigsaw itself has no clock", () => {
    const jigsaw = { id: "j", name: "n" } as JigsawSpec;
    expect(namedJigsaw({ ...jigsaw, timed: false }, false)).toMatchObject({ untimed: true });
    expect(namedJigsaw(jigsaw, false)).not.toHaveProperty("untimed");
  });
});

describe("a challenge is public or private as a whole (rule 3)", () => {
  it("is public when the round it was made from is, and so is every round that takes it, whatever the taker asks", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id, private: true });
    expect(t.doc("anna", first.id)!.private).toBe(false);
    expect(await t.modes(harbour.id, first, second)).toEqual([false, false]);
    expect((await t.whole(harbour.id, first.id)).body.private).toBe(false);
  });

  it("is private when the round it was made from is, and so is every round that takes it, or takes one of those", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { private: true });
    expect((await t.whole(harbour.id, first.id)).body.private).toBe(true); // said before anybody has taken it
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    const third = await t.played(harbour.id, "cy", 300, { of: second.id });
    expect(t.doc("anna", first.id)!.private).toBe(true);
    expect(await t.modes(harbour.id, first, second, third)).toEqual([true, true, true]);
    expect((await t.whole(harbour.id, third.id)).body.private).toBe(true);
  });

  it("is changed by who made it only, and that changes the challenge and every round of it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    await t.finish(harbour.id, first.id, "anna", 300, 120_000);
    await t.finish(harbour.id, second.id, "bo", 310, 90_000);
    for (const flag of [true, false]) {
      const refused = await t.privacy(harbour.id, second.id, "bo", flag);
      expect(refused.status).toBe(409);
      expect(refused.body.error).toMatch(/who made the challenge/);
    }
    expect(await t.modes(harbour.id, first, second)).toEqual([false, false]);
    const hidden = await t.privacy(harbour.id, first.id, "anna", true);
    expect(hidden.body).toMatchObject({ id: first.id, private: true });
    expect(await t.modes(harbour.id, first, second)).toEqual([true, true]);
    expect(t.doc("anna", first.id)).toMatchObject({ private: true, all: { count: 2 } });
    expect(t.doc("anna", first.id)).not.toHaveProperty("listedAt");
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "bo")).body as Answer).challenges).toEqual([]);
    expect(names((await t.challenges("?scope=mine", "bo")).body as Answer)).toEqual([["bo", "anna"]]); // the players have it either way
    expect((await t.privacy(harbour.id, first.id, "anna", false)).status).toBe(200);
    expect(await t.modes(harbour.id, first, second)).toEqual([false, false]);
    expect(names((await t.challenges()).body as Answer)).toEqual([["bo", "anna"]]);
  });

  it("keeps its mode when the round it was made from is deleted", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { private: true });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    await t.finish(harbour.id, second.id, "bo", 310, 90_000);
    await request(t.app).delete(`${t.url(harbour.id)}/${first.id}`).set(t.as("anna"));
    expect(t.doc("anna", first.id)!.private).toBe(true);
    const third = await t.played(harbour.id, "cy", 400, { of: second.id });
    expect(await t.modes(harbour.id, second, third)).toEqual([true, true]);
  });

  it("keeps the round of an account without a name private, also in a public challenge", async () => {
    const t = await setup();
    (await t.users.get("flo"))!.name = "";
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const nameless = await t.played(harbour.id, "flo", 200, { of: first.id });
    expect(t.doc("anna", first.id)!.private).toBe(false);
    expect(await t.modes(harbour.id, first, nameless)).toEqual([false, true]);
    await t.privacy(harbour.id, first.id, "anna", true);
    await t.privacy(harbour.id, first.id, "anna", false);
    expect(await t.modes(harbour.id, first, nameless)).toEqual([false, true]);
  });

  it("is what the document says that decides the list, and a document from before gets it from the round it was made from", () => {
    const rounds = [solved("c", 1, { startedAt: 20, private: true }), solved("b", 2, { startedAt: 10 }), solved("d", 3)];
    expect(Challenges.refreshed(spec(), { visibility: "everyone" }, rounds)).toMatchObject({ private: true });
    expect(Challenges.refreshed(spec(), { visibility: "everyone" }, rounds)).not.toHaveProperty("listedAt"); // two public rounds, but the challenge is private
    expect(Challenges.refreshed(spec(), { visibility: "everyone" }, rounds.slice(1)).private).toBe(false); // that round is gone: the one started first
    expect(Challenges.refreshed(spec({ private: false }), { visibility: "everyone" }, rounds)).toMatchObject({ private: false, open: { count: 2 } });
    expect(Challenges.isListed({ listedAt: 5, private: true })).toBe(false);
    expect(Challenges.isListed({ listedAt: 5, private: false })).toBe(true);
    expect(Challenges.stored(spec({ private: true })).private).toBe(true);
  });

  it("leaves who sees a round to its player, unless it is in a challenge somebody else made", () => {
    expect(Plays.choosesPrivacy(round("a"))).toBe(true);
    expect(Plays.choosesPrivacy(round("a", { challengeId: "a", challengeOwner: "a" }))).toBe(true);
    expect(Plays.choosesPrivacy(round("b", { challengeId: "a", challengeOwner: "a" }))).toBe(false);
    expect(Plays.choosesPrivacy(round("again", { userId: "a", challengeId: "a", challengeOwner: "a" }))).toBe(true); // the maker's other round of it
    expect(Plays.joined(round("b", { private: true }), { challengeId: "a", challengeOwner: "a" }, false)).not.toHaveProperty("private");
    expect(Plays.joined(round("b", { userName: "" }), { challengeId: "a", challengeOwner: "a" }, false).private).toBe(true);
  });
});

describe("a challenge is worked out again from its rounds (rule 4)", () => {
  it("when a round is finished, and is listed with two finished public rounds, with the best first and the round it was made from as the lead", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    await t.played(harbour.id, "bo", 200, { of: first.id });
    expect(t.doc("anna", first.id)).not.toHaveProperty("all"); // nobody has finished
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    const bo = (await t.plays.list(harbour.id, "bo"))[0];
    await t.finish(harbour.id, bo.id, "bo", 300, 90_000);
    expect(t.doc("anna", first.id)!.all).toMatchObject({ count: 1 });
    expect(t.doc("anna", first.id)).not.toHaveProperty("listedAt"); // one round alone has nothing to be compared with
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    await t.finish(harbour.id, first.id, "anna", 400, 120_000);
    expect(t.doc("anna", first.id)).toMatchObject({ all: { count: 2, leadId: first.id, lastAt: 400 }, open: { count: 2 }, listedAt: 400 });
    const body = (await t.challenges()).body as Answer;
    expect(body.challenges).toHaveLength(1);
    expect(body.challenges[0]).toMatchObject({ leadId: first.id, more: 0, pieces: choice.columns * choice.rows, snapPercent: 25, jigsaw: { id: harbour.id, name: "Harbour" } });
    expect(names(body)).toEqual([["bo", "anna"]]); // 1:30, 2:00
    expect(body.next).toBeUndefined();
  });

  it("when a round is deleted: the results are taken from the rounds that are left, a challenge of one is not listed, and one with none is gone", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    const third = await t.played(harbour.id, "cy", 250, { of: first.id });
    await t.finish(harbour.id, first.id, "anna", 300, 120_000);
    await t.finish(harbour.id, second.id, "bo", 310, 90_000);
    await t.finish(harbour.id, third.id, "cy", 320, 100_000);
    expect(names((await t.challenges()).body as Answer)).toEqual([["bo", "cy", "anna"]]);
    expect((await request(t.app).delete(`${t.url(harbour.id)}/${second.id}`).set(t.as("bo"))).status).toBe(204);
    expect(t.doc("anna", first.id)!.all).toMatchObject({ count: 2 }); // worked out again, not counted down from three
    expect(names((await t.challenges()).body as Answer)).toEqual([["cy", "anna"]]);
    await request(t.app).delete(`${t.url(harbour.id)}/${third.id}`).set(t.as("cy"));
    expect(t.doc("anna", first.id)).not.toHaveProperty("listedAt");
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    await request(t.app).delete(`${t.url(harbour.id)}/${first.id}`).set(t.as("anna"));
    expect(t.docs.all.size).toBe(0); // no round is left
  });

  it("when a round is made private or public again: the public list follows, and the players have it either way", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    await t.finish(harbour.id, first.id, "anna", 300, 120_000);
    await t.finish(harbour.id, second.id, "bo", 310, 90_000);
    expect(names((await t.challenges()).body as Answer)).toEqual([["bo", "anna"]]);
    const privacy = (private_: boolean) => t.privacy(harbour.id, first.id, "anna", private_);
    expect((await privacy(true)).status).toBe(200);
    expect(t.doc("anna", first.id)).toMatchObject({ all: { count: 2 } });
    expect(t.doc("anna", first.id)).not.toHaveProperty("open");
    expect(t.doc("anna", first.id)).not.toHaveProperty("listedAt");
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "bo")).body as Answer).challenges).toEqual([]); // their own private round is not in the public list
    expect(names((await t.challenges("?scope=mine", "bo")).body as Answer)).toEqual([["bo", "anna"]]);
    expect(names((await t.challenges("?scope=mine", "anna")).body as Answer)).toEqual([["bo", "anna"]]);
    expect((await privacy(false)).status).toBe(200);
    expect(names((await t.challenges()).body as Answer)).toEqual([["bo", "anna"]]);
  });

  it("not for a position saved in a round that is going, and the document is the same when nothing of the results changed", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    await t.played(harbour.id, "bo", 200, { of: first.id });
    const put = vi.spyOn(t.docs, "put");
    const [piece] = await (async () => ((await request(t.app).get(`${t.url(harbour.id)}/${first.id}`).set(t.as("anna"))).body.pieces as { id: string; centerX: number; centerY: number; layer: number }[]))();
    await request(t.app).patch(`${t.url(harbour.id)}/${first.id}/positions`).set(t.as("anna")).send({ moves: [{ id: piece.id, centerX: piece.centerX + 3, centerY: piece.centerY, layer: piece.layer }], elapsedMs: 5000 });
    expect(put).not.toHaveBeenCalled(); // every piece dropped would otherwise ask the database
  });
});

describe("everybody's challenges (the route)", () => {
  it("shows a challenge with two public finished rounds, and none that were made by nobody (no document)", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    // two finished rounds of one size and difficulty that no challenge links are no challenge: a challenge is made by accepting one
    for (const [i, who] of ["anna", "bo"].entries()) await t.played(harbour.id, who, 100 + i, { elapsedMs: 50_000 + i });
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(t.docs.all.size).toBe(0);
  });

  it("makes a challenge of its own for each cut and difficulty taken from a round, and the lead is the round it was made from", async () => {
    const t = await setup();
    expect(sizes.length).toBeGreaterThan(1);
    const harbour = await t.picture("Harbour");
    const a = await t.played(harbour.id, "anna", 100);
    const b = await t.played(harbour.id, "bo", 110, { size: 1, snap: 10 });
    const a2 = await t.played(harbour.id, "cy", 200, { of: a.id });
    const b2 = await t.played(harbour.id, "di", 210, { of: b.id });
    await t.finish(harbour.id, a.id, "anna", 300, 70_000);
    await t.finish(harbour.id, a2.id, "cy", 301, 60_000);
    await t.finish(harbour.id, b.id, "bo", 400, 70_000);
    await t.finish(harbour.id, b2.id, "di", 401, 60_000);
    const body = (await t.challenges()).body as Answer;
    expect(body.challenges.map((c) => [c.leadId, c.rounds.map((r) => r.userId), c.pieces])).toEqual([
      [b.id, ["di", "bo"], b.total], // the work on this one is the latest
      [a.id, ["cy", "anna"], a.total],
    ]);
  });

  it("shows a few of the rounds and counts the rest, and says which is the asker's own best round", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const others = [] as PlaySpec[];
    for (const [i, who] of ["bo", "cy", "di", "ed"].entries()) others.push(await t.played(harbour.id, who, 200 + i, { of: first.id }));
    await t.finish(harbour.id, first.id, "anna", 300, 100_000);
    for (const [i, round] of others.entries()) await t.finish(harbour.id, round.id, ["bo", "cy", "di", "ed"][i], 310 + i, 40_000 + i * 10_000);
    const [card] = ((await t.challenges("", "ed")).body as Answer).challenges;
    expect(card.rounds.map((r) => r.userId)).toEqual(["bo", "cy", "di"]); // the top three
    expect(card.more).toBe(2);
    expect(card.mine).toBe(others[3].id); // ed's round is not among the three shown
    expect(((await t.challenges("", "flo")).body as Answer).challenges[0]).not.toHaveProperty("mine");
    expect(((await t.challenges()).body as Answer).challenges[0]).not.toHaveProperty("mine");
  });

  it("is read a part at a time from the documents, each challenge once, the latest work first", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const base = await t.played(harbour.id, "anna", 1);
    for (let i = 0; i < 22; i++) {
      const rounds = [solved(`r${i}a`, 100 + i, { updatedAt: 1000 + i }), solved(`r${i}b`, 50 + i, { updatedAt: 1000 + i })];
      await t.docs.put(Challenges.refreshed(spec({ id: `c${i}`, ownerId: "anna", jigsawId: harbour.id, pieces: base.total }), harbour, rounds));
    }
    const seen: string[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const page = (await t.challenges(next === undefined ? "" : `?before=${next}`)).body as Answer;
      seen.push(...page.challenges.map((c) => c.leadId));
      next = page.next;
      asks++;
    } while (next !== undefined && asks < 10);
    expect(asks).toBe(2);
    expect(seen).toEqual(Array.from({ length: 22 }, (_, i) => `r${21 - i}a`)); // the latest work first, each once
  });

  it("leaves out a challenge whose picture is private or hidden for others, and a challenge of a round of a private picture is private", async () => {
    const t = await setup();
    const own = await t.picture("Own", "owner");
    const rounds = [solved("a", 100, { userId: "anna", userName: "Anna", jigsawId: own.id, updatedAt: 200 }), solved("b", 80, { userId: "anna", userName: "Anna", jigsawId: own.id, updatedAt: 300, total: 20 })];
    for (const r of rounds) await t.plays.create(own.id, { ...r, challengeId: "a", challengeOwner: "anna" } as Omit<PlaySpec, "id">, {});
    const [made] = await t.plays.ofChallenge(own.id, "a");
    await t.docs.put(Challenges.refreshed(spec({ id: "a", ownerId: "anna", jigsawId: own.id }), own, await t.plays.ofChallenge(own.id, "a")));
    expect(made.challengeId).toBe("a");
    expect(t.doc("anna", "a")).not.toHaveProperty("listedAt"); // the rounds are private as the picture is
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "anna")).body as Answer).challenges).toEqual([]); // not in the public list, their own not either
    expect(names((await t.challenges("?scope=mine", "anna")).body as Answer)).toEqual([["anna", "anna"]]); // their own list has it
  });

  it("shows the rounds as everybody is told a round, and refuses a `before` that is not a time and a scope that is not one", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const second = await t.played(harbour.id, "bo", 200, { of: first.id });
    await t.finish(harbour.id, first.id, "anna", 300, 100);
    await t.finish(harbour.id, second.id, "bo", 310, 50);
    const { rounds } = ((await t.challenges()).body as Answer).challenges[0];
    expect(rounds.every((r) => !("logonUid" in r))).toBe(true);
    expect((await t.challenges("?before=soon")).status).toBe(400);
    expect((await t.challenges("?scope=other", "anna")).status).toBe(400);
    expect((await t.challenges("?scope=mine")).status).toBe(401);
    expect((await t.challenges("?scope=mine&before=soon", "anna")).status).toBe(400);
  });
});

describe("my challenges (scope `mine`)", () => {
  it("is on the list of every player of a private challenge, and of nobody else; the public list has none of it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { private: true });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id, private: true });
    await t.finish(harbour.id, first.id, "anna", 300, 100_000);
    await t.finish(harbour.id, second.id, "bo", 310, 70_000);
    const mine = async (who: string) => names((await t.challenges("?scope=mine", who)).body as Answer);
    expect(await mine("anna")).toEqual([["bo", "anna"]]);
    expect(await mine("bo")).toEqual([["bo", "anna"]]);
    expect(await mine("cy")).toEqual([]);
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "anna")).body as Answer).challenges).toEqual([]);
    // a third takes up the challenge of the second: all three have it, in one challenge
    const third = await t.played(harbour.id, "cy", 320, { of: second.id, private: true });
    await t.finish(harbour.id, third.id, "cy", 330, 80_000);
    expect(await mine("anna")).toEqual([["bo", "cy", "anna"]]);
    expect(await mine("cy")).toEqual([["bo", "cy", "anna"]]);
    // a private round of the same size and difficulty that no challenge links is not in it, and its player has no challenge
    await t.played(harbour.id, "di", 400, { elapsedMs: 10_000, private: true });
    expect(await mine("anna")).toEqual([["bo", "cy", "anna"]]);
    expect(await mine("di")).toEqual([]);
  });

  it("is a challenge with two finished rounds or more, the latest work first, read a part at a time, each once", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const base = await t.played(harbour.id, "anna", 1);
    const docs: ChallengeSpec[] = [];
    // twenty-two challenges anna is in, each with a finished round of hers and one of bo's
    for (let i = 0; i < 22; i++) {
      const own = await t.plays.create(harbour.id, { ...base, status: "solved", matched: base.total, updatedAt: 1000 + i * 10, solvedAt: 1000 + i * 10, elapsedMs: 100 + i, challengeId: `c${i}`, challengeOwner: "bo" } as Omit<PlaySpec, "id">, {});
      const theirs = await t.plays.create(harbour.id, { ...base, userId: "bo", userName: "Bo", status: "solved", matched: base.total, updatedAt: 1005 + i * 10, solvedAt: 1005 + i * 10, elapsedMs: 50 + i, challengeId: `c${i}`, challengeOwner: "bo", private: true } as Omit<PlaySpec, "id">, {});
      docs.push(Challenges.refreshed(spec({ id: `c${i}`, ownerId: "bo", jigsawId: harbour.id, pieces: base.total }), harbour, [own, theirs]));
    }
    for (const d of docs) await t.docs.put(d);
    await t.docs.put(spec({ id: "alone", ownerId: "bo", jigsawId: harbour.id })); // a challenge anna is not in is not listed
    const seen: string[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const page = (await t.challenges(`?scope=mine${next === undefined ? "" : `&before=${next}`}`, "anna")).body as Answer;
      seen.push(...page.challenges.map((c) => c.rounds[0].challengeId!));
      next = page.next;
      asks++;
    } while (next !== undefined && asks < 10);
    expect(asks).toBe(2);
    expect(seen).toEqual(Array.from({ length: 22 }, (_, i) => `c${21 - i}`)); // the latest work first, each once
    // the base round (not finished) and the challenge with one finished round are not there
  });

  it("shows only their own rounds of a hidden picture: nothing of it is shared", async () => {
    const t = await setup();
    const hidden = await t.picture("Hidden", "hidden");
    const mk = (userId: string, name: string, elapsedMs: number, at: number) => ({ ...round("x", { jigsawId: hidden.id, userId, userName: name, status: "solved" as const, matched: 20, solvedAt: at, updatedAt: at, elapsedMs, challengeId: "h", challengeOwner: "anna" }) }) as Omit<PlaySpec, "id">;
    const rounds = [await t.plays.create(hidden.id, mk("anna", "Anna", 100, 200), {}), await t.plays.create(hidden.id, mk("anna", "Anna", 90, 300), {}), await t.plays.create(hidden.id, mk("bo", "Bo", 50, 250), {})];
    await t.docs.put(Challenges.refreshed(spec({ id: "h", ownerId: "anna", jigsawId: hidden.id }), hidden, rounds));
    expect(names((await t.challenges("?scope=mine", "anna")).body as Answer)).toEqual([["anna", "anna"]]); // not bo's round, which is anna's picture's too
  });
});

describe("the whole challenge of a round (the route of its page)", () => {
  const whole = (t: Awaited<ReturnType<typeof setup>>, jigsawId: string, playId: string, as?: string) => request(t.app).get(`/jigsaw/api/jigsaw-challenges/${jigsawId}/${playId}`).set(as ? { "X-Jigsaw-User": as } : {});

  it("gives every finished round that carries the challenge id, the shortest time first, not only the top three of a card, and no round that is not in it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100);
    const others: PlaySpec[] = [];
    for (const [i, who] of ["bo", "cy", "di", "ed"].entries()) others.push(await t.played(harbour.id, who, 200 + i, { of: first.id }));
    await t.played(harbour.id, "flo", 300, { of: first.id }); // going: no result yet
    await t.finish(harbour.id, first.id, "anna", 400, 100_000);
    for (const [i, r] of others.entries()) await t.finish(harbour.id, r.id, ["bo", "cy", "di", "ed"][i], 410 + i, 40_000 + i * 10_000);
    await t.played(harbour.id, "di", 500, { elapsedMs: 1 }).catch(() => undefined); // di has solved this size: a round of the same size and difficulty that no challenge links is not refused here, but it is not in it
    const rounds = (await whole(t, harbour.id, first.id)).body.rounds as PlaySpec[];
    expect(rounds.map((r) => r.userId)).toEqual(["bo", "cy", "di", "ed", "anna"]);
    expect(rounds.every((r) => !("logonUid" in r))).toBe(true);
    const [card] = ((await t.challenges()).body as Answer).challenges;
    expect(card.rounds).toHaveLength(3);
    expect(card.more).toBe(2);
  });

  it("gives whoever holds the id of a round the whole challenge it is in, private rounds too, and a round in no challenge as a result alone", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { private: true });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id, private: true });
    await t.finish(harbour.id, first.id, "anna", 300, 100_000);
    await t.finish(harbour.id, second.id, "bo", 310, 70_000);
    const alone = await t.played(harbour.id, "di", 400, { size: 1, elapsedMs: 10_000, private: true });
    for (const who of ["anna", "bo", "cy", undefined]) expect(((await whole(t, harbour.id, first.id, who)).body.rounds as PlaySpec[]).map((r) => r.userId), String(who)).toEqual(["bo", "anna"]);
    expect(((await whole(t, harbour.id, second.id, "cy")).body.rounds as PlaySpec[]).map((r) => r.userId)).toEqual(["bo", "anna"]); // by the id of the other round
    expect(((await whole(t, harbour.id, alone.id, "cy")).body.rounds as PlaySpec[]).map((r) => r.userId)).toEqual(["di"]);
  });

  it("says no when there is no such round, or nothing of the picture may be shared", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    expect((await whole(t, harbour.id, "nothing")).status).toBe(404);
    expect((await whole(t, "nothing", "nothing")).status).toBe(404);
  });
});

describe("what takes a challenge away", () => {
  it("takes the challenges of a jigsaw with it when it is deleted, and those of an account with it", async () => {
    const jigsaws = memoryJigsaws();
    const plays = memoryPlays();
    const docs = memoryChallenges();
    const book = new ChallengeBook(plays, docs, async (id) => (await jigsaws.list()).find((j) => j.id === id) ?? null);
    const kept = withChallenges(plays, book);
    const one = await plays.create("j1", { ...round("x", { jigsawId: "j1", challengeId: "c1", challengeOwner: "anna" }) } as Omit<PlaySpec, "id">, {});
    await docs.put(spec({ id: "c1", ownerId: "anna", jigsawId: "j1" }));
    await docs.put(spec({ id: "c2", ownerId: "bo", jigsawId: "j2" }));
    await docs.put(spec({ id: "c3", ownerId: "bo", jigsawId: "j3" }));
    expect(one.challengeId).toBe("c1");
    await kept.removeAll("j1");
    expect([...docs.all.keys()].sort()).toEqual(["bo/c2", "bo/c3"]); // the challenge of the rounds of j1 is gone
    await book.removeOwnedBy("bo");
    expect(docs.all.size).toBe(0);
  });

  it("works out the challenge of the round that is deleted or finished, and leaves a position alone", async () => {
    const jigsaws = memoryJigsaws();
    const jigsaw = await jigsaws.add({ name: "J", kind: "picture", width: 100, height: 100, gridSize: 0, gridVisible: false, placed: [] } as never);
    const plays = memoryPlays();
    const docs = memoryChallenges();
    const book = new ChallengeBook(plays, docs, async () => jigsaw);
    const kept = withChallenges(plays, book);
    const make = (id: string, over: Partial<PlaySpec>) => plays.create(jigsaw.id, { ...round(id, { jigsawId: jigsaw.id, challengeId: "c", challengeOwner: "anna", ...over }) } as Omit<PlaySpec, "id">, {});
    const a = await make("a", {});
    const b = await make("b", {});
    await docs.put(spec({ id: "c", ownerId: "anna", jigsawId: jigsaw.id }));
    const put = vi.spyOn(docs, "put");
    await kept.update(jigsaw.id, a.id, (cur) => ({ ...cur, play: { ...cur.play, matched: 5, updatedAt: 999 } })); // a position
    expect(put).not.toHaveBeenCalled();
    await kept.update(jigsaw.id, a.id, (cur) => ({ ...cur, play: { ...cur.play, status: "solved", matched: 20, solvedAt: 300, elapsedMs: 10 } })); // finished
    expect(put).toHaveBeenCalledTimes(1);
    await kept.update(jigsaw.id, a.id, (cur) => ({ ...cur, play: { ...cur.play, private: true } })); // made private
    expect(put).toHaveBeenCalledTimes(2);
    expect(await kept.remove(jigsaw.id, b.id)).toBe(true); // deleted
    expect(put).toHaveBeenCalledTimes(3);
    expect(docs.all.get("anna/c")!.all).toMatchObject({ count: 1 });
  });

  it("is written to the log, not answered, when the challenge cannot be worked out: the round is saved all the same", async () => {
    const plays = memoryPlays();
    const book = { refresh: async () => { throw new Error("down"); } } as unknown as ChallengeBook;
    const kept = withChallenges(plays, book);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const a = await plays.create("j", { ...round("a", { jigsawId: "j", challengeId: "c", challengeOwner: "anna" }) } as Omit<PlaySpec, "id">, {});
    const saved = await kept.update("j", a.id, (cur) => ({ ...cur, play: { ...cur.play, status: "solved", solvedAt: 5, elapsedMs: 5 } }));
    expect(saved!.play.status).toBe("solved");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    expect(Plays.stored(saved!.play).challengeOwner).toBe("anna");
  });
});

describe("the button of a round of somebody else in a list", () => {
  const solved = { status: "solved" as const, updatedAt: 1 };
  it("is Take challenge for a finished round against the clock", () => {
    expect(Challenges.othersButton(solved, {})).toBe("take");
  });
  it("is Play this for a finished round with no clock, or of a picture that may not be shared or is in a package", () => {
    expect(Challenges.othersButton({ ...solved, timed: false }, {})).toBe("play");
    for (const picture of [{ untimed: true }, { noShare: true }, { packaged: true }]) expect(Challenges.othersButton(solved, picture)).toBe("play");
  });
  it("is never Take challenge for a round going or only opened", () => {
    expect(Challenges.othersButton({ status: "active", updatedAt: 1 }, {})).toBe("play");
    expect(Challenges.othersButton({ ...solved, fresh: true }, {})).toBe("play");
  });
});
