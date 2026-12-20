import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import { AccountHit, FeedItemData, GLOBAL_SENT, GlobalAnswer, GlobalSearch, JigsawSpec, JigsawUserSpec, JigsawUsers } from "../src/models";
import { TEST_KEY_SECRET, memoryFollows, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// The search of everything (`GET /jigsaw-search/global`, `FeedEngine.search`, `GlobalSearch`): accounts, pictures and packages in one answer, found by the rules of the pages they live on, never more.

const packageDoc = (id: string, title: string, ownerUid: string, visibility: string | undefined): FeedItemData =>
  ({ id, kind: "package", ownerUid, visibility, masterLanguage: "en", title, createdAt: 1, status: "active", texts: [{ language: "en", title, by: "author" }, { language: "de", title: `${title} (de)`, by: "ai" }] }) as unknown as FeedItemData;
const feed = (items: FeedItemData[]) => ({ list: async () => items, get: async (id: string) => items.find((i) => i.id === id) ?? null }) as unknown as FeedStore;

const picture = (id: string, name: string, ownerUid: string, visibility: string | undefined, extra: Record<string, unknown> = {}): JigsawSpec =>
  ({ id, ownerUid, visibility, kind: "picture", name, width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], createdAt: 1, language: "en", ...extra }) as unknown as JigsawSpec;

