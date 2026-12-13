import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import type { Translator } from "../src/jigsaw/translator";
import { FeedItemData, FeedItemInput, JIGSAW_LANGUAGES, JigsawCut, JigsawSettings, JigsawSpec, JigsawVisibilities, UserLevel } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryChallenges, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// A package is like an offer, free or with a price, and it holds pictures. The pictures are ordinary pictures in the same collection as all the others, each linked to the package by `packageId`; they
// are not in the general list. A tile of the home page shows a package with how many pictures it holds and a few of their ids (chosen at random), and its page has all of them.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  return {
    async list() {
      return [...all.values()].reverse();
    },
    async get(id) {
      return all.get(id) ?? null;
    },
    async add(input: FeedItemInput) {
      const item = { ...input, id: `k${++n}`, createdAt: NOW } as FeedItemData;
      all.set(item.id, item);
      return item;
    },
    async update(id, input) {
      const before = all.get(id);
      if (!before) return null;
      const item = { ...input, id, createdAt: before.createdAt } as FeedItemData;
      all.set(id, item);
      return item;
    },
    async remove(id) {
      return all.delete(id);
    },
  };
}

const translator: Translator = { translate: async (words, _from, to) => ({ made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}`, ...(words.text ? { text: `${words.text} ${l}` } : {}) }])) }) };

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const jigsaws = memoryJigsaws();
  const feedPackages = memoryFeed();
  /** the pictures of a package, read from the jigsaws that are kept (the real one asks Firestore for `packageId`) */
  const packagePictures: PackagePictures = { list: async (packageId) => ((await jigsaws.list()) as JigsawSpec[]).filter((j) => j.packageId === packageId).sort((a, b) => b.createdAt - a.createdAt) };
  const users = memoryUsers("boss", "pub", "pub2", "plain");
  const app = createJigsawApp({ follows: memoryFollows(), challenges: memoryChallenges(),
    users,
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    accountPictures: memoryImages(),
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages,
    packagePictures,
    bought: { list: async () => [], add: async () => {}, remove: async () => {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    translator,
    tokenUsage: { add: async (userId, u) => ({ ...u, id: "u" }), list: async () => [] },
    random: () => 0,
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const settings = { name: "Harbour", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [] };
  const picture = (as: string, extra: Record<string, unknown> = {}) => call("post", "/jigsaw", as).send({ ...settings, ownerUid: as, ...extra });
  return { call, picture, jigsaws, feedPackages, users };
}

const pack = { masterLanguage: "en", title: "Summer holidays", text: "Pictures of sun and sea.", visibility: "everyone" };

describe("a package", () => {
  it("is free, or has a price in a currency, and is written like an offer: the words in every language, a date it is shown from and a date it expires", async () => {
    const { call } = setup();
    const free = await call("post", "/jigsaw-packages", "pub").send(pack);
    expect(free.status).toBe(201);
    expect(free.body.item).not.toHaveProperty("price");
    expect(free.body.item.texts).toHaveLength(JIGSAW_LANGUAGES.length);
    expect(free.body.translation).toBe("done");
    const priced = await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Winter", price: 4900, currency: "nok", from: 5 * DAY, to: 200 * DAY });
    expect(priced.body.item).toMatchObject({ kind: "package", price: 4900, currency: "NOK", from: 5 * DAY, to: 200 * DAY, ownerUid: "pub" });
    expect((await call("post", "/jigsaw-packages", "pub").send({ ...pack, price: -5 })).body.error).toMatch(/price/);
    expect((await call("post", "/jigsaw-packages", "plain").send(pack)).status).toBe(403);
    // an author who takes the price away makes it free
    const id = priced.body.item.id as string;
    expect((await call("put", `/jigsaw-packages/${id}`, "pub").send({ ...pack, title: "Winter" })).body.item).not.toHaveProperty("price");
  });

  it("has the categories of a picture, which are checked, kept and sent to the home page", async () => {
    const { call } = setup();
    const made = await call("post", "/jigsaw-packages", "pub").send({ ...pack, categories: ["nature", "animals"] });
    expect(made.status).toBe(201);
    expect([...(made.body.item.categories as string[])].sort()).toEqual(["animals", "nature"]);
    expect((await call("post", "/jigsaw-packages", "pub").send({ ...pack, categories: ["nothing"] })).body.error).toMatch(/not a category/);
    expect((await call("put", `/jigsaw-packages/${made.body.item.id}`, "pub").send({ ...pack, categories: ["nature", "animals", "travel", "art"] })).body.error).toMatch(/at most/);
    const shown = ((await call("get", "/jigsaw-feed")).body.items as FeedItemData[])[0];
    expect(shown.categories).toHaveLength(2);
    expect((await call("put", `/jigsaw-packages/${made.body.item.id}`, "pub").send({ ...pack, categories: [] })).body.item).not.toHaveProperty("categories");
  });

  it("holds ordinary pictures, each linked to it by `packageId`, which only its owner (or an admin) can put there", async () => {
    const { call, picture, jigsaws } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const made = await picture("pub", { packageId: id, visibility: undefined });
    expect(made.status).toBe(201);
    expect(made.body.packageId).toBe(id);
    expect((await jigsaws.list()).filter((j) => (j as JigsawSpec).packageId === id)).toHaveLength(1); // in the same collection as the rest
    expect((await picture("pub2", { packageId: id })).status).toBe(403); // not another publisher's package
    expect((await picture("boss", { packageId: id })).status).toBe(201); // an admin's
    expect((await picture("pub", { packageId: "nothing" })).status).toBe(400); // a package that is not there
    expect((await picture("pub", { packageId: "bad id" })).status).toBe(400);
    expect(new JigsawSettings({ ...settings(), packageId: 5 }).error()).toMatch(/package id/);
    expect(new JigsawSettings({ ...settings(), packageId: "ok_id-1" }).error()).toBe("");
    expect(JigsawSettings.fromStored("x", { ...settings(), packageId: "k1" } as never).packageId).toBe("k1");
  });

  it("takes in a picture that is uploaded already: it moves there and is public, and only one of the account's own that is in no package", async () => {
    const { call, picture, jigsaws } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const old = (await picture("pub", { visibility: "owner", description: "Boats", categories: ["nature"] })).body as JigsawSpec;
    const theirs = (await picture("pub2", { visibility: "owner" })).body as JigsawSpec;
    const choose = async () => ((await call("get", "/jigsaw-search/mine?movable=1", "pub")).body.items as JigsawSpec[]).map((j) => j.id);
    expect(await choose()).toEqual([old.id]);
    const move = (pictureId: string, as: string) => call("put", `/jigsaw/${pictureId}/package`, as).send({ packageId: id });
    expect((await move(old.id, "pub2")).status).toBe(403); // not their package
    expect((await move(theirs.id, "pub")).status).toBe(403); // not their picture
    expect((await move(old.id, "pub")).status).toBe(204);
    const moved = (await jigsaws.list()).find((j) => j.id === old.id) as JigsawSpec;
    expect(JigsawVisibilities.restricted(moved.visibility)).toBe(false); // public: it was private
    expect(moved).toMatchObject({ packageId: id, name: "Harbour", description: "Boats", categories: ["nature"], ownerUid: "pub", createdAt: old.createdAt });
    expect(await choose()).toEqual([]);
    expect((await move(old.id, "pub")).body.error).toMatch(/in a package already/);
    expect((await call("put", `/jigsaw/nothing/package`, "pub").send({ packageId: id })).status).toBe(404);
    expect((await call("put", `/jigsaw/${old.id}/package`, "pub").send({ packageId: "nothing" })).status).toBe(400);
  });

  it("stands for its pictures on the home page, under Package too: none of them is listed by itself, for who made it neither", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    await picture("pub", { packageId: id, visibility: undefined });
    await picture("boss", { packageId: id, visibility: undefined });
    for (const who of ["pub", "pub2", undefined]) {
      const entries = (await call("get", "/jigsaw-search/home?kinds=package", who)).body.entries as { picture?: JigsawSpec; tile?: { id: string } }[];
      expect(entries.map((e) => e.picture?.id ?? e.tile?.id), String(who)).toEqual([id]);
    }
    expect((await call("get", "/jigsaw-search/facets", "pub")).body).toMatchObject({ total: 0, packages: 1, kinds: { package: 1 } });
  });

  it("gives a picture back when it is taken out: in no package and private, by somebody who may change the package", async () => {
    const { call, picture, jigsaws } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const inside = (await picture("pub", { packageId: id, visibility: undefined, description: "Boats" })).body as JigsawSpec;
    const out = (as: string) => call("delete", `/jigsaw/${inside.id}/package`, as);
    expect((await out("pub2")).status).toBe(403);
    expect((await out("plain")).status).toBe(403);
    expect((await out("pub")).status).toBe(204);
    const free = (await jigsaws.list()).find((j) => j.id === inside.id) as JigsawSpec;
    expect(free.packageId).toBeUndefined();
    expect(free).toMatchObject({ visibility: "owner", name: "Harbour", description: "Boats", ownerUid: "pub", createdAt: inside.createdAt });
    expect((await out("pub")).body.error).toMatch(/not in a package/);
    expect((await call("delete", "/jigsaw/nothing/package", "pub")).status).toBe(404);
    // it can be moved in again, and an admin may take it out
    expect((await call("put", `/jigsaw/${inside.id}/package`, "pub").send({ packageId: id })).status).toBe(204);
    expect((await out("boss")).status).toBe(204);
  });

  it("stamps its language on each new picture of it, whatever the page says, and the picture keeps it", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, masterLanguage: "nb" })).body.item.id as string;
    const made = (await picture("pub", { packageId: id, language: "de", visibility: undefined })).body as JigsawSpec;
    expect(made.language).toBe("nb");
    const { id: pictureId, createdAt: _at, ...input } = made;
    expect((await call("put", `/jigsaw/${pictureId}`, "pub").send({ ...input, language: "fr" })).body.language).toBe("nb");
    expect((await picture("pub", { language: "de" })).body.language).toBe("de"); // a picture in no package has the one it was made with
  });

  it("stays in it when the picture is changed, though the change does not say the package, and is not moved by one that names another", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const other = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const one = (await picture("pub", { packageId: id })).body as JigsawSpec;
    const change = { ...settings(), kind: "picture", name: "Renamed", ownerUid: "pub" };
    const renamed = await call("put", `/jigsaw/${one.id}`, "pub").send(change);
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: "Renamed", packageId: id });
    expect((await call("put", `/jigsaw/${one.id}`, "pub").send({ ...change, packageId: other })).body.packageId).toBe(id);
    expect(((await call("get", `/jigsaw-packages/${id}/pictures`, "pub")).body.pictures as JigsawSpec[]).map((p) => p.name)).toEqual(["Renamed"]);
  });

  it("has a list of its pictures for its owner, and cannot be deleted while it has any", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    expect((await call("get", `/jigsaw-packages/${id}/pictures`, "pub")).body.pictures).toEqual([]);
    const one = (await picture("pub", { packageId: id })).body as JigsawSpec;
    expect(((await call("get", `/jigsaw-packages/${id}/pictures`, "pub")).body.pictures as JigsawSpec[]).map((p) => p.id)).toEqual([one.id]);
    expect((await call("get", `/jigsaw-packages/${id}/pictures`, "pub2")).status).toBe(403);
    expect((await call("delete", `/jigsaw-packages/${id}`, "pub")).status).toBe(409); // none is left without its package
    expect((await call("delete", `/jigsaw/${one.id}`, "pub")).status).toBe(204);
    expect((await call("delete", `/jigsaw-packages/${id}`, "pub")).status).toBe(204);
  });

  it("keeps its pictures out of the general list, of who made it too", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    await picture("pub", { packageId: id, name: "Inside" });
    const outside = (await picture("pub", { name: "Outside" })).body as JigsawSpec;
    const found = async (as: string) => ((await call("get", "/jigsaw-search/home?limit=50", as)).body.entries as { picture?: JigsawSpec }[]).flatMap((e) => (e.picture ? [e.picture.id] : []));
    expect(await found("pub2")).toEqual([outside.id]);
    expect(await found("pub")).toEqual([outside.id]);
  });
});

describe("a package on the home page", () => {
  it("comes with how many pictures it holds and a few of their ids, only public ones; a package with none has none", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send(pack)).body.item.id as string;
    const empty = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Empty" })).body.item.id as string;
    const a = (await picture("pub", { packageId: id, name: "A" })).body as JigsawSpec;
    const b = (await picture("pub", { packageId: id, name: "B" })).body as JigsawSpec;
    await picture("pub", { packageId: id, name: "Secret", visibility: "owner" }); // a private one is not shown
    const items = (await call("get", "/jigsaw-feed")).body.items as FeedItemData[];
    const shown = items.find((i) => i.id === id) as FeedItemData;
    expect(shown.pictureCount).toBe(2);
    expect([...(shown.coverIds ?? [])].sort()).toEqual([a.id, b.id].sort());
    const none = items.find((i) => i.id === empty) as FeedItemData;
    expect(none).toMatchObject({ pictureCount: 0, coverIds: [] });
  });

  it("is only shown while it is active", async () => {
    const { call } = setup();
    await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Over", to: 5 * DAY });
    await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Later", from: 150 * DAY });
    await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Now" });
    const titles = ((await call("get", "/jigsaw-feed")).body.items as FeedItemData[]).map((i) => i.texts[0].title);
    expect(titles).toEqual(["Now"]);
  });

  it("has a page with all its public pictures, for a package that is active and nothing else", async () => {
    const { call, picture } = setup();
    const id = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, price: 990, currency: "EUR" })).body.item.id as string;
    const over = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, to: 5 * DAY })).body.item.id as string;
    await picture("pub", { packageId: id, name: "A" });
    await picture("pub", { packageId: id, name: "B" });
    await picture("pub", { packageId: id, name: "Private", visibility: "owner" });
    const res = await call("get", `/jigsaw-feed/package/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.item).toMatchObject({ id, price: 990, currency: "EUR", pictureCount: 2 });
    expect((res.body.pictures as JigsawSpec[]).map((p) => p.name).sort()).toEqual(["A", "B"]);
    expect(((await call("get", `/jigsaw-feed/package/${id}?pictures=1`)).body.pictures as JigsawSpec[]).length).toBe(1); // (a card asks for a few only)
    expect(((await call("get", `/jigsaw-feed/package/${id}?pictures=0`)).body.pictures as JigsawSpec[]).length).toBe(0);
    expect((await call("get", `/jigsaw-feed/package/${over}`)).status).toBe(404);
    expect((await call("get", "/jigsaw-feed/package/nothing")).status).toBe(404);
  });
});

