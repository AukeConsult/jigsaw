import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { GuestStore } from "../src/jigsaw/guests";
import type { ShareStore } from "../src/jigsaw/share-link";
import { GUEST_KEEP_MS, GUEST_ROUNDS_MAX, Guests, GuestSpec, JigsawSpec, PlaySpec, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, noTiles } from "./memory-plays";

// A guest plays without an account: it plays and does nothing else, its rounds are private, it is in no list of accounts, and it goes after a long time of not being used.

function memoryGuests(): GuestStore & { all: Map<string, GuestSpec> } {
  const all = new Map<string, GuestSpec>();
  return {
    all,
    get: async (id) => all.get(id) ?? null,
    create: async (guest) => void all.set(guest.id, guest),
    used: async (id, at) => {
      const guest = all.get(id);
      if (guest) all.set(id, { ...guest, lastUsedAt: at });
      return !!guest;
    },
    unusedSince: async (before, max) => [...all.values()].filter((g) => g.lastUsedAt < before).slice(0, max),
    remove: async (id) => void all.delete(id),
  };
}

function setup() {
  let time = 1_000_000;
  const levels: Record<string, UserLevel> = { anna: "publisher", bo: "publisher" };
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const guests = memoryGuests();
  const users = memoryUsers("anna", "bo");
  const shares: ShareStore = { version: async () => 0, renew: async () => {} };
  const app = createJigsawApp({
    users,
    guests,
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays,
    jigsawImages: memoryImages(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    viewKeySecret: TEST_KEY_SECRET,
    shares,
    now: () => time,
    feedInfo: noTiles().feedInfo,
    feedOffers: noTiles().feedOffers,
    feedPackages: noTiles().feedPackages,
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const call = (method: "get" | "post" | "put" | "patch" | "delete", path: string, as?: string, key?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    if (key) r.set("X-Jigsaw-Share", key);
    return r;
  };
  const picture = async (visibility = "everyone", owner = "anna") =>
    (await call("post", "/jigsaw", owner).send({ name: "Ours", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: owner, visibility })).body as JigsawSpec;
  const newGuest = async () => (await call("post", "/jigsaw-guests").send({})).body.id as string;
  const choice = { columns: 5, rows: 4, snapPercent: 25 };
  const start = (jigsawId: string, guest: string, key?: string) => call("post", `/jigsaw/${jigsawId}/plays`, guest, key).send({ userId: guest, ...choice });
  /** one piece of the round is moved, so it counts as played */
  const move = async (jigsawId: string, playId: string, as: string) => {
    const piece = (await call("get", `/jigsaw/${jigsawId}/plays/${playId}`, as)).body.pieces[0];
    return call("patch", `/jigsaw/${jigsawId}/plays/${playId}/positions`, as).send({ moves: [{ id: piece.id, centerX: piece.centerX, centerY: piece.centerY, layer: 2 }] });
  };
  return { call, picture, newGuest, start, move, choice, plays, guests, users, later: (ms: number) => void (time += ms) };
}

describe("a guest", () => {
  it("is made with an id of its own, and is not an account", async () => {
    const { call, newGuest, guests } = setup();
    const guest = await newGuest();
    expect(Guests.isId(guest)).toBe(true);
    expect(guests.all.has(guest)).toBe(true);
    expect((await call("get", "/jigsaw-users")).body.map((u: { id: string }) => u.id)).toEqual(["anna", "bo"]);
    expect((await call("get", `/jigsaw-users/${guest}`)).status).not.toBe(200);
    expect(Guests.isId("anna")).toBe(false);
    expect(Guests.isId("guest.short")).toBe(false);
  });

  it("starts a round of a public picture, moves in it, and finds it among its rounds", async () => {
    const { call, picture, newGuest, start, move } = setup();
    const p = await picture();
    const guest = await newGuest();
    const round = await start(p.id, guest);
    expect(round.status).toBe(201);
    expect(round.body).toMatchObject({ userId: guest, userName: "Guest", private: true });
    expect((await move(p.id, round.body.id, guest)).status).toBe(200);
    expect((await call("get", `/jigsaw-users/${guest}/plays`, guest)).body.map((g: { play: PlaySpec }) => g.play.id)).toEqual([round.body.id]);
    expect((await call("get", `/jigsaw/${p.id}/plays`, "anna")).body).toEqual([]); // private: its id is told to nobody
    expect((await call("get", `/jigsaw/${p.id}/plays/${round.body.id}`, "bo")).status).toBe(404);
  });

  it("cannot make its round public, or start one for somebody else, and a made-up guest cannot start at all", async () => {
    const { call, picture, newGuest, start, choice } = setup();
    const p = await picture();
    const guest = await newGuest();
    const round = await start(p.id, guest);
    expect((await call("patch", `/jigsaw/${p.id}/plays/${round.body.id}/privacy`, guest).send({ private: false })).status).toBe(403);
    expect((await call("post", `/jigsaw/${p.id}/plays`, guest).send({ userId: "bo", ...choice })).status).toBe(201); // as for anybody who names an account
    const other = await newGuest();
    expect((await call("post", `/jigsaw/${p.id}/plays`, guest).send({ userId: other, ...choice })).status).toBe(403);
    expect((await start(p.id, `guest.${"z".repeat(24)}`)).status).toBe(404);
  });

  it("plays a private picture through its link", async () => {
    const { call, picture, newGuest, start } = setup();
    const p = await picture("owner");
    const key = (await call("get", `/jigsaw/${p.id}/share`, "anna")).body.key as string;
    const guest = await newGuest();
    expect((await start(p.id, guest)).status).toBe(404);
    expect((await start(p.id, guest, key)).status).toBe(201);
    expect((await call("get", `/jigsaw/${p.id}`, guest)).status).toBe(200); // a player of it sees it
  });

  it("can do nothing but read and play", async () => {
    const { call, picture, newGuest } = setup();
    const p = await picture();
    const guest = await newGuest();
    const refused: [Parameters<typeof call>[0], string][] = [
      ["post", "/jigsaw"],
      ["put", `/jigsaw/${p.id}`],
      ["delete", `/jigsaw/${p.id}`],
      ["delete", `/jigsaw/${p.id}/plays`],
      ["put", `/jigsaw-image/${p.id}`],
      ["put", `/jigsaw-pieces/${p.id}`],
      ["put", `/jigsaw-favorites/${guest}/${p.id}`],
      ["post", `/jigsaw/${p.id}/classify`],
      ["post", `/jigsaw/${p.id}/share`],
      ["post", "/jigsaw-users"],
      ["put", "/jigsaw-users/bo"],
      ["delete", "/jigsaw-users/bo"],
      ["put", "/jigsaw-levels/bo"],
      ["put", "/jigsaw-users/bo/bought-packages/pack"],
      ["put", "/jigsaw-users/bo/logons"],
      ["post", "/jigsaw-info"],
      ["post", "/jigsaw-packages"],
    ];
    for (const [method, path] of refused) {
      const got = await call(method, path, guest).send({});
      expect({ path, status: got.status, code: got.body.code }).toEqual({ path, status: 403, code: "guest" });
    }
    expect((await call("get", "/jigsaw-search/facets", guest)).status).toBe(200);
  });

  it(`has at most ${GUEST_ROUNDS_MAX} rounds going, and only looking counts for nothing`, async () => {
    const { picture, newGuest, start, move, plays } = setup();
    const guest = await newGuest();
    const pictures = [];
    for (let i = 0; i <= GUEST_ROUNDS_MAX; i++) pictures.push(await picture("everyone", i < 5 ? "anna" : "bo")); // an account that is not verified has five pictures at most
    for (const p of pictures) expect((await start(p.id, guest)).status).toBe(201); // none is moved in: each takes the place of the one before
    expect(await plays.listOfUser(guest)).toHaveLength(1);
    const guest2 = await newGuest();
    for (const p of pictures.slice(0, GUEST_ROUNDS_MAX)) {
      const round = await start(p.id, guest2);
      expect((await move(p.id, round.body.id, guest2)).status).toBe(200);
    }
    const full = await start(pictures[GUEST_ROUNDS_MAX].id, guest2);
    expect(full.status).toBe(409);
    expect(full.body.error).toContain("make an account");
    expect((await start(pictures[0].id, guest2)).body.error).toContain("going"); // the one it has there is for the usual rules
  });

  it("is removed with its rounds when it has not been used for a long time, as new guests are made", async () => {
    const { call, picture, newGuest, start, move, plays, guests, later } = setup();
    const p = await picture();
    const old = await newGuest();
    await move(p.id, (await start(p.id, old)).body.id, old);
    const used = await newGuest();
    later(GUEST_KEEP_MS - 1000);
    expect((await call("post", `/jigsaw-guests/${used}/used`, used)).status).toBe(204);
    later(2000);
    await newGuest();
    expect(guests.all.has(old)).toBe(false);
    expect(guests.all.has(used)).toBe(true);
    expect(await plays.listOfUser(old)).toEqual([]);
    expect((await call("post", `/jigsaw-guests/${old}/used`, old)).status).toBe(404);
  });

  it("cannot be made in a flood from one address", async () => {
    const { call } = setup();
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await call("post", "/jigsaw-guests").set("Fastly-Client-IP", "10.0.0.1").send({})).status);
    expect(statuses.slice(0, 20).every((s) => s === 201)).toBe(true);
    expect(statuses[20]).toBe(429);
    expect((await call("post", "/jigsaw-guests").set("Fastly-Client-IP", "10.0.0.2").send({})).status).toBe(201);
  });
});

describe("the rounds of a guest who makes an account", () => {
  it("become the account's, and the guest is gone", async () => {
    const { call, picture, newGuest, start, move, guests, users, plays } = setup();
    const [p, q] = [await picture(), await picture()];
    const guest = await newGuest();
    const round = await start(p.id, guest);
    await move(p.id, round.body.id, guest);
    await start(q.id, guest); // only opened
    const made = (await call("post", "/jigsaw-users").send({ username: "cleo", name: "Cleo" })).body.id as string;
    const taken = await call("post", `/jigsaw-users/${made}/take-guest`, made).send({ guestId: guest });
    expect(taken.body).toEqual({ moved: 1, kept: 0 });
    expect(guests.all.has(guest)).toBe(false);
    expect((await call("get", `/jigsaw-users/${made}/plays`, made)).body.map((g: { play: PlaySpec }) => g.play)).toMatchObject([{ id: round.body.id, userId: made, userName: "Cleo", private: true }]);
    expect(await plays.listOfUser(guest)).toEqual([]);
    expect(await users.get(made)).toBeTruthy();
  });

  it("include one with no move yet, so that a first move which arrives late is not lost with its round", async () => {
    const { call, picture, newGuest, start, plays } = setup();
    const p = await picture();
    const guest = await newGuest();
    const round = await start(p.id, guest);
    const made = (await call("post", "/jigsaw-users").send({ username: "cleo", name: "Cleo" })).body.id as string;
    expect((await call("post", `/jigsaw-users/${made}/take-guest`, made).send({ guestId: guest })).body).toEqual({ moved: 0, kept: 0 });
    expect((await plays.listOfUser(made)).map((r) => r.play)).toMatchObject([{ id: round.body.id, userId: made, fresh: true }]);
    expect((await call("get", `/jigsaw-users/${made}/plays`, made)).body).toEqual([]); // shown nowhere until a piece is moved
  });

  it("are not moved onto a picture the account has a round on: those stay with the guest", async () => {
    const { call, picture, newGuest, start, move, guests, choice } = setup();
    const p = await picture();
    const guest = await newGuest();
    await move(p.id, (await start(p.id, guest)).body.id, guest);
    const theirs = await call("post", `/jigsaw/${p.id}/plays`, "bo").send({ userId: "bo", ...choice });
    await move(p.id, theirs.body.id, "bo");
    expect((await call("post", "/jigsaw-users/bo/take-guest", "bo").send({ guestId: guest })).body).toEqual({ moved: 0, kept: 1 });
    expect(guests.all.has(guest)).toBe(true);
  });

  it("are taken only by the account itself, from a guest that is there", async () => {
    const { call, newGuest } = setup();
    const guest = await newGuest();
    expect((await call("post", "/jigsaw-users/bo/take-guest", "anna").send({ guestId: guest })).status).toBe(403);
    expect((await call("post", "/jigsaw-users/bo/take-guest", guest).send({ guestId: guest })).status).toBe(403);
    expect((await call("post", "/jigsaw-users/bo/take-guest", "bo").send({ guestId: "anna" })).status).toBe(404);
    expect((await call("post", "/jigsaw-users/nobody/take-guest", "nobody").send({ guestId: guest })).status).toBe(404);
  });
});
