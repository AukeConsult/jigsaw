import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { Challenges, JigsawCut, JigsawPiece, PlaySpec, Plays } from "../src/models";
import type { JigsawSpec } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// Everybody's challenges (`GET /jigsaw-challenges`, the second tab of `/play/rounds`): the rounds of one picture with the same number of pieces and the same difficulty, two or more, are one card, with the rounds of it the asker may see, the shortest time first.
// The order and the grouping are `Challenges` (the model); the route reads a batch at a time and keeps what the list of rounds keeps.

const round = (id: string, over: Partial<PlaySpec> = {}): PlaySpec => ({
  id,
  jigsawId: "j",
  userId: id,
  userName: id,
  status: "playing",
  startedAt: 100,
  updatedAt: 200,
  matched: 0,
  total: 20,
  storeWidth: 100,
  overrides: {},
  ...over,
});
const solved = (id: string, elapsedMs: number | undefined, over: Partial<PlaySpec> = {}) => round(id, { status: "solved", matched: 20, solvedAt: 300, ...(elapsedMs === undefined ? {} : { elapsedMs }), ...over });

const picture = { id: "j", snapPercent: 25 };

describe("a challenge as a list (the model)", () => {
  it("puts the shortest time first", () => {
    const ranked = Challenges.ranked([solved("slow", 90_000), solved("fast", 60_000), solved("mid", 70_000)]);
    expect(ranked.map((p) => p.id)).toEqual(["fast", "mid", "slow"]);
  });

  it("puts a solved round with no time after those with one, the one solved first first, and breaks every tie the same way", () => {
    const ranked = Challenges.ranked([solved("b", undefined, { solvedAt: 500 }), solved("a", undefined, { solvedAt: 400 }), solved("timed", 999_000), solved("y", 5, { solvedAt: 300 }), solved("x", 5, { solvedAt: 300 })]);
    expect(ranked.map((p) => p.id)).toEqual(["x", "y", "timed", "a", "b"]);
  });

  it("lets only finished rounds take part (not one going, nor one only opened), and takes the latest of them as the head", () => {
    const rounds = [solved("old", 1, { updatedAt: 100 }), solved("new", 1, { updatedAt: 300 }), round("going", { updatedAt: 400 }), round("opened", { updatedAt: undefined, fresh: true }), solved("tie", 1, { updatedAt: 300 })];
    expect(Challenges.taken(rounds).map((p) => p.id)).toEqual(["old", "new", "tie"]);
    expect(Challenges.head(rounds)?.id).toBe("tie"); // as late as `new`, and the greater id
    expect(Challenges.listing(picture, [solved("a", 1), round("opened", { fresh: true }), round("going")])).toBeUndefined(); // one finished round only
  });

  it("is a challenge when there are two rounds or more, and not one round alone", () => {
    expect(Challenges.MIN).toBe(2);
    expect(Challenges.head([solved("a", 1)])).toBeUndefined();
    expect(Challenges.listing(picture, [solved("a", 1)])).toBeUndefined();
    expect(Challenges.listing(picture, [solved("a", 1), solved("b", 2)])?.rounds).toHaveLength(2);
  });

  it("takes two rounds as one challenge when they have the same number of pieces and the same difficulty, the round's own or else the picture's", () => {
    expect(Challenges.same(picture, round("a"), round("b"))).toBe(true);
    expect(Challenges.same(picture, round("a", { snapPercent: 25 }), round("b"))).toBe(true); // the picture's difficulty is the round's when it has none of its own
    expect(Challenges.same(picture, round("a", { total: 40 }), round("b"))).toBe(false);
    expect(Challenges.same(picture, round("a", { snapPercent: 10 }), round("b", { snapPercent: 25 }))).toBe(false);
  });

  it("works with a round read with only the fields of the list (`select`): the rest is left to the defaults of what is stored", () => {
    const whole = solved("a", 61_000, { cut: { columns: 2, rows: 2, grid: 50 }, storeWidth: 500, snapPercent: 10, logonUid: "x" });
    const part = Object.fromEntries(Challenges.FIELDS.filter((f) => f in whole).map((f) => [f, whole[f]])) as unknown as PlaySpec;
    expect("storeWidth" in part || "cut" in part || "logonUid" in part).toBe(false);
    const read = { id: "a", ...Plays.stored(part) } as PlaySpec; // what the store makes of it
    expect(Challenges.same(picture, read, whole)).toBe(true);
    expect(Challenges.ranked([read, solved("b", 50_000)]).map((p) => p.id)).toEqual(["b", "a"]);
    expect(Challenges.listing(picture, [read, solved("b", 50_000)])).toMatchObject({ pieces: 20, snapPercent: 10 });
    expect(Plays.listedPublic(read)).toBe(true);
  });

  it("leads to the round the others were taken from when it is there, else to the one started first, and shows a few and counts the rest", () => {
    const rounds = [solved("c", 80_000, { startedAt: 50 }), solved("a", 10_000, { startedAt: 60, challengeId: "c" }), ...["d", "e", "f", "g", "h"].map((id, i) => solved(id, 20_000 + i, { startedAt: 70 + i, challengeId: "c" }))];
    const all = Challenges.listing(picture, rounds)!;
    expect(all).toMatchObject({ jigsawId: "j", leadId: "c", more: 4, pieces: 20, snapPercent: 25 });
    expect(all.rounds.map((p) => p.id)).toEqual(["a", "d", "e"]); // the top three
    // the page of the challenge has them all, the best first, and only the finished ones of the same size and difficulty
    expect(Challenges.results(picture, rounds[0], [...rounds, solved("z", 1, { snapPercent: 10 })]).map((p) => p.id)).toEqual(["a", "d", "e", "f", "g", "h", "c"]);
    // the round it was made from is not among those the asker may see: the first started of the others
    expect(Challenges.listing(picture, rounds.slice(1))!.leadId).toBe("a");
    expect(Challenges.listing(picture, [solved("x", 5, { snapPercent: 10 }), solved("y", 6, { snapPercent: 10 })])!.snapPercent).toBe(10); // the difficulty of the round when it has one
    // whoever took part has their best round as `mine` (also when it is not among the few shown), and somebody who did not has none
    expect(Challenges.listing(picture, rounds, "h")!.mine).toBe("h");
    expect(Challenges.listing(picture, rounds, "d")!.mine).toBe("d");
    expect(Challenges.listing(picture, rounds, "nobody")).not.toHaveProperty("mine");
    expect(Challenges.listing(picture, rounds)).not.toHaveProperty("mine");
    // rounds linked by nothing: the first started
    expect(Challenges.listing(picture, [solved("x", 5, { startedAt: 9 }), solved("y", 6, { startedAt: 8 })])!.leadId).toBe("y");
  });
});