describe("a package that is private or hidden", () => {
  it("is shown, with its pictures, only to its owner when private, and to nobody when hidden: on the home page and on its page", async () => {
    const { call, picture } = setup();
    const secret = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Secret", visibility: "owner" })).body.item.id as string;
    const gone = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Gone", visibility: "hidden" })).body.item.id as string;
    await picture("pub", { packageId: secret, name: "Inside" });
    const titles = async (as?: string) => ((await call("get", "/jigsaw-feed", as)).body.items as FeedItemData[]).map((i) => i.texts[0].title);
    expect(await titles("pub")).toEqual(["Secret"]);
    expect(await titles()).toEqual([]);
    expect(await titles("pub2")).toEqual([]);
    const mine = await call("get", `/jigsaw-feed/package/${secret}`, "pub");
    expect(mine.status).toBe(200);
    expect(mine.body.item.visibility).toBe("owner"); // the page says it is private
    expect((mine.body.pictures as JigsawSpec[]).map((p) => p.name)).toEqual(["Inside"]);
    expect((await call("get", `/jigsaw-feed/package/${secret}`)).status).toBe(404);
    expect((await call("get", `/jigsaw-feed/package/${secret}`, "pub2")).status).toBe(404);
    expect((await call("get", `/jigsaw-feed/package/${gone}`, "pub")).status).toBe(404);
  });

  it("is still opened by its owner and an admin when its time is past (or not come), with its pictures, and by nobody else; a hidden one by nobody", async () => {
    const { call, picture } = setup();
    const day = 24 * 60 * 60 * 1000;
    const old = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Old", to: NOW - day })).body.item.id as string;
    const later = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Later", from: NOW + day })).body.item.id as string;
    const gone = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Gone", to: NOW - day, visibility: "hidden" })).body.item.id as string;
    await picture("pub", { packageId: old, name: "Inside" });
    for (const id of [old, later]) {
      for (const as of ["pub", "boss"]) {
        const found = await call("get", `/jigsaw-feed/package/${id}`, as);
        expect(found.status, `${id} ${as}`).toBe(200);
      }
      for (const as of [undefined, "pub2", "plain"]) expect((await call("get", `/jigsaw-feed/package/${id}`, as)).status, `${id} ${as}`).toBe(404);
    }
    expect(((await call("get", `/jigsaw-feed/package/${old}`, "pub")).body.pictures as JigsawSpec[]).map((p) => p.name)).toEqual(["Inside"]);
    // the page is told that its time is past (it says so on top), never the days
    for (const as of ["pub", "boss"]) {
      const answer = (await call("get", `/jigsaw-feed/package/${old}`, as)).body;
      expect(answer.expired, as).toBe(true);
      expect(answer.item, as).not.toHaveProperty("to");
    }
    const live = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Live", to: NOW + day })).body.item.id as string;
    expect((await call("get", `/jigsaw-feed/package/${live}`, "pub")).body).not.toHaveProperty("expired");
    for (const as of ["pub", "boss"]) expect((await call("get", `/jigsaw-feed/package/${gone}`, as)).status).toBe(404);
  });

  it("is on the home page only between the day it is shown from and the day it expires: never before, never after, not for its owner or an admin either", async () => {
    const { call, picture } = setup();
    const day = 24 * 60 * 60 * 1000;
    const ids = {
      old: (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Old", to: NOW - day })).body.item.id as string,
      later: (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Later", from: NOW + day })).body.item.id as string,
      now: (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Now", from: NOW - day, to: NOW + day })).body.item.id as string,
    };
    for (const id of Object.values(ids)) await picture("pub", { packageId: id, name: `In ${id}` });
    for (const as of [undefined, "pub", "pub2", "boss"]) {
      const feed = ((await call("get", "/jigsaw-feed", as)).body.items as FeedItemData[]).map((i) => i.texts[0].title);
      expect(feed, `feed ${as}`).toEqual(["Now"]);
      const home = (await call("get", "/jigsaw-search/home?limit=50", as)).body.entries as { tile?: FeedItemData }[];
      expect(home.flatMap((e) => (e.tile ? [e.tile.texts[0].title] : [])), `home ${as}`).toEqual(["Now"]);
    }
  });

  it("leaves the pictures of a package whose time is past out of the list of its owner's pictures, and keeps the others", async () => {
    const { call, picture } = setup();
    const day = 24 * 60 * 60 * 1000;
    const old = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Old", to: NOW - day })).body.item.id as string;
    const live = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Live" })).body.item.id as string;
    await picture("pub", { packageId: old, name: "Of the old" });
    await picture("pub", { packageId: live, name: "Of the live" });
    await picture("pub", { name: "Alone" });
    const names = async () => ((await call("get", "/jigsaw-search/mine?limit=50", "pub")).body.items as { name: string }[]).map((p) => p.name).sort();
    expect(await names()).toEqual(["Alone", "Of the live"]);
    // they are still on the page of the package, for its owner (where they are taken out or deleted)
    expect(((await call("get", `/jigsaw-packages/${old}/pictures`, "pub")).body.pictures as { name: string }[]).map((p) => p.name)).toEqual(["Of the old"]);
  });

  it("gives the maker of a picture in a package the link to send (the package gives the right), unless the package is hidden", async () => {
    const { call, picture } = setup();
    const open = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Open" })).body.item.id as string;
    const hid = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Hid", visibility: "hidden" })).body.item.id as string;
    const inOpen = (await picture("pub", { packageId: open })).body.id as string;
    const inHid = (await picture("pub", { packageId: hid })).body.id as string;
    expect((await call("get", `/jigsaw/${inOpen}/share`, "pub")).status).toBe(200);
    expect((await call("get", `/jigsaw/${inHid}/share`, "pub")).status).toBe(409);
    // a stranger has no key to send; the key of a package's picture is a link: whoever holds it starts a round without the package, the key of nothing else does
    expect((await call("get", `/jigsaw/${inOpen}/share`, "plain")).status).toBe(404);
    const key = (await call("get", `/jigsaw/${inOpen}/share`, "pub")).body.key as string;
    const [size] = JigsawCut.pieceChoices(200, 150);
    const start = (id: string, headers: object = {}) => call("post", `/jigsaw/${id}/plays`, "plain").set(headers).send({ userId: "plain", columns: size.columns, rows: size.rows, snapPercent: 25 });
    expect((await start(inOpen)).status).toBe(404); // entering the package's picture without the package or a link
    expect((await start(inOpen, { "X-Jigsaw-Share": "x".repeat(32) })).status).toBe(404);
    expect((await start(inHid, { "X-Jigsaw-Share": key })).status).toBe(404);
    expect((await start(inOpen, { "X-Jigsaw-Share": key })).status).toBe(201);
  });

  it("lets a guest account with no name take a challenge on a picture of a package, and play the round it gets", async () => {
    const { call, picture, users } = setup();
    const [size] = JigsawCut.pieceChoices(200, 150);
    const choice = { columns: size.columns, rows: size.rows, snapPercent: 25 };
    const open = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Open" })).body.item.id as string;
    const inside = (await picture("pub", { packageId: open })).body.id as string;
    const theirs = (await call("post", `/jigsaw/${inside}/plays`, "pub").send({ userId: "pub", ...choice })).body.id as string;
    const guest = (await users.createAnonymous!({ language: "en", createdAt: 1 })).id;
    const asGuest = (method: "get" | "post" | "patch", path: string) => call(method as never, path, guest).set("X-Jigsaw-Round", theirs);
    expect((await asGuest("get", `/jigsaw/${inside}`)).status).toBe(200);
    expect((await asGuest("get", `/jigsaw/${inside}/plays/${theirs}`)).status).toBe(200);
    const taken = await asGuest("post", `/jigsaw/${inside}/plays`).send({ userId: guest, challengeOf: theirs });
    expect(taken.status, JSON.stringify(taken.body)).toBeLessThan(300);
    const mine = taken.body.id as string;
    expect((await asGuest("get", `/jigsaw/${inside}/plays/${mine}`)).status).toBe(200);
  });

  it("lets anybody look at the rounds of a picture of a package, expired too, and start one only with the package or a link to it; nothing of a hidden package", async () => {
    const { call, picture } = setup();
    const [size] = JigsawCut.pieceChoices(200, 150);
    const choice = { columns: size.columns, rows: size.rows, snapPercent: 25 };
    const open = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Open" })).body.item.id as string;
    const old = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Old", to: NOW - DAY })).body.item.id as string;
    const hid = (await call("post", "/jigsaw-packages", "pub").send({ ...pack, title: "Hid", visibility: "hidden" })).body.item.id as string;
    const inOpen = (await picture("pub", { packageId: open, name: "In the open" })).body.id as string;
    const inOld = (await picture("pub", { packageId: old, name: "In the old" })).body.id as string;
    const inHid = (await picture("pub", { packageId: hid, name: "In the hidden" })).body.id as string;
    const round = async (id: string) => (await call("post", `/jigsaw/${id}/plays`, "pub").send({ userId: "pub", ...choice })).body.id as string;
    const [one, two, three] = [await round(inOpen), await round(inOld), await round(inHid)];
    for (const as of [undefined, "plain"]) {
      expect((await call("get", `/jigsaw/${inOpen}/plays/${one}`, as)).status, `${as}`).toBe(200);
      expect(Array.isArray((await call("get", `/jigsaw/${inOpen}/plays`, as)).body), `${as} list`).toBe(true);
      expect((await call("get", `/jigsaw/${inOld}/plays/${two}`, as)).status, `${as} old`).toBe(200);
      expect((await call("get", `/jigsaw/${inHid}/plays/${three}`, as)).status, `${as} hidden`).toBe(404);
    }
    // to play it the package is needed, or a link to it (the id of a round of it is one): a plain start is not let in, a challenge is taken
    expect((await call("post", `/jigsaw/${inOpen}/plays`, "plain").send({ userId: "plain", ...choice })).status).toBe(404);
    const taken = await call("post", `/jigsaw/${inOpen}/plays`, "plain").set("X-Jigsaw-Round", one).send({ userId: "plain", challengeOf: one });
    expect(taken.status).toBeLessThan(300);
  });
});

function settings() {
  return { name: "Harbour", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [] as never[] };
}