function setup() {
  const pictures = [
    picture("front", "Sunset on the fjord", "ann", undefined),
    picture("open", "A sunset for friends", "ann", "shared"),
    picture("secret", "Sunset secret", "ann", "owner"),
    picture("gone", "Sunset hidden", "ann", "hidden"),
    picture("inside", "Sunset in a package", "ann", "shared", { packageId: "summer" }),
    picture("other", "Sunset by bob", "bob", undefined),
    picture("try", "Sunset of a guest", "cat", "shared"),
    picture("inTheirs", "Sunset package picture", "bob", undefined, { packageId: "theirs" }),
    picture("elsewhere", "Mountains", "bob", undefined),
    picture("translated", "Berg", "bob", undefined, { translations: { en: { name: "Mountain lake" } } }),
  ];
  const users = memoryUsers("ann", "bob", "cat");
  // ann and bob have a logon (the flag a page is told), cat has none: a guest account has no page of its own
  const verified = (found: JigsawUserSpec | null, id: string) => (found && id !== "cat" ? ({ ...found, protected: true } as JigsawUserSpec) : found);
  const get = users.get.bind(users);
  const list = users.list.bind(users);
  users.get = async (id) => verified(await get(id), id);
  users.list = async () => (await list()).map((u) => verified(u, u.id)!);
  const jigsaws = { ...memoryJigsaws(), list: async () => pictures, get: async (id: string) => pictures.find((p) => p.id === id) ?? null, byIds: async (ids: readonly string[]) => pictures.filter((p) => ids.includes(p.id!)) };
  const packages = [
    packageDoc("summer", "Sunset summer", "ann", "shared"),
    packageDoc("mine", "Sunset private package", "ann", "owner"),
    packageDoc("theirs", "Sunset of bob", "bob", undefined),
    packageDoc("off", "Sunset hidden package", "bob", "hidden"),
    packageDoc("guest", "Sunset of a guest", "cat", "shared"),
  ];
  const packagePictures: PackagePictures = { list: async (packageId) => pictures.filter((p) => p.packageId === packageId || (packageId === "guest" && p.id === "try") || (packageId === "mine" && p.id === "secret") || (packageId === "off" && p.id === "elsewhere")) };
  const app = createJigsawApp({
    users,
    levels: { of: async (who) => (who === "ann" ? "publisher" : "user"), forget() {} },
    jigsaw: jigsaws as never,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    plays: memoryPlays(),
    shareSecret: TEST_KEY_SECRET,
    follows: memoryFollows(),
    accountPictures: memoryImages(),
    jigsawSearch: { load: async () => pictures as never, ofOwner: async (u) => pictures.filter((p) => p.ownerUid === u) as never, forget() {} },
    feedInfo: feed([]),
    feedOffers: feed([]),
    feedPackages: feed(packages),
    packagePictures,
    bought: { list: async () => [], add: async () => {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const find = async (text: string, as?: string, extra = "") => {
    const call = request(app).get(`/jigsaw/api/jigsaw-search/global?text=${encodeURIComponent(text)}${extra}`);
    if (as) call.set("X-Jigsaw-User", as);
    const res = await call.expect(200);
    return res.body as GlobalAnswer;
  };
  const ids = (answer: GlobalAnswer) => ({
    pictures: answer.pictures.items.map((p) => p.id).sort(),
    packages: answer.packages.items.map((p) => p.id).sort(),
    accounts: answer.accounts.items.map((a) => a.id).sort(),
  });
  return { app, find, ids };
}

describe("the search of everything finds what a person may see", () => {
  it("pictures: public and owner public ones that stand alone; never a private or hidden one, none of a package, none of an account without a page", async () => {
    const { find, ids } = setup();
    for (const who of [undefined, "bob", "ann"]) expect(ids(await find("sunset", who)).pictures, `${who}`).toEqual(["front", "open", "other"]);
  });

  it("packages: public and owner public ones with pictures; never a private or hidden package, one with no pictures, or an owner public one of an account without a page", async () => {
    const { find, ids } = setup();
    for (const who of [undefined, "bob", "ann"]) expect(ids(await find("sunset", who)).packages, `${who}`).toEqual(["summer", "theirs"]);
    expect(ids(await find("sunset package")).packages).toEqual([]); // the words of the package are its own: the words of its pictures do not find it
  });

  it("finds a word in any language a thing has it in, and a part of a word", async () => {
    const { find, ids } = setup();
    expect(ids(await find("lake")).pictures).toEqual(["translated"]);
    expect(ids(await find("SUNS")).pictures).toEqual(["front", "open", "other"]);
    expect(ids(await find("(de)")).packages).toEqual(["summer", "theirs"]);
    expect(ids(await find("sunset fjord")).pictures).toEqual(["front"]); // every word
  });

  it("accounts: by name or alias, only those with a name and a public page (a verified login); only what anybody reads of an account is sent", async () => {
    const { find, ids } = setup();
    expect(ids(await find("an")).accounts).toEqual(["ann"]);
    expect(ids(await find("BOB")).accounts).toEqual(["bob"]);
    expect(ids(await find("cat")).accounts).toEqual([]); // a guest account has no page to lead to
    const hit = (await find("ann")).accounts.items[0] as AccountHit & Record<string, unknown>;
    expect(Object.keys(hit).sort()).toEqual(["id", "name", "username"]);
    expect(hit).toMatchObject({ id: "ann", username: "ann", name: "Ann" });
  });

  it("is the same answer as the pages it lists from: a private picture is not found by its owner either", async () => {
    const { find, ids } = setup();
    expect(ids(await find("secret", "ann")).pictures).toEqual([]);
    expect(ids(await find("hidden", "ann")).pictures).toEqual([]);
    expect(ids(await find("private package", "ann")).packages).toEqual([]);
    expect(ids(await find("hidden package", "bob")).packages).toEqual([]);
  });

  it("sends only the words of the language that is asked for, and counts what was found", async () => {
    const { find } = setup();
    const answer = await find("lake", undefined, "&language=en");
    expect(answer.pictures.total).toBe(1);
    expect(Object.keys(answer.pictures.items[0].translations ?? {})).toEqual(["en"]);
    const packages = (await find("sunset", undefined, "&language=de")).packages.items;
    expect(packages.every((p) => p.texts.every((t) => ["en", "de"].includes(t.language)))).toBe(true);
    expect((await find("sunset")).pictures.total).toBe(3);
  });

  it("answers 400 to words that are too short or too long or not text, and nothing is read for them", async () => {
    const { app } = setup();
    for (const text of ["", "a", " b ", "x".repeat(61)]) await request(app).get(`/jigsaw/api/jigsaw-search/global?text=${text}`).expect(400);
    await request(app).get("/jigsaw/api/jigsaw-search/global").expect(400);
    await request(app).get("/jigsaw/api/jigsaw-search/global?text=ab&text=cd").expect(400);
    await request(app).get("/jigsaw/api/jigsaw-search/global?text=ab&language[]=x").expect(400);
  });
});

describe("the rules of the words and the answer", () => {
  it("asks only for words of two letters up to sixty, trimmed", () => {
    expect(GlobalSearch.parse({ text: "  sun   set " })).toEqual({ text: "sun set" });
    expect(GlobalSearch.parse({ text: "ab", language: "nb" })).toEqual({ text: "ab", language: "nb" });
    expect(GlobalSearch.parse({ text: "a" })).toHaveProperty("error");
    expect(GlobalSearch.askable("a")).toBe(false);
    expect(GlobalSearch.askable(" ab ")).toBe(true);
    expect(GlobalSearch.askable("x".repeat(61))).toBe(false);
  });

  it("orders a name that begins with the words first, then one with a word that does, then the rest, and keeps the given order within each", () => {
    const names = ["The sunset", "Sunset B", "Sunset A", "Red sunset", "My sunset"];
    const group = GlobalSearch.group(names, "pictures", (n) => n, "sunset");
    expect(group.items).toEqual(["Sunset B", "Sunset A", "The sunset", "Red sunset", "My sunset"]);
    expect(group.total).toBe(5);
  });

  it("sends the best of many, and says how many there were", () => {
    const many = Array.from({ length: GLOBAL_SENT.packages + 5 }, (_, i) => `Item ${i}`);
    const group = GlobalSearch.group(many, "packages", (n) => n, "item");
    expect(group.items).toHaveLength(GLOBAL_SENT.packages);
    expect(group.total).toBe(many.length);
  });

  it("finds an account only while it can be led to: a name, an alias that is not a page of the app, a verified login, not a guest without a name", () => {
    const user = (extra: Partial<JigsawUserSpec> & { protected?: boolean }) => ({ id: "x", username: "x", name: "X", language: "en", createdAt: 1, ...extra }) as never;
    expect(GlobalSearch.findable(user({ protected: true }))).toBe(true);
    expect(GlobalSearch.findable(user({ firebaseUids: ["u"] }))).toBe(true);
    expect(GlobalSearch.findable(user({}))).toBe(false);
    expect(GlobalSearch.findable(user({ protected: true, name: "" }))).toBe(false);
    expect(GlobalSearch.findable(user({ protected: true, username: "" }))).toBe(false);
    expect(GlobalSearch.findable(user({ protected: true, anonymous: true }))).toBe(false);
  });

  it("finds categories by their names in the reader's language or in English, a sub-category also by its category, and leads to the pictures in it", () => {
    const names: Record<string, string> = { nature: "Natur", "nature/forest": "Skog", "nature/mountains": "Fjell", travel: "Reise" };
    const nameOf = (key: string) => names[key] ?? key;
    expect(GlobalSearch.categories("nat", nameOf).map((c) => c.key)).toEqual(["nature", "nature/mountains", "nature/coast", "nature/water", "nature/forest", "nature/sky"]); // the whole category first, then its parts in the order the app shows them;
    expect(GlobalSearch.categories("skog", nameOf)).toEqual([{ key: "nature/forest", name: "Skog", icon: "bi-tree", parent: "Natur" }]);
    expect(GlobalSearch.categories("FOREST", nameOf).map((c) => c.key)).toEqual(["nature/forest"]); // the English name
    expect(GlobalSearch.categories("natur skog", nameOf).map((c) => c.key)).toEqual(["nature/forest"]);
    expect(GlobalSearch.categories("zzzz", nameOf)).toEqual([]);
    expect(GlobalSearch.categories("  ", nameOf)).toEqual([]);
    expect(GlobalSearch.categories("e", nameOf, 3)).toHaveLength(3);
    expect(GlobalSearch.categoryLink("nature/forest")).toEqual({ path: "/play/list", query: { categories: "nature/forest" } });
  });

  it("keeps the new page name out of the aliases", () => {
    expect(JigsawUsers.clashes("search")).toBe(true);
  });

  it("makes an account that is pressed anywhere a name is shown the one the main menu leads back to, as a visit that begins on its page does", () => {
    const link = readFileSync(join(__dirname, "../../frontend/src/app/jigsaw/account-link/account-link.ts"), "utf8");
    expect(link).toContain("opened(found)");
    expect(link).toContain("this.link.cameBy(alias)");
  });
});