const sizes = JigsawCut.pieceChoices(1200, 800);
const choice = sizes[0];

async function setup() {
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const app = createJigsawApp({ now: () => 1_000_000, shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsaw: jigsaws, jigsawPieces: memoryPieces(), jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id), plays, users: memoryUsers("anna", "bo", "cy", "di", "ed", "flo"), feedPackages: { list: async () => [] } as never, bought: { list: async () => [] } as never });
  const picture = async (name: string, visibility = "everyone") =>
    (await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "anna").send({ name, kind: "picture", width: 1200, height: 800, gridSize: 0, gridVisible: false, placed: [], visibility })).body as JigsawSpec;
  /**
   * A round with a piece moved, worked on at `at`: a plain one, or one that takes the challenge of `of`. `elapsedMs` solves it in that time; without it the round is going.
   */
  const played = async (jigsawId: string, userId: string, at: number, how: { of?: string; elapsedMs?: number; private?: boolean; snap?: number; size?: number } = {}): Promise<PlaySpec> => {
    const base = `/jigsaw/api/jigsaw/${jigsawId}/plays`;
    const start = how.of ? { userId, challengeOf: how.of, ...(how.private ? { private: true } : {}) } : { userId, columns: (sizes[how.size ?? 0] ?? choice).columns, rows: (sizes[how.size ?? 0] ?? choice).rows, snapPercent: how.snap ?? 25, ...(how.private ? { private: true } : {}) };
    const made = await request(app).post(base).set("X-Jigsaw-User", userId).send(start);
    expect(made.status).toBe(201);
    const play = made.body as PlaySpec;
    const [first] = ((await request(app).get(`${base}/${play.id}`).set("X-Jigsaw-User", userId)).body as { pieces: JigsawPiece[] }).pieces;
    await request(app).patch(`${base}/${play.id}/positions`).set("X-Jigsaw-User", userId).send({ moves: [{ id: first.id, centerX: first.centerX, centerY: first.centerY, layer: first.layer }] });
    await plays.update(jigsawId, play.id, (cur) => ({ ...cur, play: { ...cur.play, updatedAt: at, ...(how.elapsedMs !== undefined ? { status: "solved" as const, matched: cur.play.total, solvedAt: at, elapsedMs: how.elapsedMs } : {}) } }));
    return (await plays.get(jigsawId, play.id))!.play;
  };
  const challenges = (query = "", as?: string) => request(app).get(`/jigsaw/api/jigsaw-challenges${query}`).set(as ? { "X-Jigsaw-User": as } : {});
  return { app, plays, picture, played, challenges };
}

