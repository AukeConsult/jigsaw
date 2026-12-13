import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { BoughtStore } from "../src/jigsaw/jigsaw-bought";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import type { Translator } from "../src/jigsaw/translator";
import { BoughtPackage, BoughtPackages, FeedItemData, FeedItemInput, FeedItems, JigsawSpec, UserLevel, PackageItem } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// A package is got (a free one) or bought: it is then kept under the account (`bought-packages`), and its pictures are in the account's search, and the account may open and play them. Nobody else finds or
// opens them (but their owner, and an admin). No money is taken: payment is not built.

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

function memoryBought(): BoughtStore & { of: Map<string, Map<string, BoughtPackage>> } {
  const of = new Map<string, Map<string, BoughtPackage>>();
  return {
    of,
    async list(userId) {
      return [...(of.get(userId)?.values() ?? [])];
    },
    async add(userId, bought) {
      if (!of.has(userId)) of.set(userId, new Map());
      of.get(userId)!.set(bought.packageId, bought);
    },
    async remove(userId, packageId) {
      of.get(userId)?.delete(packageId);
    },
  };
}

const translator: Translator = { translate: async (words, _from, to) => ({ made: Object.fromEntries(to.map((l) => [l, { title: words.title, ...(words.text ? { text: words.text } : {}) }])) }) };

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", plain: "user", other: "user" };
  const jigsaws = memoryJigsaws();
  const store = memoryBought();
  // these accounts are verified (only a verified account adds packages, see account-limits.test.ts): the flag the page is told, so the gate of these tests asks nobody for a token
  const users = memoryUsers("boss", "pub", "plain", "other");
  const get_ = users.get.bind(users);
  users.get = async (id) => {
    const found = await get_(id);
    return found ? ({ ...found, protected: true } as typeof found) : found;
  };
  const packagePictures: PackagePictures = { list: async (packageId) => ((await jigsaws.list()) as JigsawSpec[]).filter((j) => j.packageId === packageId) };
  const app = createJigsawApp({ follows: memoryFollows(),
    users,
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    accountPictures: memoryImages(),
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    packagePictures,
    bought: store,
    translator,
    tokenUsage: { add: async (_u, u) => ({ ...u, id: "u" }), list: async () => [] },
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const words = { masterLanguage: "en", title: "Forests", text: "Trees.", visibility: "everyone" };
  const pack = async (extra: Record<string, unknown> = {}) => (await call("post", "/jigsaw-packages", "pub").send({ ...words, ...extra })).body.item.id as string;
  const picture = async (packageId: string | undefined, name: string) =>
    (await call("post", "/jigsaw", "pub").send({ name, kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: "pub", ...(packageId ? { packageId } : {}) })).body as JigsawSpec;
  const get = (account: string, id: string, as: string | null = account) => call("put", `/jigsaw-users/${account}/bought-packages/${id}`, as ?? undefined);
  const found = async (as?: string) => ((await call("get", "/jigsaw-search/home?limit=50", as)).body.entries as { picture?: JigsawSpec }[]).flatMap((e) => (e.picture ? [e.picture.name] : [])).sort();
  return { call, pack, picture, get, found, store, words };
}

describe("what a package that is got is (the model)", () => {
  it("is kept with its price, and is owed for while payment is not built", () => {
    expect(BoughtPackages.of({ id: "k", price: 0, currency: "EUR" }, 5)).toEqual({ packageId: "k", boughtAt: 5, price: 0, paid: true });
    expect(BoughtPackages.of({ id: "k", price: 4900, currency: "NOK" }, 5)).toEqual({ packageId: "k", boughtAt: 5, price: 4900, currency: "NOK", paid: false });
  });

  it("is read as it is kept: only the known fields, and nothing for a document that names no package", () => {
    expect(BoughtPackages.stored({ packageId: "k", boughtAt: 2, price: 100, currency: "EUR", paid: true, extra: 1 })).toEqual({ packageId: "k", boughtAt: 2, price: 100, currency: "EUR", paid: true });
    expect(BoughtPackages.stored({ packageId: "k" })).toEqual({ packageId: "k", boughtAt: 0, price: 0, paid: true });
    expect(BoughtPackages.stored({ price: 1 })).toBeNull();
  });

  it("gives the pictures of the package, which are otherwise only their owner's", () => {
    const none = new Set<string>();
    expect(BoughtPackages.mayUse({}, undefined, none)).toBe(true); // in no package: its visibility decides
    expect(BoughtPackages.mayUse({ packageId: "k", ownerUid: "pub" }, undefined, none)).toBe(false);
    expect(BoughtPackages.mayUse({ packageId: "k", ownerUid: "pub" }, "plain", none)).toBe(false);
    expect(BoughtPackages.mayUse({ packageId: "k", ownerUid: "pub" }, "plain", new Set(["k"]))).toBe(true);
    expect(BoughtPackages.mayUse({ packageId: "k", ownerUid: "pub" }, "pub", none)).toBe(true);
    expect(BoughtPackages.mayUse({ packageId: "k", ownerUid: "boss" }, "pub", none, "pub")).toBe(true); // the owner of the package
  });
});

describe("getting or buying a package", () => {
  it("keeps it under the account, once, with the price it had, and lists what the account has", async () => {
    const { call, pack, get, store } = setup();
    const free = await pack();
    const priced = await pack({ price: 4900, currency: "NOK" });
    expect((await get("plain", free)).status).toBe(201);
    expect((await get("plain", free)).status).toBe(200); // had already
    expect((await get("plain", priced)).status).toBe(201);
    expect(store.of.get("plain")?.get(free)).toMatchObject({ price: 0, paid: true, boughtAt: NOW });
    expect(store.of.get("plain")?.get(priced)).toMatchObject({ price: 4900, currency: "NOK", paid: false });
    expect([...(await call("get", "/jigsaw-users/plain/bought-packages", "plain")).body.packageIds].sort()).toEqual([free, priced].sort());
    expect((await call("get", "/jigsaw-users/other/bought-packages", "other")).body.packageIds).toEqual([]);
  });

  it("is for the account itself (or an admin), and only for a package that can be seen and is active", async () => {
    const { call, pack, get, store } = setup();
    const id = await pack();
    expect((await get("plain", id, "other")).status).toBe(403);
    expect((await get("plain", id, null)).status).toBe(403);
    expect((await call("get", "/jigsaw-users/plain/bought-packages", "other")).status).toBe(403);
    expect((await get("plain", id, "boss")).status).toBe(201);
    expect((await get("nobody", id)).status).toBe(404); // no such account
    expect((await get("plain", await pack({ visibility: "hidden" }))).status).toBe(404);
    expect((await get("plain", await pack({ visibility: "owner" }))).status).toBe(404); // private: the owner's only
    expect((await get("plain", await pack({ to: 5 * DAY }))).status).toBe(404); // expired
    expect((await get("plain", "nothing"))?.status).toBe(404);
    expect(store.of.get("plain")?.size).toBe(1);
  });
});

describe("the pictures of a package", () => {
  it("are on the home page of who has added the package, in place of its tile; its maker and everybody else see the tile", async () => {
    const { call, pack, picture, get, found } = setup();
    const id = await pack();
    await picture(id, "Inside");
    await picture(undefined, "Outside");
    const standsFor = async (as?: string) => ((await call("get", "/jigsaw-search/home?limit=50", as)).body.entries as { tile?: FeedItemData }[]).flatMap((e) => (e.tile?.kind === "package" ? [e.tile.id] : []));
    for (const who of [undefined, "plain", "pub"]) expect(await found(who), String(who)).toEqual(["Outside"]);
    expect(await standsFor("plain")).toEqual([id]);
    await get("plain", id);
    expect(await found("plain")).toEqual(["Inside", "Outside"]);
    expect(await standsFor("plain")).toEqual([]);
    expect(await found("pub")).toEqual(["Outside"]); // who made it
    expect(await standsFor("pub")).toEqual([id]);
    expect(await found("other")).toEqual(["Outside"]);
    expect(await standsFor("other")).toEqual([id]);
  });


  it("are looked at by anybody while the package is on show, but played only by those who have it (their owner and an admin too)", async () => {
    const { call, pack, picture, get } = setup();
    const id = await pack();
    const inside = await picture(id, "Inside");
    const open = (as?: string) => call("get", `/jigsaw/${inside.id}`, as).then((r) => r.status);
    const rounds = (as?: string) => call("get", `/jigsaw/${inside.id}/plays`, as).then((r) => r.status);
    expect(await open()).toBe(200); // looking is not playing
    expect(await open("plain")).toBe(200);
    expect(await rounds("plain")).toBe(200); // its rounds are looked at too: a link to a challenge on it shows them
    expect((await call("post", `/jigsaw/${inside.id}/plays`, "plain").send({ userId: "plain" })).status).toBe(404);
    expect(await open("pub")).toBe(200);
    expect(await open("boss")).toBe(200);
    await get("plain", id);
    expect(await open("plain")).toBe(200);
    expect(await rounds("plain")).toBe(200);
    expect((await call("post", `/jigsaw/${inside.id}/plays`, "plain").send({ userId: "plain" })).status).not.toBe(404);
    expect(await open("other")).toBe(200);
    expect(await rounds("other")).toBe(200);
    expect((await call("post", `/jigsaw/${inside.id}/plays`, "other").send({ userId: "other" })).status).toBe(404);
  });

  it("are looked at by anybody, a private package's or an expired one's too (a link to one is sent by who has the package), but not those of a hidden package", async () => {
    const { call, pack, picture } = setup();
    for (const [extra, status] of [[{ visibility: "hidden" }, 404], [{ visibility: "owner" }, 200], [{ to: 5 * DAY }, 200]] as const) {
      const inside = await picture(await pack(extra), "Draft");
      expect((await call("get", `/jigsaw/${inside.id}`, "plain")).status, JSON.stringify(extra)).toBe(status);
      expect((await call("get", `/jigsaw/${inside.id}`, "pub")).status).toBe(200);
    }
  });

  it("are on the page of the package for everybody to see, which says who has it", async () => {
    const { call, pack, picture, get, words } = setup();
    const id = await pack();
    await picture(id, "Inside");
    const page = (as?: string) => call("get", `/jigsaw-feed/package/${id}`, as);
    expect((await page("plain")).body).toMatchObject({ bought: false });
    expect((await page("plain")).body.pictures).toHaveLength(1); // looked at as what the package holds
    expect((await page("pub")).body).toMatchObject({ bought: false });
    expect((await page("boss")).body).toMatchObject({ bought: false });
    await get("plain", id);
    expect((await page("plain")).body).toMatchObject({ bought: true });
    // what was got stays there for the one who has it, also when it is not on the home page any more
    await call("put", `/jigsaw-packages/${id}`, "pub").send({ ...words, visibility: "hidden" });
    expect((await page("plain")).status).toBe(200);
    expect((await page("other")).status).toBe(404);
  });
});

describe("the home page and a package that is got", () => {
  it("says which packages the account has got, and keeps them on the list of all", async () => {
    const { call, pack, get } = setup();
    const id = await pack();
    const tiles = async (as?: string) => (await call("get", "/jigsaw-feed", as)).body.items as FeedItemData[];
    await get("plain", id);
    expect((await tiles("plain")).find((t) => t.id === id)?.had).toBe(true);
    expect((await tiles("other")).find((t) => t.id === id)?.had).toBeUndefined();
    expect((await tiles()).find((t) => t.id === id)?.had).toBeUndefined();
  });

  it("gives the packages the account has got, also one that is not on the home page any more", async () => {
    const { call, pack, get, words } = setup();
    const kept = await pack();
    const gone = await pack();
    await pack(); // not got
    await get("plain", kept);
    await get("plain", gone);
    await call("put", `/jigsaw-packages/${gone}`, "pub").send({ ...words, visibility: "hidden" });
    const mine = async (as?: string) => (await call("get", "/jigsaw-feed/mine", as)).body.items as FeedItemData[];
    expect((await mine("plain")).map((t) => t.id).sort()).toEqual([kept, gone].sort());
    expect((await mine("plain")).every((t) => t.had)).toBe(true);
    expect(await mine("other")).toEqual([]);
    expect(await mine()).toEqual([]);
  });

  it("is only looked at by who has added it and did not make it", () => {
    expect(BoughtPackages.asBuyer(true, "karin", "leif")).toBe(true);
    expect(BoughtPackages.asBuyer(true, "karin", "karin")).toBe(false); // who made it, added too
    expect(BoughtPackages.asBuyer(false, "karin", "leif")).toBe(false); // not added: an admin's rights are as they were
    expect(BoughtPackages.asBuyer(false, "karin", "karin")).toBe(false);
  });

  it("sends whoever looks what is shown of a package, never how it is published", async () => {
    const { call, pack, picture, get } = setup();
    const id = await pack({ from: 1 * DAY, to: 200 * DAY });
    await picture(id, "Inside");
    await get("plain", id);
    const told = async (path: string, as?: string) => {
      const body = (await call("get", path, as)).body as { item?: FeedItemData; items?: FeedItemData[]; entries?: { tile?: FeedItemData }[] };
      return [body.item, ...(body.items ?? []), ...(body.entries ?? []).map((e) => e.tile)].find((t) => t?.id === id)!;
    };
    const asked: [string, string | undefined][] = [[`/jigsaw-feed/package/${id}`, "plain"], [`/jigsaw-feed/package/${id}`, "pub"], [`/jigsaw-feed/package/${id}`, "boss"], ["/jigsaw-feed", undefined], ["/jigsaw-feed/mine", "plain"], ["/jigsaw-search/home", "other"]];
    for (const [path, as] of asked) {
      const sent = await told(path, as);
      expect(sent.texts[0].title, path).toBe("Forests");
      expect(sent.ownerUid, path).toBe("pub");
      for (const hidden of ["from", "to", "slot", "visibility", "createdAt", "updatedAt", "sourceHash"]) expect(sent, `${path} ${as}: ${hidden}`).not.toHaveProperty(hidden);
    }
    // the editor's own route, for who may change it, has it all
    expect((await call("get", `/jigsaw-packages/${id}`, "pub")).body.item).toMatchObject({ from: 1 * DAY, to: 200 * DAY });
    expect((await call("get", `/jigsaw-packages/${id}`, "plain")).status).toBe(403);
  });

  it("tells only the owner that their package is private, for the banner on it", () => {
    const data = { id: "k", kind: "package", masterLanguage: "en", texts: [], visibility: "owner", ownerUid: "karin", to: 5 } as FeedItemData;
    expect(FeedItems.publicOf(data, "karin")).toEqual({ id: "k", kind: "package", masterLanguage: "en", texts: [], ownerUid: "karin", visibility: "owner" });
    expect(FeedItems.publicOf(data, "leif")).not.toHaveProperty("visibility");
    expect(FeedItems.publicOf(data)).not.toHaveProperty("visibility");
  });

  it("says that the account has it (the model)", () => {
    const tile = (had?: boolean) => FeedItems.of({ id: "k", kind: "package", masterLanguage: "en", texts: [{ language: "en", title: "Forests" }], ...(had ? { had } : {}) } as FeedItemData);
    expect((tile() as PackageItem).had).toBe(false);
    expect((tile(true) as PackageItem).had).toBe(true);
  });
});

describe("a round of a picture of a package", () => {
  const choice = { columns: 5, rows: 4, snapPercent: 25 };

  it("is started only for a player who has the package or owns the picture, whoever asks: an admin without it neither", async () => {
    const { call, pack, picture, get } = setup();
    const id = await pack();
    const inside = await picture(id, "Birch");
    const start = (player: string, as: string = player) => call("post", `/jigsaw/${inside.id}/plays`, as).send({ userId: player, ...choice });
    expect((await start("plain")).status).toBe(404); // it is not there for who has not got it
    expect((await start("boss")).status).toBe(403); // an admin sees it, but has not got it
    expect((await start("plain", "boss")).status).toBe(403); // nor can the admin start one for a player without it
    expect((await start("plain", "pub")).status).toBe(403); // nor the owner
    expect((await start("pub")).status).toBe(201); // the owner plays their own
    expect((await get("plain", id)).status).toBe(201);
    expect((await start("plain")).status).toBe(201);
  });

  it("is started by the owner of the package to try it out, also a picture that somebody else put there", async () => {
    const { call, pack } = setup();
    const id = await pack(); // pub's package
    const added = await call("post", "/jigsaw", "boss").send({ name: "Added", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: "boss", packageId: id });
    expect(added.status).toBe(201);
    expect((await call("get", `/jigsaw/${added.body.id}`, "pub")).status).toBe(200);
    expect((await call("post", `/jigsaw/${added.body.id}/plays`, "pub").send({ userId: "pub", ...choice })).status).toBe(201);
    expect((await call("get", `/jigsaw/${added.body.id}`, "other")).status).toBe(200); // may look
    expect((await call("post", `/jigsaw/${added.body.id}/plays`, "other").send({ userId: "other", ...choice })).status).toBe(404); // not play
  });
});

describe("leaving a package", () => {
  const choice = { columns: 5, rows: 4, snapPercent: 25 };
  const leave = (call: ReturnType<typeof setup>["call"], account: string, id: string, as: string | null = account) => call("delete", `/jigsaw-users/${account}/bought-packages/${id}`, as ?? undefined);

  it("takes the package out of the account's own: its pictures leave the home page, the package is not had, and a round of them is refused again; the maker's pictures and others' stay", async () => {
    const { call, pack, picture, get, found, store } = setup();
    const id = await pack();
    await picture(id, "Birch");
    await get("plain", id);
    await get("other", id);
    expect(await found("plain")).toContain("Birch");
    expect((await leave(call, "plain", id)).status).toBe(204);
    expect(store.of.get("plain")?.has(id)).toBe(false);
    expect((await call("get", "/jigsaw-users/plain/bought-packages", "plain")).body.packageIds).toEqual([]);
    expect(await found("plain")).not.toContain("Birch"); // it leaves the home page
    expect(await found("other")).toContain("Birch"); // what another account has is theirs
    const inside = (await call("get", "/jigsaw-search/home?limit=50", "other")).body.entries.find((e: { picture?: JigsawSpec }) => e.picture?.name === "Birch").picture as JigsawSpec;
    expect((await call("post", `/jigsaw/${inside.id}/plays`, "plain").send({ userId: "plain", ...choice })).status).toBe(404); // not there for who has not got it
    expect((await call("get", `/jigsaw/${inside.id}`, "plain")).status).toBe(200); // but it can still be looked at
    expect((await call("get", "/jigsaw-feed/package/" + id, "plain")).body.bought).toBe(false); // the page is as before it was added
  });

  it("can be undone by getting the package again, and the rounds played are kept and go on where they were", async () => {
    const { call, pack, picture, get } = setup();
    const id = await pack();
    const inside = await picture(id, "Birch");
    await get("plain", id);
    const round = (await call("post", `/jigsaw/${inside.id}/plays`, "plain").send({ userId: "plain", ...choice })).body as { id: string };
    expect(round.id).toBeTruthy();
    expect((await leave(call, "plain", id)).status).toBe(204);
    expect((await call("get", `/jigsaw/${inside.id}/plays/${round.id}`, "plain")).status).toBe(200); // the round is kept, and can still be read (and deleted)
    expect((await get("plain", id)).status).toBe(201); // added again
    expect((await call("get", `/jigsaw/${inside.id}/plays/${round.id}`, "plain")).status).toBe(200);
  });

  it("is for the account itself or an admin, and is quiet for a package that is not had or does not exist", async () => {
    const { call, pack, get, store } = setup();
    const id = await pack();
    await get("plain", id);
    expect((await leave(call, "plain", id, "other")).status).toBe(403); // another account's
    expect((await leave(call, "plain", id, null)).status).toBe(403); // nobody
    expect(store.of.get("plain")?.has(id)).toBe(true);
    expect((await leave(call, "other", id)).status).toBe(204); // not had: as it should be
    expect((await leave(call, "plain", "nothing")).status).toBe(204);
    expect((await leave(call, "nobody", id, "boss")).status).toBe(404); // no such account
    expect((await leave(call, "plain", id, "boss")).status).toBe(204); // an admin may
    expect(store.of.get("plain")?.has(id)).toBe(false);
  });

  it("is left alone for a priced package too: only the record goes (nothing was charged, nothing is refunded)", async () => {
    const { call, pack, get, store } = setup();
    const id = await pack({ price: 4900, currency: "NOK" });
    await get("plain", id);
    expect(store.of.get("plain")?.get(id)).toMatchObject({ price: 4900, paid: false });
    expect((await leave(call, "plain", id)).status).toBe(204);
    expect(store.of.get("plain")?.has(id)).toBe(false);
  });
});
