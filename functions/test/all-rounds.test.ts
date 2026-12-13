import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { JigsawCut, JigsawPiece, JigsawVisibilities, Plays } from "../src/models";
import type { JigsawSpec, PlaySpec } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// The two lists of rounds (`GET /jigsaw-rounds`), one reader with a scope. `public` (the page `/play/rounds`): the rounds that are not private, of pictures that are neither private nor hidden, the asker's own private ones not either.
// `mine` (the page `/play/mine/rounds`): all of the asker's own rounds, public and private, and no other player's. The last worked on first.

const choice = JigsawCut.pieceChoices(1200, 800)[0];

async function setup(packages: { id: string; visibility: string }[] = []) {
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const clock = { t: 1_000_000 };
  const app = createJigsawApp({ now: () => clock.t, shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsaw: jigsaws, jigsawPieces: memoryPieces(), jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id), plays, users: memoryUsers("anna", "bo"), feedPackages: { list: async () => packages } as never, bought: { list: async () => [] } as never });
  const picture = async (name: string, visibility = "everyone") =>
    (await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "anna").send({ name, kind: "picture", width: 1200, height: 800, gridSize: 0, gridVisible: false, placed: [], visibility })).body as JigsawSpec;
  /** a finished round (another's is listed only then), worked on at `at` */
  const played = async (jigsawId: string, userId: string, at: number, extra: Record<string, unknown> = {}): Promise<PlaySpec> => {
    const base = `/jigsaw/api/jigsaw/${jigsawId}/plays`;
    const play = (await request(app).post(base).set("X-Jigsaw-User", userId).send({ userId, columns: choice.columns, rows: choice.rows, snapPercent: 25, ...extra })).body as PlaySpec;
    const [first] = ((await request(app).get(`${base}/${play.id}`).set("X-Jigsaw-User", userId)).body as { pieces: JigsawPiece[] }).pieces;
    await request(app).patch(`${base}/${play.id}/positions`).set("X-Jigsaw-User", userId).send({ moves: [{ id: first.id, centerX: first.centerX, centerY: first.centerY, layer: first.layer }] });
    await plays.update(jigsawId, play.id, (cur) => ({ ...cur, play: { ...cur.play, status: "solved", updatedAt: at } }));
    return play;
  };
  const rounds = async (query = "", as?: string) => request(app).get(`/jigsaw/api/jigsaw-rounds${query}`).set(as ? { "X-Jigsaw-User": as } : {});
  return { app, jigsaws, plays, picture, played, rounds };
}

type Answer = { games: { play: PlaySpec; jigsaw: { id: string; name: string } }[]; next?: number };