type Answer = { challenges: { leadId: string; more: number; jigsaw: { id: string; name: string }; rounds: PlaySpec[] }[]; next?: number };
const names = (a: Answer) => a.challenges.map((c) => c.rounds.map((r) => r.userId));

describe("everybody's challenges (the route)", () => {
  it("gives one card for each picture, size and difficulty finished twice or more, with the people who finished it, the shortest time first", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 120_000 });
    await t.played(harbour.id, "bo", 200, { elapsedMs: 90_000 });
    await t.played(harbour.id, "cy", 300);
    const lonely = await t.picture("Lonely");
    await t.played(lonely.id, "anna", 400, { elapsedMs: 50_000 }); // one round alone is no challenge
    const body = (await t.challenges()).body as Answer;
    expect(body.challenges).toHaveLength(1);
    expect(body.challenges[0]).toMatchObject({ leadId: first.id, more: 0, pieces: choice.columns * choice.rows, snapPercent: 25, jigsaw: { id: harbour.id, name: "Harbour" } }); // no round was taken from another: the first started
    expect(names(body)).toEqual([["bo", "anna"]]); // 1:30, 2:00; the one still playing is not in it
    expect(body.next).toBeUndefined();
  });

  it("makes a challenge of each number of pieces and each difficulty of a picture, and none of rounds that differ", async () => {
    const t = await setup();
    expect(sizes.length).toBeGreaterThan(1);
    const harbour = await t.picture("Harbour");
    await t.played(harbour.id, "anna", 100, { elapsedMs: 10 });
    await t.played(harbour.id, "bo", 200, { elapsedMs: 20, size: 1 }); // other number of pieces
    await t.played(harbour.id, "cy", 300, { elapsedMs: 30, snap: 10 }); // other difficulty
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    await t.played(harbour.id, "anna", 400, { elapsedMs: 40, snap: 10, size: 1 }); // alone with its number of pieces and difficulty
    await t.played(harbour.id, "bo", 500, { elapsedMs: 25, snap: 10 }); // with the round of cy
    const body = (await t.challenges()).body as Answer;
    expect(names(body)).toEqual([["bo", "cy"]]); // the two with the same number of pieces and the same difficulty
  });

  it("leads to the round the others were taken from when the rounds were linked by the Challenge button", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 120_000 });
    await t.played(harbour.id, "bo", 200, { of: first.id, elapsedMs: 90_000 });
    const [card] = ((await t.challenges()).body as Answer).challenges;
    expect(card.leadId).toBe(first.id);
    expect(card.rounds.map((r) => r.userId)).toEqual(["bo", "anna"]);
  });

  it("puts the challenge where its latest round is, and lists each once, also read a batch at a time", async () => {
    const t = await setup();
    const a = await t.picture("A");
    const b = await t.picture("B");
    const ra = await t.played(a.id, "anna", 100, { elapsedMs: 10 });
    await t.played(b.id, "anna", 200, { elapsedMs: 10 });
    await t.played(a.id, "bo", 500, { elapsedMs: 5 }); // the work on A is the latest
    await t.played(b.id, "bo", 300, { elapsedMs: 5 });
    const body = (await t.challenges()).body as Answer;
    expect(body.challenges.map((c) => c.jigsaw.name)).toEqual(["A", "B"]);
    // many other rounds in between (of another size, so of no challenge here): a challenge of old rounds is still found once
    const stored = (await t.plays.get(a.id, ra.id))!;
    for (let i = 1; i <= 150; i++) await t.plays.create(a.id, { ...stored.play, total: 99, updatedAt: 1000 + i }, {});
    const seen: string[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const page = (await t.challenges(next === undefined ? "" : `?before=${next}`)).body as Answer;
      seen.push(...page.challenges.map((c) => c.jigsaw.name));
      next = page.next;
      asks++;
    } while (next !== undefined && asks < 20);
    expect(asks).toBeGreaterThan(1);
    expect(seen.filter((n) => n === "B")).toEqual(["B"]);
  });

  it("shows everybody only the public rounds, as the list of rounds does: a private one is not in it, its player's own not either; their own list (scope `mine`) has it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    await t.played(harbour.id, "anna", 100, { elapsedMs: 100 });
    await t.played(harbour.id, "bo", 200, { elapsedMs: 50, private: true });
    await t.played(harbour.id, "cy", 300, { elapsedMs: 70 });
    expect(names((await t.challenges("", "cy")).body as Answer)).toEqual([["cy", "anna"]]);
    expect(names((await t.challenges()).body as Answer)).toEqual([["cy", "anna"]]);
    expect(names((await t.challenges("", "bo")).body as Answer)).toEqual([["cy", "anna"]]); // their own private round is not in the public list
    expect(names((await t.challenges("?scope=mine", "bo")).body as Answer)).toEqual([["bo", "cy", "anna"]]); // it is in their own: with the public rounds of others
    expect(names((await t.challenges("?scope=mine", "di")).body as Answer)).toEqual([]); // nobody has a challenge they have no finished round in
  });

  it("scope `mine`: a private challenge is on the list of both its players, and of whoever takes it up, and of nobody else; the public list has none of it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 100_000, private: true });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id, private: true, elapsedMs: 70_000 });
    const mine = async (as: string) => names((await t.challenges("?scope=mine", as)).body as Answer);
    expect(await mine("anna")).toEqual([["bo", "anna"]]);
    expect(await mine("bo")).toEqual([["bo", "anna"]]);
    expect(await mine("cy")).toEqual([]);
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "anna")).body as Answer).challenges).toEqual([]);
    // a third takes up the challenge of the second: all three have it, in one challenge
    await t.played(harbour.id, "cy", 300, { of: second.id, private: true, elapsedMs: 80_000 });
    expect(await mine("anna")).toEqual([["bo", "cy", "anna"]]);
    expect(await mine("cy")).toEqual([["bo", "cy", "anna"]]);
    // a private round of the same size and difficulty that no challenge links is not in it, and its player has no challenge alone
    await t.played(harbour.id, "di", 400, { elapsedMs: 10_000, private: true });
    expect(await mine("anna")).toEqual([["bo", "cy", "anna"]]);
    expect(await mine("di")).toEqual([]);
  });

  it("scope `mine` needs who asks, refuses a scope that is not one, and is read a part at a time, each challenge once", async () => {
    const t = await setup();
    expect((await t.challenges("?scope=mine")).status).toBe(401);
    expect((await t.challenges("?scope=other", "anna")).status).toBe(400);
    expect((await t.challenges("?scope=mine&before=soon", "anna")).status).toBe(400);
    const harbour = await t.picture("Harbour");
    const base = await t.played(harbour.id, "anna", 1, { elapsedMs: 100 }); // alone with its size: no challenge
    const stored = (await t.plays.get(harbour.id, base.id))!.play;
    // twenty-two challenges of the same picture, each of a number of pieces of its own: a round of anna and a private one of bo
    for (let i = 0; i < 22; i++) {
      await t.plays.create(harbour.id, { ...stored, total: 100 + i, matched: 100 + i, updatedAt: 1000 + i * 10, solvedAt: 1000 + i * 10, elapsedMs: 100 + i }, {});
      await t.plays.create(harbour.id, { ...stored, userId: "bo", userName: "Bo", private: true, total: 100 + i, matched: 100 + i, updatedAt: 1005 + i * 10, solvedAt: 1005 + i * 10, elapsedMs: 50 + i }, {});
    }
    const seen: number[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const page = (await t.challenges(`?scope=mine${next === undefined ? "" : `&before=${next}`}`, "bo")).body as Answer;
      seen.push(...page.challenges.map((c) => (c as unknown as { pieces: number }).pieces));
      next = page.next;
      asks++;
    } while (next !== undefined && asks < 10);
    expect(asks).toBe(2);
    expect(seen).toEqual(Array.from({ length: 22 }, (_, i) => 121 - i)); // the latest work first, each once
  });

  it("leaves a challenge out when fewer than two of its rounds may be seen, and leads to a round that may be seen when the first is private", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 100, private: true });
    const second = await t.played(harbour.id, "bo", 200, { of: first.id, private: true, elapsedMs: 70_000 });
    expect(((await t.challenges("", "cy")).body as Answer).challenges).toEqual([]);
    expect(((await t.challenges("", "bo")).body as Answer).challenges).toEqual([]); // bo sees only their own: one round is no challenge
    await t.plays.update(harbour.id, second.id, (cur) => ({ ...cur, play: { ...cur.play, private: undefined } }));
    await t.played(harbour.id, "cy", 300, { of: first.id, elapsedMs: 5 });
    const others = ((await t.challenges("", "cy")).body as Answer).challenges;
    expect(others.map((c) => [c.leadId, c.rounds.map((r) => r.userId)])).toEqual([[second.id, ["cy", "bo"]]]); // not the id of the round of anna, which cy may not see
  });

  it("leaves out the challenges of a private or hidden picture for others, and gives them to their player", async () => {
    const t = await setup();
    const own = await t.picture("Own", "owner");
    const first = await t.played(own.id, "anna", 100, { elapsedMs: 100 });
    // (rounds of the same size made in the store: only the owner can start a round of a picture only they see)
    await t.plays.create(own.id, { ...(await t.plays.get(own.id, first.id))!.play, userId: "bo", userName: "Bo", updatedAt: 200 }, {});
    await t.plays.create(own.id, { ...(await t.plays.get(own.id, first.id))!.play, updatedAt: 300, solvedAt: 300, elapsedMs: 80 }, {});
    expect(((await t.challenges()).body as Answer).challenges).toEqual([]);
    expect(names((await t.challenges("", "bo")).body as Answer)).toEqual([]); // their own round alone
    expect(names((await t.challenges("", "anna")).body as Answer)).toEqual([]); // not in the public list, their own not either
    expect(names((await t.challenges("?scope=mine", "anna")).body as Answer)).toEqual([["anna", "anna"]]); // their own two, and not the other's, which is private as the picture is
  });

  it("shows the rounds as everybody is told a round, and refuses a `before` that is not a time", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    await t.played(harbour.id, "anna", 100, { elapsedMs: 100 });
    await t.played(harbour.id, "bo", 200, { elapsedMs: 50 });
    const { rounds } = ((await t.challenges()).body as Answer).challenges[0];
    expect(rounds.every((r) => !("logonUid" in r))).toBe(true);
    expect((await t.challenges("?before=soon")).status).toBe(400);
  });
});

