import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import { namedJigsaw } from "../src/jigsaw/plays";
import type { Translator } from "../src/jigsaw/translator";
import { FeedItemData, FeedItemInput, HomeFeed, JigsawSpec, JigsawVisibilities, REASONS, UserLevel } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// **Public** is the front page, and only an admin gives it. **Owner public** (`shared`) is chosen by who owns a picture or a package: others find and play it, and it is not on the front page.
// The editors choose on the Review page (`/jigsaw-review`) and beside the class.

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  return {
    async list() {
      return [...all.values()];
    },
    async get(id) {
      return all.get(id) ?? null;
    },
    async add(input: FeedItemInput) {
      const item = { ...input, id: `t${++n}`, createdAt: n } as FeedItemData;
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
    async patch(id, { set, remove }) {
      const before = all.get(id);
      if (!before) return false;
      const item = { ...before, ...set } as unknown as Record<string, unknown>;
      for (const field of remove) delete item[field];
      all.set(id, item as unknown as FeedItemData);
      return true;
    },
    async remove(id) {
      return all.delete(id);
    },
  };
}

const translator: Translator = { translate: async () => ({ made: {} }) };

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", ann: "user" };
  const users = memoryUsers("boss", "pub", "ann", "open");
  const get = users.get.bind(users);
  users.get = async (id) => {
    const found = await get(id);
    // all but `open` have a sign-in (the flag the page is told, so the gate of this test asks nobody for a token)
    return found && id !== "open" ? ({ ...found, protected: true } as typeof found) : found;
  };
  const jigsaws = memoryJigsaws();
  const packagePictures: PackagePictures = { list: async (packageId) => ((await jigsaws.list()) as JigsawSpec[]).filter((j) => j.packageId === packageId) };
  const app = createJigsawApp({ follows: memoryFollows(),
    users,
    levels: { of: async (who) => levels[who ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    jigsawOriginals: memoryImages(),
    plays: memoryPlays(),
    jigsawExists: async () => true,
    shareSecret: TEST_KEY_SECRET,
    accountPictures: memoryImages(),
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    packagePictures,
    bought: { list: async () => [], add: async () => {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    translator,
    tokenUsage: { add: async (_who, u) => ({ ...u, id: "u" }), list: async () => [] },
  });
  const call = (method: "get" | "post" | "put" | "patch", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const add = (as: string, visibility: string | undefined, extra: Record<string, unknown> = {}) => call("post", "/jigsaw", as).send({ name: "P", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: as, visibility, ...extra });
  const made = async (as: string, visibility: string | undefined, extra: Record<string, unknown> = {}) => (await add(as, visibility, extra).expect(201)).body as JigsawSpec;
  const pack = (as: string, visibility: string) => call("post", "/jigsaw-packages", as).send({ masterLanguage: "en", title: "Summer", visibility });
  const front = async (as?: string) => {
    const answer = (await call("get", "/jigsaw-search/home?limit=100", as).expect(200)).body as { entries: { picture?: JigsawSpec; tile?: FeedItemData }[] };
    return { pictures: answer.entries.flatMap((e) => (e.picture ? [e.picture.id] : [])).sort(), packages: [...new Set(answer.entries.flatMap((e) => (e.tile?.kind === "package" ? [e.tile.id] : [])))].sort() };
  };
  return { call, add, made, pack, front };
}

describe("public and owner public (the model)", () => {
  it("has public, which none says too, on the front page, and nothing else", () => {
    expect([undefined, "everyone"].map((v) => JigsawVisibilities.onFrontPage(v))).toEqual([true, true]);
    expect(["shared", "owner", "hidden"].map((v) => JigsawVisibilities.onFrontPage(v))).toEqual([false, false, false]);
    expect(JigsawVisibilities.restricted("shared")).toBe(false); // whoever has it may look at it and play it
  });

  it("lists by themselves only the public pictures; those of a package for who has added it; everything under Favorites and Solved", () => {
    const none = new Set<string>();
    expect(HomeFeed.lists({ visibility: "shared" }, {}, none, none)).toBe(false);
    expect(HomeFeed.lists({}, {}, none, none)).toBe(true);
    expect(HomeFeed.lists({ visibility: "shared", packageId: "k" }, {}, new Set(["k"]), none)).toBe(true);
    expect(HomeFeed.lists({ visibility: "shared", packageId: "k" }, {}, none, none)).toBe(false);
    expect(HomeFeed.lists({ visibility: "shared" }, { favorites: true }, none, none)).toBe(true);
  });

  it("calls the games of an owner public picture that", () => {
    const jigsaw = { id: "a", name: "A" } as JigsawSpec;
    expect(namedJigsaw({ ...jigsaw, visibility: "shared" }, false)).toMatchObject({ ownerPublic: true });
    expect(namedJigsaw(jigsaw, false)).not.toHaveProperty("ownerPublic");
  });
});

describe("a picture", () => {
  it("is made owner public by its owner and public by an admin, who also takes it off the front page again", async () => {
    const { call, add, made, front } = setup();
    for (const who of ["ann", "pub"]) expect((await add(who, "everyone")).body.error).toBe(REASONS.publicByAdmin);
    expect((await add("open", "shared")).body.error).toBe(REASONS.sharedNeedsSignIn);
    const hers = await made("ann", "shared");
    expect((await front("ann")).pictures).toEqual([]); // not on the front page, not even for its owner
    await call("get", `/jigsaw/${hers.id}`, "pub").expect(200); // and found by who has its address
    expect((await call("patch", `/jigsaw/${hers.id}`, "ann").send({ visibility: "everyone" })).status).toBe(403);

    await call("patch", `/jigsaw/${hers.id}`, "boss").send({ visibility: "everyone" }).expect(200);
    expect((await front()).pictures).toEqual([hers.id]);
    expect((await call("patch", `/jigsaw/${hers.id}`, "ann").send({ name: "Still mine" })).status).toBe(200);
    // and only an admin takes it off again, also not its owner
    for (const visibility of ["shared", "owner", "hidden"]) {
      const refused = await call("patch", `/jigsaw/${hers.id}`, "ann").send({ visibility });
      expect([refused.status, refused.body.error], visibility).toEqual([403, REASONS.frontByAdmin]);
    }
    expect((await front()).pictures).toEqual([hers.id]);
    await call("patch", `/jigsaw/${hers.id}`, "boss").send({ visibility: "shared" }).expect(200);
    expect((await front()).pictures).toEqual([]);
  });

  it("of another is not made private or hidden by an admin's choice of one field, and a private one is not an admin's to show", async () => {
    const { call, made } = setup();
    const open = await made("ann", "shared");
    const secret = await made("ann", "owner");
    for (const visibility of ["owner", "hidden"]) expect((await call("patch", `/jigsaw/${open.id}`, "boss").send({ visibility })).status).toBe(403);
    expect((await call("patch", `/jigsaw/${secret.id}`, "boss").send({ visibility: "everyone" })).status).toBe(403);
  });
});

describe("a picture on the front page", () => {
  it("is not moved into a package by its owner, since that would take it off; one that is not there is", async () => {
    const { call, made, pack } = setup();
    const id = (await pack("pub", "shared").expect(201)).body.item.id as string;
    const shown = await made("boss", "everyone");
    await call("patch", `/jigsaw/${shown.id}`, "boss").send({ visibility: "shared" }).expect(200);
    const hers = await made("pub", "shared");
    await call("put", `/jigsaw/${hers.id}/package`, "pub").send({ packageId: id }).expect(204);
    const up = await made("pub", "shared");
    await call("patch", `/jigsaw/${up.id}`, "boss").send({ visibility: "everyone" }).expect(200);
    const refused = await call("put", `/jigsaw/${up.id}/package`, "pub").send({ packageId: id });
    expect([refused.status, refused.body.error]).toEqual([403, REASONS.frontByAdmin]);
  });
});

describe("a package", () => {
  it("is owner public by its publisher, on the list of packages; an admin puts it on the front page", async () => {
    const { call, made, pack, front } = setup();
    expect((await pack("pub", "everyone")).status).toBe(403);
    const id = (await pack("pub", "shared").expect(201)).body.item.id as string;
    await made("pub", "shared", { packageId: id });
    expect((await front()).packages).toEqual([]);
    const listed = async () => ((await call("get", "/jigsaw-feed", "ann").expect(200)).body.items as FeedItemData[]).map((i) => i.id);
    expect(await listed()).toContain(id);
    expect((await call("patch", `/jigsaw-packages/${id}`, "pub").send({ visibility: "everyone" })).status).toBe(403);

    await call("patch", `/jigsaw-packages/${id}`, "boss").send({ visibility: "everyone" }).expect(200);
    expect((await front()).packages).toEqual([id]);
    expect((await call("patch", `/jigsaw-packages/${id}`, "pub").send({ visibility: "owner" })).body.error).toBe(REASONS.frontByAdmin);
    await call("patch", `/jigsaw-packages/${id}`, "boss").send({ visibility: "shared" }).expect(200);
    expect((await front()).packages).toEqual([]);
  });
});

describe("the editors' review", () => {
  it("is an admin's: what is public and owner public, without the pictures of packages, and how many wait", async () => {
    const { call, made, pack } = setup();
    const waits = await made("ann", "shared");
    const shown = await made("boss", "everyone");
    await made("ann", "owner");
    const id = (await pack("pub", "shared").expect(201)).body.item.id as string;
    await made("pub", "shared", { packageId: id });

    expect((await call("get", "/jigsaw-review/pictures", "pub")).status).toBe(403);
    const all = (await call("get", "/jigsaw-review/pictures", "boss").expect(200)).body;
    expect(all.items.map((p: JigsawSpec) => p.id).sort()).toEqual([waits.id, shown.id].sort());
    expect(all.waiting).toBe(1);
    const waiting = (await call("get", "/jigsaw-review/pictures?waiting=1", "boss").expect(200)).body;
    expect(waiting.items.map((p: JigsawSpec) => p.id)).toEqual([waits.id]);
    const packages = (await call("get", "/jigsaw-review/packages", "boss").expect(200)).body;
    expect([packages.items.map((p: FeedItemData) => p.id), packages.waiting]).toEqual([[id], 1]);

    // one account alone, with how much each has in what is shown
    const counts = (answer: { owners: { id: string; count: number }[] }) => Object.fromEntries(answer.owners.map((o) => [o.id, o.count]));
    expect(counts(all)).toEqual({ ann: 1, boss: 1 });
    expect(counts(waiting)).toEqual({ ann: 1, boss: 0 });
    const theirs = (await call("get", "/jigsaw-review/pictures?owner=boss", "boss").expect(200)).body;
    expect([theirs.items.map((p: JigsawSpec) => p.id), theirs.waiting, counts(theirs)]).toEqual([[shown.id], 0, { ann: 1, boss: 1 }]);
    expect((await call("get", "/jigsaw-review/packages?owner=ann", "boss").expect(200)).body.items).toEqual([]);
  });
});
