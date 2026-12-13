import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PieceStore } from "../src/jigsaw/jigsaw-pieces";
import { JIGSAW_HEAD_FIELDS, JigsawCut, JigsawIndex, JigsawPieces, JigsawSettings, JigsawSpec, PlaySpec } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, noTiles, PUBLISHER, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// A read of the database costs money and time: what the app asks of it is counted here, so that a question asked again and again is noticed.

const DAY = 24 * 60 * 60 * 1000;

/** how many times each question of a store was asked */
function counting<T extends object>(store: T, asked: Record<string, number>, prefix: string): T {
  return Object.fromEntries(
    Object.entries(store).map(([name, value]) => [name, typeof value === "function" ? (...args: unknown[]) => ((asked[`${prefix}.${name}`] = (asked[`${prefix}.${name}`] ?? 0) + 1), (value as (...a: unknown[]) => unknown)(...args)) : value]),
  ) as T;
}

/** An app with a ready jigsaw cut into pieces, four private pictures of others, a package with a picture, and every question counted. */
async function setup() {
  const asked: Record<string, number> = {};
  const clock = { now: 100 * DAY };
  const jigsaws = memoryJigsaws();
  const pieces = memoryPieces();
  const plays = memoryPlays();
  const users = memoryUsers("anna", "bo", "boss");
  const picturesOf = { list: async (packageId: string) => (await jigsaws.list()).filter((j) => j.packageId === packageId).map((j) => JigsawIndex.summaryOf(j.id, j as unknown as Record<string, unknown>)) };
  const feeds = noTiles();
  const packages: FeedStore = { ...feeds.feedPackages, list: async () => [] };
  const summaries = async () => (await jigsaws.list()).map((j) => JigsawIndex.summaryOf(j.id, j as unknown as Record<string, unknown>));
  const app = createJigsawApp({ follows: memoryFollows(),
    shareSecret: TEST_KEY_SECRET,
    levels: { of: async (who) => (who === "boss" ? "admin" : "publisher"), forget() {} },
    users: counting(users, asked, "users"),
    jigsaw: counting(jigsaws, asked, "jigsaws"),
    jigsawPieces: counting(pieces as PieceStore, asked, "pieces"),
    jigsawImages: memoryImages(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    plays: counting(plays, asked, "plays"),
    jigsawSearch: counting({ load: summaries, ofOwner: async (u: string) => (await summaries()).filter((j) => j.ownerUid === u), forget() {} }, asked, "search"),
    feedInfo: counting(feeds.feedInfo, asked, "info"),
    feedOffers: counting(feeds.feedOffers, asked, "offers"),
    feedPackages: counting(packages, asked, "packages"),
    packagePictures: counting(picturesOf, asked, "packagePictures"),
    bought: { list: async () => [], add: async () => {}, remove: async () => {} },
    now: () => clock.now,
  });
  const as = (who: string) => request.agent(app).set("X-Jigsaw-User", who);
  const base = { width: 200, height: 150, gridSize: 50, gridVisible: false, placed: [] };
  const add = async (over: Record<string, unknown>) => jigsaws.add(new JigsawSettings({ ...base, ...over } as never).stored());
  const cut = JigsawCut.cut(200, 150, 50, () => 0.3);
  if ("error" in cut) throw new Error(cut.error);
  const ready = await add({ name: "Ready", ownerUid: "anna", storeWidth: cut.storeWidth, snapPercent: 25 });
  await pieces.replaceAll(ready.id, cut.placed.flatMap((p) => JigsawPieces.of(p, cut.columns) ?? []), new Map());
  const hidden = [];
  for (let i = 0; i < 4; i++) hidden.push(await add({ name: `Private ${i}`, ownerUid: "anna", visibility: "owner" }));
  const reset = () => Object.keys(asked).forEach((k) => delete asked[k]);
  return { app, as, asked, reset, clock, jigsaws, plays, ready, privates: hidden, base };
}

const round = (userId: string, over: Partial<PlaySpec> = {}): Omit<PlaySpec, "id"> => ({ jigsawId: "-", userId, userName: userId, status: "active", startedAt: 1, matched: 0, total: 12, storeWidth: 100, overrides: {}, ...over });

describe("what a read of the database asks for", () => {
  it("reads every stored field of a jigsaw except what is placed on its board", () => {
    const full = new JigsawSettings({ name: "x", width: 800, height: 600, gridSize: 100, gridVisible: true, placed: [], visibility: "everyone", timed: true, categories: [], language: "en", description: "d", author: "a", ownerUid: "u", kind: "ready" });
    const stored = Object.keys(full.stored()).filter((k) => k !== "placed");
    // a field the model starts to store must be read when jigsaws are read by their ids too, or a list would show it missing
    for (const key of stored) expect(JIGSAW_HEAD_FIELDS as readonly string[]).toContain(key);
    expect(JIGSAW_HEAD_FIELDS as readonly string[]).not.toContain("placed");
  });

  it("finds the rounds of one user on every jigsaw in one question", async () => {
    const plays = memoryPlays();
    await plays.create("j1", round("ann"), {});
    await plays.create("j2", round("ann"), {});
    await plays.create("j2", round("bob"), {});
    expect((await plays.listOfUser("ann")).map((r) => r.jigsawId).sort()).toEqual(["j1", "j2"]);
    expect(await plays.listOfUser("nobody")).toEqual([]);
  });

  it("asks for no rounds on the home page (only public pictures are on it, whoever asks), and for a person's rounds once when the solved ones are asked for, and not at all for nobody", async () => {
    const t = await setup();
    await t.plays.create(t.privates[1].id, round("bo"), {});
    t.reset();
    const page = await t.as("bo").get("/jigsaw/api/jigsaw-search/home");
    expect(page.status).toBe(200);
    expect((page.body.entries as { picture?: JigsawSpec }[]).map((e) => e.picture?.name).sort()).toEqual(["Ready"]); // a private picture is not on it, not even for a player with a round on it
    expect(t.asked["plays.listOfUser"]).toBeUndefined();
    expect(t.asked["plays.list"]).toBeUndefined();
    t.reset();
    expect((await t.as("bo").get("/jigsaw/api/jigsaw-search/home?solved=true")).status).toBe(200);
    expect(t.asked["plays.listOfUser"]).toBe(1);
    expect(t.asked["plays.list"]).toBeUndefined(); // not one question for each picture
    t.reset();
    await request(t.app).get("/jigsaw/api/jigsaw-search/home?solved=true");
    expect(t.asked["plays.listOfUser"]).toBeUndefined();
  });

  it("reads the tiles once for several pages of the home page, again after a few seconds, and at once after one is changed", async () => {
    const t = await setup();
    t.reset();
    const home = () => request(t.app).get("/jigsaw/api/jigsaw-search/home");
    await home();
    await home();
    await request(t.app).get("/jigsaw/api/jigsaw-feed");
    expect([t.asked["info.list"], t.asked["offers.list"], t.asked["packages.list"]]).toEqual([1, 1, 1]);
    t.clock.now += 11_000;
    await home();
    expect(t.asked["info.list"]).toBe(2);
    const made = await t.as("boss").post("/jigsaw/api/jigsaw-info").send({ masterLanguage: "en", title: "News", text: "Words", visibility: "everyone" });
    await home();
    expect(made.status).toBe(201);
    expect(t.asked["info.list"]).toBe(3);
  });

  it("reads the pieces of a round once however many moves are made, and the jigsaw once for each move", async () => {
    const t = await setup();
    const started = await t.as("bo").post(`/jigsaw/api/jigsaw/${t.ready.id}/plays`).send({ userId: "bo" });
    expect(started.status).toBe(201);
    const url = `/jigsaw/api/jigsaw/${t.ready.id}/plays/${started.body.id}`;
    const piece = ((await t.as("bo").get(url)).body.pieces as { id: string }[])[0];
    t.reset();
    for (let i = 0; i < 5; i++) expect((await t.as("bo").patch(`${url}/positions`).send({ moves: [{ id: piece.id, centerX: 60 + i, centerY: 60, layer: 2 }] })).status).toBe(200);
    expect(t.asked["pieces.list"]).toBeUndefined(); // read when the round was opened, and kept
    expect(t.asked["jigsaws.list"]).toBe(5);
  });

  it("reads the jigsaw once however many checks a change of it goes through", async () => {
    const t = await setup();
    let reads = 0;
    const jigsaws = memoryJigsaws();
    const app = createJigsawApp({ follows: memoryFollows(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, users: memoryUsers("anna"), plays: memoryPlays(), jigsaw: { ...jigsaws, get: async (id) => (reads++, (await jigsaws.list()).find((j) => j.id === id) ?? null) } });
    const made = (await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "anna").send({ ...t.base, name: "Mine", ownerUid: "anna" })).body as JigsawSpec;
    reads = 0;
    expect((await request(app).put(`/jigsaw/api/jigsaw/${made.id}`).set("X-Jigsaw-User", "anna").send({ ...t.base, name: "Renamed", ownerUid: "anna", visibility: "owner", categories: ["nature"] })).status).toBe(200);
    expect(reads).toBe(2); // once for the checks, and once right before it is written
  });

  it("reads only the jigsaws of the rounds a person's list shows, however old they are", async () => {
    const t = await setup();
    await t.plays.create(t.ready.id, round("bo"), {});
    const wanted: string[][] = [];
    const jigsaws = memoryJigsaws();
    const old = await jigsaws.add(new JigsawSettings({ ...t.base, name: "Old one" } as never).stored());
    const plays = memoryPlays();
    await plays.create(old.id, round("bo"), {});
    await plays.create("gone", round("bo"), {}); // its jigsaw is not there any more
    const app = createJigsawApp({ follows: memoryFollows(), shareSecret: TEST_KEY_SECRET, users: memoryUsers("bo"), plays, jigsaw: { ...jigsaws, list: async () => [], byIds: async (ids) => (wanted.push([...ids].sort()), (await jigsaws.list()).filter((j) => ids.includes(j.id))) } });
    const res = await request(app).get("/jigsaw/api/jigsaw-users/bo/plays").set("X-Jigsaw-User", "bo");
    expect((res.body as { jigsaw: { name: string } }[]).map((g) => g.jigsaw.name)).toEqual(["Old one"]);
    expect(wanted).toEqual([[old.id, "gone"].sort()]);
  });

  it("asks only for the admins when it is asked whether there is one", async () => {
    let all = 0;
    let admins = 0;
    const users = memoryUsers("anna", "bo");
    const app = createJigsawApp({ follows: memoryFollows(), shareSecret: TEST_KEY_SECRET, plays: memoryPlays(), jigsaw: memoryJigsaws(), users: { ...users, list: async () => (all++, users.list()), admins: async () => (admins++, [] as Awaited<ReturnType<typeof users.list>>) } });
    expect((await request(app).get("/jigsaw/api/jigsaw-levels/open")).body).toEqual({ open: true });
    expect([admins, all]).toEqual([1, 0]);
  });


  it("reads only the accounts that are asked for by their ids, and tells no more of them than the list does", async () => {
    let all = 0;
    const wanted: string[][] = [];
    const users = memoryUsers("anna", "bo", "cy");
    const app = createJigsawApp({ follows: memoryFollows(),
      shareSecret: TEST_KEY_SECRET,
      plays: memoryPlays(),
      jigsaw: memoryJigsaws(),
      users: { ...users, list: async () => (all++, users.list()), byIds: async (ids) => (wanted.push([...ids]), (await users.list()).filter((u) => ids.includes(u.id))) },
    });
    const ask = (query: string) => request(app).get(`/jigsaw/api/jigsaw-users${query}`);
    const found = await ask("?ids=bo,anna,bo,nobody,not%20an%20id");
    expect(found.status).toBe(200);
    expect((found.body as { id: string }[]).map((u) => u.id).sort()).toEqual(["anna", "bo"]); // one that is not there is left out
    expect(wanted).toEqual([["bo", "anna", "nobody"]]); // each once, and what is not an id is not asked for
    expect(all).toBe(0); // not the list, and not the look for logins that are gone (it reads every account)
    expect(JSON.stringify(found.body)).not.toContain("firebaseUids");
    expect((await ask("?ids=")).body).toEqual([]);
    expect((await ask(`?ids=${Array.from({ length: 101 }, (_, i) => `u${i}`).join(",")}`)).status).toBe(400);
    expect((await ask("?ids=a&ids=b")).status).toBe(400);
    expect((await ask("")).body).toHaveLength(3); // the whole list is still there for choosing who plays
  });

  it("asks for each account by itself when the store cannot ask for several", async () => {
    const app = createJigsawApp({ follows: memoryFollows(), shareSecret: TEST_KEY_SECRET, plays: memoryPlays(), jigsaw: memoryJigsaws(), users: memoryUsers("anna", "bo") });
    expect(((await request(app).get("/jigsaw/api/jigsaw-users?ids=bo,nobody")).body as { id: string }[]).map((u) => u.id)).toEqual(["bo"]);
  });
});