describe("the whole challenge of a round (the route of its page)", () => {
  const whole = (t: Awaited<ReturnType<typeof setup>>, jigsawId: string, playId: string, as?: string) => request(t.app).get(`/jigsaw/api/jigsaw-challenges/${jigsawId}/${playId}`).set(as ? { "X-Jigsaw-User": as } : {});

  it("gives every finished round of that size and difficulty, the shortest time first, not only the top three of a card", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 100_000 });
    for (const [i, who] of ["bo", "cy", "di", "ed"].entries()) await t.played(harbour.id, who, 200 + i, { elapsedMs: 40_000 + i * 10_000 });
    await t.played(harbour.id, "flo", 300); // going: no result yet
    const rounds = (await whole(t, harbour.id, first.id)).body.rounds as PlaySpec[];
    expect(rounds.map((r) => r.userId)).toEqual(["bo", "cy", "di", "ed", "anna"]);
    expect(rounds.every((r) => !("logonUid" in r))).toBe(true);
    const [card] = ((await t.challenges()).body as Answer).challenges;
    expect(card.rounds).toHaveLength(3);
    expect(card.more).toBe(2);
  });

  it("holds back the private rounds of others, shows the asker's own, and the round the link names when it is finished", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 100, private: true });
    await t.played(harbour.id, "bo", 200, { elapsedMs: 50, private: true });
    await t.played(harbour.id, "cy", 300, { elapsedMs: 70 });
    expect(((await whole(t, harbour.id, first.id, "cy")).body.rounds as PlaySpec[]).map((r) => r.userId)).toEqual(["cy", "anna"]); // the link names anna's private round: it is shown, bo's is not
    expect(((await whole(t, harbour.id, first.id, "bo")).body.rounds as PlaySpec[]).map((r) => r.userId)).toEqual(["bo", "cy", "anna"]);
  });

  it("gives a private challenge to whoever holds the id of a round in it: the rounds in its circle, private too, and no private round outside it", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 100, { elapsedMs: 100_000, private: true });
    await t.played(harbour.id, "bo", 200, { of: first.id, private: true, elapsedMs: 70_000 });
    await t.played(harbour.id, "di", 400, { elapsedMs: 10_000, private: true }); // linked by nothing: not in the circle
    for (const as of ["anna", "bo", "cy"]) expect(((await whole(t, harbour.id, first.id, as)).body.rounds as PlaySpec[]).map((r) => r.userId), as).toEqual(as === "cy" ? ["bo", "anna"] : ["bo", "anna"]);
    expect(((await whole(t, harbour.id, first.id, "di")).body.rounds as PlaySpec[]).map((r) => r.userId)).toEqual(["di", "bo", "anna"]); // their own round too
  });

  it("says no when there is no such round, or nothing of the picture may be shared", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    expect((await whole(t, harbour.id, "nothing")).status).toBe(404);
    expect((await whole(t, "nothing", "nothing")).status).toBe(404);
  });
});