describe("everybody's rounds", () => {
  it("is a round with a piece moved that is not private: a private one is in no public list, its player's own not either", () => {
    expect(Plays.listedPublic({ userName: "U" })).toBe(true);
    expect(Plays.listedPublic({ userName: "U", private: true })).toBe(false);
    expect(Plays.listedPublic({ userName: "" })).toBe(false); // an account without a name shares nothing
    expect(Plays.listedPublic({ userName: "U", fresh: true })).toBe(false);
  });

  it("lists the public rounds of all the players, the last worked on first, with the name of the picture, to anybody; a private one in no public list, its player's own not either", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const forest = await t.picture("Forest");
    await t.played(harbour.id, "anna", 100);
    await t.played(forest.id, "bo", 200);
    await t.played(harbour.id, "bo", 300, { private: true });
    const shown = async (as?: string) => ((await t.rounds("", as)).body as Answer).games.map((g) => [g.jigsaw.name, g.play.userId]);
    const [anna, bo] = ["anna", "bo"];
    expect(await shown()).toEqual([["Forest", bo], ["Harbour", anna]]);
    expect(await shown("anna")).toEqual([["Forest", bo], ["Harbour", "anna"]]);
    expect(await shown("bo")).toEqual([["Forest", bo], ["Harbour", anna]]); // their own private round is not in the public list
    expect(((await t.rounds()).body as Answer).next).toBeUndefined();
    // the list of their own (scope `mine`): all of them, private too, and nobody else's
    const mine = async (as?: string) => ((await t.rounds("?scope=mine", as)).body as Answer).games.map((g) => [g.jigsaw.name, g.play.userId]);
    expect(await mine("bo")).toEqual([["Harbour", "bo"], ["Forest", "bo"]]);
    expect(await mine("anna")).toEqual([["Harbour", "anna"]]);
  });

  it("takes a round from every public list when its player makes it private, and keeps it in their own list (scope `mine`)", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const play = await t.played(harbour.id, "anna", 100);
    expect(((await t.rounds("", "bo")).body as Answer).games).toHaveLength(1);
    const patch = await request(t.app).patch(`/jigsaw/api/jigsaw/${harbour.id}/plays/${play.id}/privacy`).set("X-Jigsaw-User", "anna").send({ private: true });
    expect(patch.status).toBe(200);
    expect(((await t.rounds("", "anna")).body as Answer).games).toEqual([]); // not even their player's own
    expect(((await t.rounds("", "bo")).body as Answer).games).toEqual([]);
    expect(((await t.rounds("?scope=mine", "anna")).body as Answer).games.map((g) => g.play.private)).toEqual([true]);
    expect(((await t.rounds("?scope=mine", "bo")).body as Answer).games).toEqual([]);
  });

  it("gives the scope `mine` to who says who they are only, and refuses a scope that is not one", async () => {
    const t = await setup();
    expect((await t.rounds("?scope=mine")).status).toBe(401);
    expect((await t.rounds("?scope=everybody", "anna")).status).toBe(400);
    expect((await t.rounds("?scope=public")).status).toBe(200);
    expect((await t.rounds("?scope=mine&before=soon", "anna")).status).toBe(400);
  });

  it("gives the scope `mine` a part at a time too, each of their own rounds once, and none that nobody has moved a piece in", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 1);
    const stored = (await t.plays.get(harbour.id, first.id))!;
    for (let i = 2; i <= 45; i++) await t.plays.create(harbour.id, { ...stored.play, updatedAt: i, private: i % 2 === 0 }, {});
    await t.plays.create(harbour.id, { ...stored.play, updatedAt: undefined, fresh: true }, {});
    const seen: number[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const body = (await t.rounds(`?scope=mine${next === undefined ? "" : `&before=${next}`}`, "anna")).body as Answer;
      seen.push(...body.games.map((g) => g.play.updatedAt!));
      next = body.next;
      asks++;
    } while (next !== undefined && asks < 10);
    expect(asks).toBe(3);
    expect(seen).toEqual(Array.from({ length: 45 }, (_, i) => 45 - i));
  });

  it("lists another's game only when it is finished: an unfinished one is its own player's alone", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const going = await t.played(harbour.id, "anna", 100);
    await t.plays.update(harbour.id, going.id, (cur) => ({ ...cur, play: { ...cur.play, status: "active" } }));
    await t.played(harbour.id, "bo", 200);
    const shown = async (as?: string) => ((await t.rounds("", as)).body as Answer).games.map((g) => g.play.userId);
    expect(await shown("anna")).toEqual(["bo", "anna"]);
    expect(await shown("bo")).toEqual(["bo"]);
    expect(await shown()).toEqual(["bo"]);
  });

  it("leaves out a round nobody has moved a piece in", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    await request(t.app).post(`/jigsaw/api/jigsaw/${harbour.id}/plays`).set("X-Jigsaw-User", "bo").send({ userId: "bo", columns: choice.columns, rows: choice.rows, snapPercent: 25 });
    expect(((await t.rounds()).body as Answer).games).toEqual([]);
  });

  it("leaves out the rounds of a private or hidden picture from every public list, its player's own too, and gives their player their own in the scope `mine`", async () => {
    const t = await setup();
    const own = await t.picture("Own", "owner");
    const hidden = await t.picture("Hidden", "hidden");
    await t.played(own.id, "anna", 100);
    await t.played(hidden.id, "anna", 200);
    expect(((await t.rounds("", "bo")).body as Answer).games).toEqual([]);
    expect(((await t.rounds()).body as Answer).games).toEqual([]);
    expect(((await t.rounds("", "anna")).body as Answer).games).toEqual([]);
    const mine = ((await t.rounds("?scope=mine", "anna")).body as Answer).games;
    expect(mine.map((g) => g.jigsaw.name)).toEqual(["Hidden", "Own"]);
    expect(((await t.rounds("?scope=mine", "bo")).body as Answer).games).toEqual([]);
  });

  it("gives them a part at a time, each once", async () => {
    const t = await setup();
    const harbour = await t.picture("Harbour");
    const first = await t.played(harbour.id, "anna", 1);
    const stored = (await t.plays.get(harbour.id, first.id))!;
    for (let i = 2; i <= 120; i++) await t.plays.create(harbour.id, { ...stored.play, updatedAt: i }, {});
    const seen: number[] = [];
    let next: number | undefined;
    let asks = 0;
    do {
      const body = (await t.rounds(next === undefined ? "" : `?before=${next}`)).body as Answer;
      seen.push(...body.games.map((g) => g.play.updatedAt!));
      next = body.next;
      asks++;
    } while (next !== undefined && asks < 10);
    expect(asks).toBeGreaterThan(1);
    expect(seen).toEqual(Array.from({ length: 120 }, (_, i) => 120 - i));
  });

  it("says of a hidden picture, and of a picture of a hidden package, that nothing of it is shared", async () => {
    expect(JigsawVisibilities.noSharing({ visibility: "hidden" })).toBe(true);
    expect(JigsawVisibilities.noSharing({ visibility: "everyone" }, { visibility: "hidden" })).toBe(true);
    expect(JigsawVisibilities.noSharing({ visibility: "owner" }, { visibility: "everyone" })).toBe(false);
    expect(JigsawVisibilities.noSharing({})).toBe(false);
    const t = await setup();
    const hidden = await t.picture("Hidden", "hidden");
    const open = await t.picture("Open");
    await t.played(hidden.id, "anna", 200);
    await t.played(open.id, "anna", 100);
    const asked = [t.rounds("?scope=mine", "anna"), request(t.app).get("/jigsaw/api/jigsaw-users/anna/plays").set("X-Jigsaw-User", "anna")];
    const [all, mine] = await Promise.all(asked);
    for (const games of [(all.body as Answer).games, mine.body as Answer["games"]]) {
      expect(games.map((g) => [g.jigsaw.name, (g.jigsaw as { noShare?: boolean }).noShare]).sort()).toEqual([["Hidden", true], ["Open", undefined]]);
    }
    const one = async (id: string) => (await request(t.app).get(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", "anna")).body as { noShare?: boolean };
    expect((await one(hidden.id)).noShare).toBe(true);
    expect((await one(open.id)).noShare).toBeUndefined();
  });

  it("says it of a picture of a hidden package, public as the picture itself is", async () => {
    const t = await setup([{ id: "secret", visibility: "hidden" }, { id: "shop", visibility: "everyone" }]);
    const add = async (name: string, packageId: string) => {
      const { id: _made, ...picture } = await t.picture(name);
      return (await t.jigsaws.add({ ...picture, packageId })).id;
    };
    const secret = await add("In a hidden package", "secret");
    const shop = await add("In a package", "shop");
    const noShare = async (id: string) => ((await request(t.app).get(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", "anna")).body as { noShare?: boolean }).noShare;
    expect(await noShare(secret)).toBe(true);
    expect(await noShare(shop)).toBeUndefined();
  });

  it("refuses a `before` that is not a time", async () => {
    const t = await setup();
    expect((await t.rounds("?before=soon")).status).toBe(400);
  });
});
