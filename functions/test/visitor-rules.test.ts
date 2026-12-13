import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { Classifier } from "../src/jigsaw/classifier";
import type { GuestStore } from "../src/jigsaw/guests";
import { ANONYMOUS_KEEP_MS, AccountLimits, Anonymous, GUEST_KEEP_MS, Guests, GuestSpec, JigsawSpec, PlaySpec, UNVERIFIED_PICTURES_MAX, UserLevel } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryChallenges, memoryCodes, memoryPlays, memoryUsers, noTiles, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// THE RULES FOR A VISITOR, as far as the server and the model keep them. Each test begins with the number of its rule (V1 to V14, `docs/guide/users-and-logon.md`, "The rules for a visitor"); the rules the page keeps
// are walked in a browser by `scripts/visitor-routes.py`. And the guests of an earlier version, which are only moved into an account without a name.

function memoryGuests(): GuestStore & { all: Map<string, GuestSpec> } {
  const all = new Map<string, GuestSpec>();
  return {
    all,
    get: async (id) => all.get(id) ?? null,
    unusedSince: async (before, max) => [...all.values()].filter((g) => g.lastUsedAt < before).slice(0, max),
    remove: async (id) => void all.delete(id),
  };
}

function setup() {
  let time = 1_000_000;
  const levels: Record<string, UserLevel> = { anna: "publisher", boss: "admin" };
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const guests = memoryGuests();
  const users = memoryUsers("anna", "bo", "boss");
  const asked: string[] = [];
  const classifier = { classify: async () => (asked.push("classify"), { categories: [], name: "River" }) } as unknown as Classifier;
  const app = createJigsawApp({ follows: memoryFollows(), challenges: memoryChallenges(),
    users,
    guests,
    // sign-ins without Firebase: no token is good, and every sign-in an account has is still there
    logons: { codes: memoryCodes(), verifier: { verify: async () => { throw new Error("no sign-in"); } }, directory: { gone: async () => [] } },
    classifier,
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays,
    jigsawImages: memoryImages(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    now: () => time,
    feedInfo: noTiles().feedInfo,
    feedOffers: noTiles().feedOffers,
    feedPackages: noTiles().feedPackages,
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const call = (method: "get" | "post" | "put" | "patch" | "delete", path: string, as?: string, address?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    if (address) r.set("X-Forwarded-For", address);
    return r;
  };
  const visitor = async () => (await call("post", "/jigsaw-users/anonymous").send({ language: "nb" })).body.id as string;
  const body = (owner: string, visibility: string) => ({ name: "Ours", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: owner, visibility });
  const add = (owner: string, visibility = "owner") => call("post", "/jigsaw", owner).send(body(owner, visibility));
  const picture = async (owner = "anna", visibility = "everyone") => (await add(owner, visibility)).body as JigsawSpec;
  const choice = { columns: 5, rows: 4, snapPercent: 25 };
  const start = (jigsawId: string, player: string, as = player) => call("post", `/jigsaw/${jigsawId}/plays`, as).send({ userId: player, ...choice });
  /** one piece of the round is moved, so it counts as played */
  const move = async (jigsawId: string, playId: string, as: string) => {
    const piece = (await call("get", `/jigsaw/${jigsawId}/plays/${playId}`, as)).body.pieces[0];
    return call("patch", `/jigsaw/${jigsawId}/plays/${playId}/positions`, as).send({ moves: [{ id: piece.id, centerX: piece.centerX, centerY: piece.centerY, layer: 2 }] });
  };
  return { call, visitor, add, picture, start, move, plays, guests, users, jigsaws, asked, later: (ms: number) => void (time += ms) };
}

describe("a visitor without a name", () => {
  it("V1 has no account by looking", async () => {
    const { call, picture, users } = setup();
    const p = await picture();
    const made: string[] = [];
    const create = users.createAnonymous.bind(users);
    users.createAnonymous = async (user) => (made.push("account"), create(user));
    for (const path of ["/jigsaw-users", `/jigsaw/${p.id}`, `/jigsaw/${p.id}/plays`, `/jigsaw/${p.id}/plays/summary`, "/jigsaw-feed", "/jigsaw-search/facets"]) await call("get", path);
    expect(made).toEqual([]);
  });

  it("V4 can add no package, like any account that is not verified", async () => {
    const { call, visitor } = setup();
    const id = await visitor();
    const res = await call("put", `/jigsaw-users/${id}/bought-packages/any`, id);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("V7 has nothing moved to another account: there is no way to take it over", async () => {
    const { call, add, visitor, jigsaws } = setup();
    const id = await visitor();
    const mine = (await add(id)).body as JigsawSpec;
    // the one route that moves things into an account takes the guests of an earlier version only, never an account
    expect((await call("post", "/jigsaw-users/bo/take-guest", "bo").send({ guestId: id })).status).toBe(404);
    expect((await jigsaws.list()).find((j) => j.id === mine.id)?.ownerUid).toBe(id);
  });

  it("V11 is not offered public or in a package, nor is any account that is not verified", () => {
    expect(AccountLimits.publicApplies({ protected: false })).toBe(false);
    expect(AccountLimits.publicApplies({})).toBe(false);
    expect(AccountLimits.publicApplies(null)).toBe(false);
    expect(AccountLimits.publicApplies({ protected: true })).toBe(true);
    expect(AccountLimits.publicApplies({}, true)).toBe(true); // an admin who is in the account
  });

  it("V13 is not written to for a locked account nobody is signed in with", async () => {
    const { call, users } = setup();
    await users.changeLogons("bo", () => ["a-login"]);
    const res = await call("post", "/jigsaw", "bo").send({ name: "N", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], visibility: "owner" });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("logon-required");
  });

  it("V3 gets an account like any other, with an empty name and alias and a UID the database makes", async () => {
    const { call, visitor } = setup();
    const res = await call("post", "/jigsaw-users/anonymous").send({ language: "nb" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "", username: "", language: "nb", anonymous: true });
    expect(res.body.id).toBeTruthy();
    expect(res.body.id).not.toBe(await visitor()); // one for each visitor
    expect(res.body).not.toHaveProperty("protected"); // not verified
    expect((await call("get", `/jigsaw-users/${res.body.id}`)).body.anonymous).toBe(true);
    expect(Anonymous.is({ name: "", username: "" })).toBe(true);
    expect(Anonymous.is({ name: "Kari", username: "kari" })).toBe(false);
  });

  it("V5 is not in the list of accounts to choose from", async () => {
    const { call, visitor } = setup();
    await visitor();
    expect((await call("get", "/jigsaw-users")).body.map((u: { id: string }) => u.id)).toEqual(["anna", "bo", "boss"]);
  });

  it("V4 has the rights and limits of an account that is not verified: a few pictures, none public, and the AI", async () => {
    vi.restoreAllMocks(); // the real rule of who may make things public, which this is about
    const { call, add, visitor, asked } = setup();
    const id = await visitor();
    expect((await add(id, "everyone")).status).toBe(403);
    expect((await add(id, "shared")).status).toBe(403); // no sign-in: private or hidden
    const mine = (await add(id)).body as JigsawSpec;
    expect((await call("get", `/jigsaw/${mine.id}`, id)).status).toBe(200);
    expect((await call("get", `/jigsaw/${mine.id}`, "bo")).status).toBe(404); // private, like anybody else's
    await call("put", `/jigsaw-image/${mine.id}`, id).set("Content-Type", "image/jpeg").send(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 7)]));
    expect((await call("post", `/jigsaw/${mine.id}/classify?apply=true`, id)).status).toBeLessThan(300);
    expect(asked).toEqual(["classify"]);
    for (let i = 1; i < UNVERIFIED_PICTURES_MAX; i++) expect((await add(id)).status).toBe(201);
    expect((await add(id)).status).toBe(403);
  });

  it("V15 shares nothing: no link to send, and its rounds are its own", async () => {
    const { call, add, picture, visitor, start, move } = setup();
    const id = await visitor();
    const mine = (await add(id)).body as JigsawSpec;
    expect((await call("get", `/jigsaw/${mine.id}/share`, id)).status).toBe(409);
    const p = await picture();
    const started = await start(p.id, id);
    expect(started.status).toBe(201);
    expect(started.body.private).toBe(true); // nothing said: private all the same
    await move(p.id, started.body.id, id);
    expect((await call("get", `/jigsaw/${p.id}/plays`, "bo")).body).toEqual([]);
    expect((await call("get", `/jigsaw/${p.id}/plays/${started.body.id}`, "bo")).status).toBe(404);
    expect(JSON.stringify((await call("get", "/jigsaw-rounds")).body)).not.toContain(id);
    expect((await call("patch", `/jigsaw/${p.id}/plays/${started.body.id}/privacy`, id).send({ private: false })).status).toBe(409);
  });

  it("V15 hides a round made public by an earlier version, and keeps it private when the account gets a name", async () => {
    const { call, picture, visitor, start, move, plays } = setup();
    const id = await visitor();
    const p = await picture();
    const round = (await start(p.id, id)).body as PlaySpec;
    await move(p.id, round.id, id);
    await plays.update(p.id, round.id, (cur) => ({ ...cur, play: { ...cur.play, private: undefined, status: "solved" } })); // finished, so only privacy can keep it from the others
    expect((await call("get", `/jigsaw/${p.id}/plays`, "bo")).body).toEqual([]);
    expect((await call("put", `/jigsaw-users/${id}`, id).send({ name: "Kari", username: "kari" })).status).toBe(200);
    expect((await call("get", `/jigsaw/${p.id}/plays`, "bo")).body).toEqual([]); // still its player's alone
    expect((await call("patch", `/jigsaw/${p.id}/plays/${round.id}/privacy`, id).send({ private: false })).status).toBe(200); // who has a name may show it
    expect((await call("get", `/jigsaw/${p.id}/plays`, "bo")).body).toHaveLength(1);
  });

  it("V9 gets an account of its own at most so often from one address", async () => {
    const { call } = setup();
    for (let i = 0; i < 20; i++) expect((await call("post", "/jigsaw-users/anonymous", undefined, "10.0.0.1")).status).toBe(201);
    expect((await call("post", "/jigsaw-users/anonymous", undefined, "10.0.0.1")).status).toBe(429);
    expect((await call("post", "/jigsaw-users/anonymous", undefined, "10.0.0.2")).status).toBe(201);
  });
});

describe("a visitor who gives a name", () => {
  it("V6 is asked to make an account only without a name and without a sign-in that is verified for one", () => {
    const nameless = { anonymous: true };
    expect(Anonymous.asksForAccount(nameless, [])).toBe(true); // nobody signed in, or a login that is verified for nothing
    expect(Anonymous.asksForAccount(nameless, [{ id: "mine" }])).toBe(false);
    expect(Anonymous.asksForAccount(nameless, [{ id: "one" }, { id: "two" }])).toBe(false);
    expect(Anonymous.asksForAccount(nameless, null)).toBe(false); // the sign-in is not known yet: not shown to be taken away again
    expect(Anonymous.asksForAccount({}, [])).toBe(false); // it has a name
    expect(Anonymous.asksForAccount(null, [])).toBe(false); // nobody plays
  });

  it("V6 keeps the same UID, with the pictures and rounds, which say the name from then on", async () => {
    const { call, add, picture, visitor, start, move, plays, jigsaws } = setup();
    const id = await visitor();
    const mine = (await add(id)).body as JigsawSpec;
    const other = await picture();
    const round = (await start(other.id, id)).body as PlaySpec;
    await move(other.id, round.id, id);
    const res = await call("put", `/jigsaw-users/${id}`, id).send({ username: "Kari", name: "Kari" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, username: "kari", name: "Kari" });
    expect(res.body).not.toHaveProperty("anonymous");
    expect((await call("get", "/jigsaw-users")).body.map((u: { id: string }) => u.id)).toContain(id);
    expect((await jigsaws.list()).find((j) => j.id === mine.id)).toMatchObject({ ownerUid: id, author: "Kari" });
    expect((await plays.list(other.id, id))[0].userName).toBe("Kari");
  });

  it("V6 takes only an alias nobody has", async () => {
    const { call, visitor } = setup();
    const id = await visitor();
    expect((await call("put", `/jigsaw-users/${id}`, id).send({ username: "anna", name: "Anna" })).status).toBe(409);
    expect((await call("get", `/jigsaw-users/${id}`, id)).body.anonymous).toBe(true);
  });
});

describe("an account without a name that is not used", () => {
  it("V8 is never removed when somebody has locked it with a sign-in", async () => {
    const { call, visitor, users, later } = setup();
    const id = await visitor();
    await users.changeLogons(id, () => ["a-login"]);
    later(ANONYMOUS_KEEP_MS * 2);
    await visitor();
    expect(await users.get(id)).toBeTruthy();
    expect((await call("get", `/jigsaw-users/${id}`)).status).toBe(200);
  });

  it("V8 is removed with its pictures and rounds when new ones are made", async () => {
    const { add, picture, visitor, start, move, users, jigsaws, plays, later } = setup();
    const id = await visitor();
    const mine = (await add(id)).body as JigsawSpec;
    const other = await picture();
    await move(other.id, (await start(other.id, id)).body.id, id);
    later(ANONYMOUS_KEEP_MS - 1000);
    await visitor();
    expect(await users.get(id)).toBeTruthy();
    later(2000);
    await visitor();
    expect(await users.get(id)).toBeNull();
    expect((await jigsaws.list()).some((j) => j.id === mine.id)).toBe(false);
    expect(await plays.list(other.id, id)).toEqual([]);
    expect(Anonymous.unusedBefore(ANONYMOUS_KEEP_MS + 5)).toBe(5);
  });

  it("V8 is gone when it is asked for after its time, also with no new account since", async () => {
    const { call, visitor, later, users } = setup();
    const id = await visitor();
    later(ANONYMOUS_KEEP_MS - 1000);
    expect((await call("get", `/jigsaw-users/${id}`, id)).status).toBe(200);
    later(2000);
    expect((await call("get", `/jigsaw-users/${id}`, id)).status).toBe(404);
    expect(await users.get(id)).toBeNull();
    expect((await call("get", "/jigsaw-users/anna", "anna")).status).toBe(200); // an account with a name has no time
  });

  it("V8 is kept 30 days, unless a test says another time", () => {
    expect(ANONYMOUS_KEEP_MS).toBe(30 * 24 * 60 * 60 * 1000);
    for (const none of [undefined, "", "0", "-5", "soon"]) expect(Anonymous.keepMs(none), String(none)).toBe(ANONYMOUS_KEEP_MS);
    expect(Anonymous.keepMs("60")).toBe(60_000);
  });
});

describe("the guests of an earlier version", () => {
  const guest = `guest.${"a".repeat(24)}`;
  /** a round the guest played, as it is kept */
  async function guestRound(t: ReturnType<typeof setup>, jigsawId: string): Promise<void> {
    const helper = await t.visitor();
    const round = (await t.start(jigsawId, helper)).body as PlaySpec;
    await t.move(jigsawId, round.id, helper);
    await t.plays.update(jigsawId, round.id, (cur) => ({ ...cur, play: { ...cur.play, userId: guest, userName: "Guest" } }));
    t.guests.all.set(guest, { id: guest, createdAt: 1_000_000, lastUsedAt: 1_000_000 });
  }

  it("have their rounds moved into the account of the device, and are gone", async () => {
    const t = setup();
    const p = await t.picture();
    await guestRound(t, p.id);
    const id = await t.visitor();
    const res = await t.call("post", `/jigsaw-users/${id}/take-guest`, id).send({ guestId: guest });
    expect(res.body).toEqual({ moved: 1, kept: 0 });
    expect(await t.plays.list(p.id, id)).toHaveLength(1);
    expect(t.guests.all.has(guest)).toBe(false);
  });

  it("start no new rounds, and are removed with theirs when not used for long", async () => {
    const t = setup();
    const p = await t.picture();
    await guestRound(t, p.id);
    expect((await t.start(p.id, guest)).status).toBe(404); // a guest is no account
    t.later(GUEST_KEEP_MS + 1000);
    await t.visitor();
    expect(t.guests.all.has(guest)).toBe(false);
    expect(await t.plays.list(p.id, guest)).toEqual([]);
    expect(Guests.isId("anna")).toBe(false);
  });
});
