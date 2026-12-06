import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import type { Translator } from "../src/jigsaw/translator";
import { documentStore, type CollectionLike } from "../src/common/document-store";
import { FeedItemData, FeedItemInput, Grades, HomeFeed, JigsawFieldChange, JigsawSearch, JigsawSettings, JigsawSpec, JigsawSummary, PackageFieldChange, PackageItem, RECOMMENDED_PICTURES_MAX, TokenUsageSpec, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// The classes A, B and C (`Grades`): only an admin sets them, on what is public; the home page shows A first. And the save of only some fields (`PATCH`, `field-change.ts`) they are set with.

const summary = (id: string, over: Partial<JigsawSummary> = {}): JigsawSummary => ({ id, name: id, width: 200, height: 150, gridSize: 0, createdAt: 1, ...over });
const picture = (over: Partial<JigsawSpec> = {}): JigsawSpec => ({ id: "p", name: "Skog", description: "Trær", language: "nb", kind: "picture", ownerUid: "ann", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], translations: { en: { name: "Forest" } }, createdAt: 1, ...over });
const pack = (id: string, over: Partial<FeedItemData> = {}): FeedItemData => ({ id, kind: "package", masterLanguage: "en", texts: [{ language: "en", title: id, by: "author" }], ownerUid: "pub", ...over });
const admin = { me: "boss", admin: true };
const owner = { me: "ann", admin: false };
const other = { me: "bob", admin: false };

describe("the class of a picture or a package", () => {
  it("is C when nothing is kept, and what is private or hidden is C whatever is kept", () => {
    expect([Grades.of({}), Grades.of({ grade: "A" }), Grades.of({ grade: "B", visibility: "everyone" })]).toEqual(["C", "A", "B"]);
    expect([Grades.of({ grade: "A", visibility: "owner" }), Grades.of({ grade: "B", visibility: "hidden" })]).toEqual(["C", "C"]);
    expect([{ grade: "A" }, { grade: "B" }, {}].map((i) => Grades.rank(i))).toEqual([0, 1, 2]);
    expect([Grades.error("D"), Grades.error(undefined), Grades.error("C")].map((e) => !!e)).toEqual([true, false, false]);
  });

  it("is stored as A or B only", () => {
    const stored = (grade: unknown) => new JigsawSettings({ ...picture(), grade }).stored().grade;
    expect([stored("A"), stored("B"), stored("C"), stored(undefined)]).toEqual(["A", "B", undefined, undefined]);
    expect(new JigsawSettings({ ...picture(), grade: "D" }).error()).not.toBe("");
  });

  it("orders pictures by class and then by date, and private ones by date among those of class C", () => {
    const all = [
      summary("old-a", { grade: "A", createdAt: 1 }),
      summary("new-c", { createdAt: 9 }),
      summary("b", { grade: "B", createdAt: 5 }),
      summary("private-kept-a", { grade: "A", visibility: "owner", createdAt: 8 }),
      summary("old-c", { createdAt: 2 }),
      summary("new-a", { grade: "A", createdAt: 3 }),
    ];
    const query = { sort: "new" as const, limit: 10, page: 1 };
    expect(JigsawSearch.page(all, query, (j) => Grades.rank(j)).items.map((j) => j.id)).toEqual(["new-a", "old-a", "b", "new-c", "private-kept-a", "old-c"]);
    // the list of the user's own pictures has no classes: by date as before
    expect(JigsawSearch.mine(all, query).items.map((j) => j.id)).toEqual(["new-c", "private-kept-a", "b", "new-a", "old-c", "old-a"]);
  });

  it("orders the packages by class, then the newest first, and not by priority", () => {
    const tiles = [
      new PackageItem(pack("c-old", { createdAt: 1, priority: 9 })),
      new PackageItem(pack("a", { grade: "A", createdAt: 2 })),
      new PackageItem(pack("b", { grade: "B", createdAt: 5 })),
      new PackageItem(pack("c-new", { createdAt: 3 })),
      new PackageItem(pack("private-a", { grade: "A", visibility: "owner", createdAt: 4 })),
    ];
    expect(HomeFeed.packages(tiles, []).map((p) => p.tile.id)).toEqual(["a", "b", "private-a", "c-new", "c-old"]);
  });
});

