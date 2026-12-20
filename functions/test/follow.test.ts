import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import { FeedItemData, Follows, JigsawSpec } from "../src/models";
import { TEST_KEY_SECRET, memoryChallenges, memoryCodes, memoryFavorites, memoryFollows, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryThumbs, memoryUsers } from "./memory-plays";

// Following (`models/shared/follow.ts`, `/jigsaw-follows`): an account follows another account or one picture, to have it on its own home page; only it is told; a follow goes with what it names and with who follows.

const feed = (items: FeedItemData[]) => ({ list: async () => items, get: async (id: string) => items.find((i) => i.id === id) ?? null }) as unknown as FeedStore;

/** `ann` follows, `bob` and `cat` have pictures: of each what everybody sees on the front page, what is owner public, private or hidden, and one in a package */
async function setup() {
  const users = memoryUsers("ann", "bob", "cat", "dee");
  // everybody but `dee` has a verified login; `dee` is a guest account: it has no page of its own (`AccountLimits.hasFeed`), so it is not to follow
  const get = users.get.bind(users);
  const guests = new Set(["dee"]);
  users.get = async (id) => {
    const found = await get(id);
    return found && !guests.has(id) ? ({ ...found, protected: true } as typeof found) : found;
  };
  const jigsaws = memoryJigsaws();
  const follows = memoryFollows();
  const add = async (ownerUid: string, name: string, visibility?: string, extra: Record<string, unknown> = {}) =>
    (await jigsaws.add({ name, ownerUid, visibility, kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], language: "en", ...extra } as never)).id;
  const ids = {
    front: await add("bob", "front"),
    open: await add("bob", "open", "shared"),
    secret: await add("bob", "secret", "owner"),
    gone: await add("bob", "gone", "hidden"),
    inside: await add("bob", "inside", "shared", { packageId: "summer" }),
    cats: await add("cat", "cats", "shared"),
    mine: await add("ann", "mine", "shared"),
  };
  const packages = [{ id: "summer", kind: "package", ownerUid: "bob", visibility: "shared", masterLanguage: "en", title: "summer", createdAt: 1, status: "active", texts: [{ language: "en", title: "summer", by: "author" }] } as FeedItemData];
  const all = async () => await jigsaws.list();
  const packagePictures: PackagePictures = { list: async (packageId) => (await all()).filter((p) => p.packageId === packageId) };
  const app = createJigsawApp({
    users,
    levels: { of: async (who) => (who === "bob" ? "publisher" : "user"), forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    jigsawOriginals: memoryImages(),
    jigsawThumbs: memoryThumbs(),
    accountPictures: memoryImages(),
    plays: memoryPlays(),
    challenges: memoryChallenges(),
    favorites: memoryFavorites(),
    follows,
    shareSecret: TEST_KEY_SECRET,
    // no login in this test: only the link codes are touched, when an account is deleted
    logons: { verifier: { verify: async () => { throw new Error("no logins here"); } }, accounts: { sync: async () => { throw new Error("not used"); }, read: async () => ({}) }, directory: { gone: async () => [] }, codes: memoryCodes() },
    jigsawSearch: { load: async () => (await all()) as never, ofOwner: async (u) => (await all()).filter((p) => p.ownerUid === u) as never, forget() {} },
    feedInfo: feed([]),
    feedOffers: feed([]),
    feedPackages: feed(packages),
    packagePictures,
    bought: { list: async () => [], add: async () => {} },
  });
  const call = (method: "get" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  /** the names on the home page of this person, in order; a package by its id */
  const home = async (as?: string, query = "") => {
    const answer = (await call("get", `/jigsaw-search/home?limit=100${query}`, as).expect(200)).body as { entries: { picture?: JigsawSpec; tile?: FeedItemData }[] };
    return answer.entries.map((e) => e.picture?.name ?? e.tile!.id);
  };
  const follow = (kind: string, id: string, as = "ann") => call("put", `/jigsaw-follows/${kind}/${id}`, as);
  return { users, jigsaws, follows, ids, call, home, follow, guests };
}

describe("following an account", () => {
  it("puts its owner public pictures and packages on the follower's home page, and nobody else's", async () => {
    const { home, follow } = await setup();
    expect(await home("ann")).toEqual(["front"]);
    await follow("account", "bob").expect(204);
    expect((await home("ann")).sort()).toEqual(["front", "open", "summer"]);
    expect(await home("cat")).toEqual(["front"]); // somebody else follows nothing
    expect(await home()).toEqual(["front"]); // and nobody
  });

  it("never gives a private or hidden one, and can be stopped", async () => {
    const { home, follow, call } = await setup();
    await follow("account", "bob").expect(204);
    expect(await home("ann")).not.toContain("secret");
    expect(await home("ann")).not.toContain("gone");
    await call("delete", "/jigsaw-follows/account/bob", "ann").expect(204);
    expect(await home("ann")).toEqual(["front"]);
  });

  it("is not for oneself, for nobody, or for an account that is not there", async () => {
    const { follow, call } = await setup();
    await follow("account", "ann").expect(400);
    await follow("account", "nobody-here").expect(404);
    await follow("account", "dee").expect(404); // a guest account has no page to follow (`AccountLimits.hasFeed`)
    await follow("package", "summer").expect(400);
    await call("put", "/jigsaw-follows/account/bob").expect(401);
    await call("get", "/jigsaw-follows").expect(401);
  });
});

describe("following one picture", () => {
  it("puts that picture on the home page, and first", async () => {
    const { home, follow, ids } = await setup();
    await follow("picture", ids.cats).expect(204);
    expect(await home("ann")).toEqual(["cats", "front"]); // older than "front" and placed before it
    expect(await home("cat")).toEqual(["front"]);
  });

  it("is not for a private or hidden one, one of a package, or one's own", async () => {
    const { follow, ids } = await setup();
    for (const id of [ids.secret, ids.gone, ids.inside, ids.mine, "nothing"]) await follow("picture", id).expect(404);
  });
});

describe("what a person follows", () => {
  it("is told to them, and lists only what can still be seen", async () => {
    const { follow, call, ids, jigsaws } = await setup();
    await follow("account", "bob").expect(204);
    await follow("picture", ids.cats).expect(204);
    expect((await call("get", "/jigsaw-follows", "ann").expect(200)).body).toEqual({ accounts: ["bob"], pictures: [ids.cats] });
    const shown = (await call("get", "/jigsaw-follows/shown", "ann").expect(200)).body;
    expect(shown.accounts.map((a: { username: string }) => a.username)).toEqual(["bob"]);
    expect(shown.pictures.map((p: { name: string }) => p.name)).toEqual(["cats"]);
    const cats = (await jigsaws.list()).find((j) => j.id === ids.cats)!;
    await jigsaws.update(ids.cats, { ...cats, visibility: "owner" });
    expect((await call("get", "/jigsaw-follows/shown", "ann").expect(200)).body.pictures).toEqual([]);
  });

  it("leaves out an account that has lost its login, since it has no page now", async () => {
    const { follow, call, guests } = await setup();
    await follow("account", "bob").expect(204);
    guests.add("bob");
    expect((await call("get", "/jigsaw-follows/shown", "ann").expect(200)).body.accounts).toEqual([]);
  });

  it("can be all the home page shows: the bookmark", async () => {
    const { follow, home, call } = await setup();
    await follow("account", "bob").expect(204);
    expect((await home("ann", "&followed=true")).sort()).toEqual(["front", "open", "summer"]); // not "cats": it is not followed
    expect((await call("get", "/jigsaw-search/facets?followed=true", "ann").expect(200)).body.total).toBe(2); // the counts agree: two pictures
    expect(await home("cat", "&followed=true")).toEqual([]); // follows nothing
    expect(await home(undefined, "&followed=true")).toEqual([]); // nobody follows anything
  });

  it("has, under the bookmark, also the pictures of a package of a followed account", () => {
    const followed = Follows.of([{ kind: "account", targetId: "bob" }, { kind: "picture", targetId: "cats" }]);
    expect(Follows.isFrom(followed, { id: "in", ownerUid: "bob", visibility: "shared", packageId: "summer" })).toBe(true);
    expect(Follows.isFrom(followed, { id: "cats", ownerUid: "cat", visibility: "shared" })).toBe(true);
    for (const picture of [{ id: "in", ownerUid: "bob", visibility: "owner", packageId: "summer" }, { id: "in", ownerUid: "cat", packageId: "p" }, { id: "other", ownerUid: "cat" }]) expect(Follows.isFrom(followed, picture), JSON.stringify(picture)).toBe(false);
  });
});

describe("what is worth following by itself", () => {
  it("is an owner public picture in no package: not one on the front page, private, hidden or of a package", () => {
    expect(Follows.worthFollowing({ visibility: "shared" })).toBe(true);
    for (const picture of [{}, { visibility: "everyone" }, { visibility: "owner" }, { visibility: "hidden" }, { visibility: "shared", packageId: "p" }]) expect(Follows.worthFollowing(picture), JSON.stringify(picture)).toBe(false);
  });
});

describe("cleaning up", () => {
  it("takes every follow of a picture that is deleted", async () => {
    const { follow, follows, call, ids } = await setup();
    await follow("picture", ids.open).expect(204);
    await follow("picture", ids.open, "cat").expect(204);
    await follow("picture", ids.cats).expect(204);
    await call("delete", `/jigsaw/${ids.open}`, "bob").expect(204);
    expect([...follows.all.values()].map((f) => f.targetId)).toEqual([ids.cats]);
  });

  it("takes, with an account that is deleted, what it followed, who followed it and who followed its pictures", async () => {
    const { follow, follows, call, ids } = await setup();
    await follow("account", "cat").expect(204);
    await follow("picture", ids.cats, "bob").expect(204);
    await follow("account", "bob", "cat").expect(204);
    await follow("picture", ids.open, "cat").expect(204);
    await follow("picture", ids.open).expect(204); // not about cat: it stays
    await call("delete", "/jigsaw-users/cat", "cat").expect(204);
    expect([...follows.all.values()].map((f) => Follows.idOf(f.userId, f.kind, f.targetId))).toEqual([Follows.idOf("ann", "picture", ids.open)]);
  });
});