describe("saving only some fields", () => {
  it("takes only the fields that can be saved alone, and at least one", () => {
    expect(JigsawFieldChange.read({ width: 5 })).toHaveProperty("error");
    expect(JigsawFieldChange.read({})).toHaveProperty("error");
    expect(JigsawFieldChange.read({ grade: "D" })).toHaveProperty("error");
    expect(PackageFieldChange.read({ price: 0 })).toHaveProperty("error");
    expect(PackageFieldChange.read({ categories: ["no-such"] })).toHaveProperty("error");
  });

  it("lets an admin set the class, the name and the categories of anybody's public picture, and nobody else", () => {
    const open = picture();
    expect(JigsawFieldChange.refusal(open, { grade: "A", name: "Ny", categories: [] }, admin)).toBe("");
    expect(JigsawFieldChange.refusal(open, { grade: "A" }, owner)).toMatch(/Only an admin/);
    expect(JigsawFieldChange.refusal(open, { name: "Ny", visibility: "hidden", description: "x" }, owner)).toBe("");
    expect(JigsawFieldChange.refusal(open, { name: "Ny" }, other)).toMatch(/owner/);
    expect(JigsawFieldChange.refusal(open, { visibility: "hidden" }, admin)).not.toBe("");
    expect(JigsawFieldChange.refusal(open, { description: "x" }, admin)).not.toBe("");
    for (const visibility of ["owner", "hidden"] as const) {
      expect(JigsawFieldChange.refusal(picture({ visibility }), { grade: "A" }, admin)).toMatch(/class C/);
      expect(JigsawFieldChange.refusal(picture({ visibility }), { name: "Ny" }, admin)).toMatch(/public/);
    }
  });

  it("writes only what changes, takes away what is not kept, and the translations only when the words change", () => {
    expect(JigsawFieldChange.write(picture({ grade: "A" }), { grade: "C" })).toEqual({ set: {}, remove: ["grade"] });
    expect(JigsawFieldChange.write(picture(), { grade: "B" })).toEqual({ set: { grade: "B" }, remove: [] });
    expect(JigsawFieldChange.write(picture(), { categories: ["nature"] })).toEqual({ set: { categories: ["nature"] }, remove: [] });
    expect(JigsawFieldChange.write(picture(), { name: " Vinter " })).toEqual({ set: { name: "Vinter" }, remove: ["translations"] });
    expect(JigsawFieldChange.write(picture({ visibility: "owner" }), { visibility: "everyone" })).toEqual({ set: {}, remove: ["visibility"] });
    expect(JigsawFieldChange.write(picture(), { name: "" })).toHaveProperty("error");
  });

  it("changes the title of a package in its own language", () => {
    const before = pack("k", { texts: [{ language: "en", title: "Summer", text: "Words", by: "author" }, { language: "nb", title: "Sommer", by: "ai" }] });
    const after = PackageFieldChange.apply(before, { title: "Winter" }, 5);
    expect(after.texts[0]).toMatchObject({ language: "en", title: "Winter", text: "Words" });
    expect(PackageFieldChange.renames(before, after)).toBe(true);
    expect(Object.keys(PackageFieldChange.write(before, after, { title: "Winter" }).set).sort()).toEqual(["texts", "updatedAt"]);
    const graded = PackageFieldChange.apply(before, { grade: "A" }, 5);
    expect(PackageFieldChange.write(before, graded, { grade: "A" })).toEqual({ set: { grade: "A", updatedAt: 5 }, remove: [] });
  });

  it("is written to the database as only those fields", async () => {
    const updates: Record<string, unknown>[] = [];
    const store = documentStore<object, object>(
      () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({}) }), update: async (fields: Record<string, unknown>) => void updates.push(fields) }) }) as unknown as CollectionLike,
      10,
      (id, doc) => ({ id, ...doc }),
    );
    expect(await store.patch!("p", { set: { grade: "A" }, remove: ["translations"] })).toBe(true);
    expect(Object.keys(updates[0])).toEqual(["grade", "translations"]);
    expect(updates[0]["grade"]).toBe("A");
  });
});

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  return {
    list: async () => [...all.values()].reverse(),
    get: async (id) => all.get(id) ?? null,
    async add(input: FeedItemInput) {
      const item = { ...input, id: `pack-${++n}`, createdAt: n } as FeedItemData;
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
    remove: async (id) => all.delete(id),
  };
}

const translator: Translator = { translate: async (words, _from, to) => ({ made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}` }])), usage: { provider: "openai", model: "m", inputTokens: 1, outputTokens: 1, totalTokens: 2 } as never }) };

/** the app with an admin (`boss`), a publisher (`pub`) and accounts that are neither */
function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher" };
  const jigsaws = memoryJigsaws();
  const paid: string[] = [];
  const packagePictures: PackagePictures = { list: async (packageId) => ((await jigsaws.list()) as JigsawSpec[]).filter((j) => j.packageId === packageId) };
  const app = createJigsawApp({
    users: memoryUsers("boss", "pub", "ann", "bob"),
    levels: { of: async (who) => levels[who ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    jigsawOriginals: memoryImages(),
    accountPictures: memoryImages(),
    plays: memoryPlays(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    jigsawSearch: { load: async () => (await jigsaws.list()) as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    packagePictures,
    bought: { list: async () => [], add: async () => {}, remove: async () => {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    translator,
    tokenUsage: { add: async (who: string, u: Omit<TokenUsageSpec, "id">) => void paid.push(who) as never, list: async () => [] } as never,
    random: () => 0,
  });
  const call = (method: "get" | "post" | "put" | "patch", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const make = async (name: string, over: Record<string, unknown> = {}) => {
    const res = await call("post", "/jigsaw", "boss").send({ name, kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: "ann", ...over });
    expect(res.status, res.body.error).toBe(201);
    return res.body as JigsawSpec;
  };
  const makePack = async (title: string) => {
    const res = await call("post", "/jigsaw-packages", "pub").send({ masterLanguage: "en", title, visibility: "everyone" });
    expect(res.status, res.body.error).toBe(201);
    return res.body.item.id as string;
  };
  const stored = async (id: string) => (await jigsaws.list()).find((j) => j.id === id)!;
  const home = async (as?: string) => (await call("get", "/jigsaw-search/home", as)).body.entries as { picture?: JigsawSummary; tile?: FeedItemData }[];
  return { call, make, makePack, stored, home, paid };
}

describe("classifying through the API", () => {
  it("is the admin's, saves only the class, and the home page shows A first", async () => {
    const a = setup();
    const first = await a.make("First", { description: "kept" });
    const second = await a.make("Second");
    const third = await a.make("Third");
    const before = await a.stored(first.id);

    const set = await a.call("patch", `/jigsaw/${first.id}`, "boss").send({ grade: "A" });
    expect(set.status, set.body.error).toBe(200);
    expect(set.body.grade).toBe("A");
    expect(await a.stored(first.id)).toEqual({ ...before, grade: "A" });
    await a.call("patch", `/jigsaw/${second.id}`, "boss").send({ grade: "B" });
    expect((await a.home("bob")).map((e) => e.picture!.name)).toEqual(["First", "Second", "Third"]);

    expect((await a.call("patch", `/jigsaw/${third.id}`, "ann").send({ grade: "A" })).status).toBe(403);
    expect((await a.call("patch", `/jigsaw/${third.id}`, "bob").send({ name: "Mine now" })).status).toBe(403);
    expect((await a.call("patch", `/jigsaw/${third.id}`).send({ grade: "A" })).status).toBe(403);
    expect((await a.call("patch", `/jigsaw/${third.id}`, "boss").send({ width: 5 })).status).toBe(400);
    expect((await a.call("patch", "/jigsaw/no-such-jigsaw", "boss").send({ grade: "A" })).status).toBe(404);
    expect((await a.stored(third.id)).grade).toBeUndefined();
  });

  it("sends the class to an admin only", async () => {
    const a = setup();
    const one = await a.make("One");
    await a.call("patch", `/jigsaw/${one.id}`, "boss").send({ grade: "A" });
    for (const who of ["ann", "bob", undefined]) {
      expect((await a.call("get", `/jigsaw/${one.id}`, who)).body).not.toHaveProperty("grade");
      expect((await a.home(who))[0].picture).not.toHaveProperty("grade");
    }
    expect((await a.call("get", "/jigsaw-search/mine", "ann")).body.items[0]).not.toHaveProperty("grade");
    expect((await a.call("get", `/jigsaw/${one.id}`, "boss")).body.grade).toBe("A");
    expect((await a.home("boss"))[0].picture!.grade).toBe("A");
  });

  it("keeps the class through a save of the whole jigsaw, and takes none from one", async () => {
    const a = setup();
    const one = await a.make("One", { grade: "A" });
    expect((await a.stored(one.id)).grade).toBeUndefined();
    await a.call("patch", `/jigsaw/${one.id}`, "boss").send({ grade: "B" });
    const { id: _id, createdAt: _at, ...input } = await a.stored(one.id);
    for (const grade of [undefined, "A"]) {
      const res = await a.call("put", `/jigsaw/${one.id}`, "ann").send({ ...input, grade, name: `One ${grade}` });
      expect(res.status, res.body.error).toBe(200);
      expect((await a.stored(one.id)).grade).toBe("B");
    }
  });

  it("holds the rules of a save of the whole for who sees it and for Recommended", async () => {
    const a = setup();
    const secret = await a.make("Secret", { visibility: "owner" });
    expect((await a.call("patch", `/jigsaw/${secret.id}`, "ann").send({ visibility: "everyone" })).status).toBe(403); // only a publisher makes it public
    expect((await a.call("patch", `/jigsaw/${secret.id}`, "ann").send({ visibility: "hidden" })).status).toBe(200);
    expect((await a.call("patch", `/jigsaw/${secret.id}`, "bob").send({ name: "x" })).status).toBe(404);
    for (let i = 0; i < RECOMMENDED_PICTURES_MAX; i++) {
      const one = await a.make(`R${i}`);
      expect((await a.call("patch", `/jigsaw/${one.id}`, "boss").send({ categories: ["recommended"] })).status).toBe(200);
    }
    const more = await a.make("One more");
    expect((await a.call("patch", `/jigsaw/${more.id}`, "ann").send({ categories: ["recommended"] })).status).toBe(403);
  });

  it("does the same for a package: the class is the admin's, a new title is translated, and the publisher's save keeps the class", async () => {
    const a = setup();
    const first = await a.makePack("First");
    const second = await a.makePack("Second");
    await a.make("In first", { ownerUid: "pub", packageId: first });
    await a.make("In second", { ownerUid: "pub", packageId: second });

    expect((await a.call("patch", `/jigsaw-packages/${second}`, "pub").send({ grade: "A" })).status).toBe(403);
    expect((await a.call("patch", `/jigsaw-packages/${second}`, "bob").send({ grade: "A" })).status).toBe(403);
    const set = await a.call("patch", `/jigsaw-packages/${second}`, "boss").send({ grade: "A" });
    expect(set.status, set.body.error).toBe(200);
    expect(set.body.item.grade).toBe("A");
    expect(set.body.translation).toBe("none");
    // the packages alone: A first
    expect((await a.call("get", "/jigsaw-search/home?kinds=package", "bob")).body.entries.filter((e: { tile?: unknown }) => e.tile).map((e: { tile: FeedItemData }) => e.tile.id)).toEqual([second, first]);
    expect((await a.call("get", `/jigsaw-feed/package/${second}`, "bob")).body.item).not.toHaveProperty("grade");
    expect((await a.call("get", `/jigsaw-feed/package/${second}`, "boss")).body.item.grade).toBe("A");
    expect((await a.call("get", `/jigsaw-packages/${second}`, "pub")).body.item).not.toHaveProperty("grade");

    const paidBefore = a.paid.length;
    const renamed = await a.call("patch", `/jigsaw-packages/${second}`, "boss").send({ title: "Winter", categories: ["nature"] });
    expect(renamed.body.translation).toBe("done");
    expect(renamed.body.item.texts.find((t: { language: string }) => t.language === "nb").title).toBe("Winter nb");
    expect(renamed.body.item).toMatchObject({ categories: ["nature"], grade: "A" });
    expect(a.paid.slice(paidBefore)).toEqual(["boss"]);

    const put = await a.call("put", `/jigsaw-packages/${second}`, "pub").send({ masterLanguage: "en", title: "Winter", visibility: "everyone" });
    expect(put.status, put.body.error).toBe(200);
    expect((await a.call("get", `/jigsaw-packages/${second}`, "boss")).body.item.grade).toBe("A");
  });
});
