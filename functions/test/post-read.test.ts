import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PostBodyStore } from "../src/jigsaw/post-bodies";
import { AiUnavailable } from "../src/common/openai-chat";
import { FeedItemData, FeedItemInput, FeedItems, PostBody, UserLevel } from "../src/models";
import { memoryUsers, TEST_KEY_SECRET } from "./memory-plays";

// Step 5 of the posts (`docs/info-posts-plan.md`): the page of a post reads it by `GET /jigsaw-feed/post/:id`. Who may open it is one rule, `FeedItems.postAccess` (public and in its time: everybody; private, not yet
// published or expired: its owner and an admin; hidden: nobody; no body: not a post), and the translation of its body follows the same rule.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

function memoryFeed(prefix = "t"): FeedStore {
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
      const id = `${prefix}${++n}`;
      const item = { ...input, id, createdAt: NOW } as FeedItemData;
      all.set(id, item);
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

function memoryBodies(): PostBodyStore & { all: Map<string, Map<string, PostBody>> } {
  const all = new Map<string, Map<string, PostBody>>();
  return {
    all,
    async list(id) {
      return [...(all.get(id)?.values() ?? [])];
    },
    async put(id, body) {
      all.set(id, (all.get(id) ?? new Map()).set(body.language, body));
    },
    async remove(id, language) {
      all.get(id)?.delete(language);
    },
    async removeAll(id) {
      all.delete(id);
    },
  };
}

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const postBodies = memoryBodies();
  const app = createJigsawApp({
    shareSecret: TEST_KEY_SECRET,
    users: memoryUsers("boss", "pub", "pub2", "plain"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed("o"),
    feedPackages: memoryFeed("p"),
    postBodies,
    bodyTranslator: { translate: async () => Promise.reject(new AiUnavailable("not asked here")) },
    packagePictures: { list: async () => [] },
    translator: { translate: async () => Promise.reject(new AiUnavailable("not asked here")) },
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const info = { masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone", markdown: "The whole **post**." };
  const make = async (extra: Record<string, unknown> = {}) => (await call("post", "/jigsaw-info", "pub").send({ ...info, ...extra })).body.item.id as string;
  const read = (id: string, as?: string, language?: string) => call("get", `/jigsaw-feed/post/${id}${language ? `?language=${language}` : ""}`, as);
  return { call, make, read, postBodies };
}

describe("reading a post", () => {
  it("gives a reader the tile as readers get it and the body, and nothing of how it is published", async () => {
    const { make, read } = setup();
    const id = await make({ from: NOW - DAY, to: NOW + DAY });
    for (const as of [undefined, "plain", "pub2"]) {
      const res = await read(id, as);
      expect(res.status).toBe(200);
      expect(res.body.body).toEqual({ language: "en", markdown: "The whole **post**.", by: "author" });
      expect(res.body.mine).toBe(false);
      expect(res.body).not.toHaveProperty("status");
      expect(res.body.item).toMatchObject({ id, kind: "info", hasBody: true });
      for (const secret of ["from", "to", "visibility", "createdAt", "updatedAt", "hasImages", "grade"]) expect(res.body.item, secret).not.toHaveProperty(secret);
    }
  });

  it("gives the body in the language asked, else the master's, and refuses a language that is none", async () => {
    const { make, read, postBodies } = setup();
    const id = await make();
    postBodies.all.get(id)!.set("nb", { language: "nb", markdown: "Hele **innlegget**.", by: "ai", sourceHash: "x" });
    expect((await read(id, undefined, "nb")).body.body).toMatchObject({ language: "nb", markdown: "Hele **innlegget**." });
    expect((await read(id, undefined, "de")).body.body).toMatchObject({ language: "en" }); // none yet: the page asks for it to be made
    expect((await read(id, undefined, "en")).body.body.language).toBe("en");
    expect((await read(id, undefined, "xx")).status).toBe(400);
  });

  it("is found for its owner and an admin, with Edit (mine) and what the banners say, and not for any other publisher", async () => {
    const { make, read } = setup();
    const priv = await make({ visibility: "owner" });
    for (const as of ["pub", "boss"]) {
      const res = await read(priv, as);
      expect(res.status, as).toBe(200);
      expect(res.body).toMatchObject({ mine: true, status: "active" });
      expect(res.body.item.visibility).toBe("owner");
    }
    for (const as of [undefined, "plain", "pub2"]) expect((await read(priv, as)).status, String(as)).toBe(404);
  });

  it("is not found before its day or after its last, except for its owner and an admin, who are told which", async () => {
    const { make, read } = setup();
    const upcoming = await make({ from: NOW + DAY });
    const expired = await make({ from: NOW - 3 * DAY, to: NOW - DAY });
    for (const [id, status] of [[upcoming, "upcoming"], [expired, "expired"]]) {
      for (const as of [undefined, "plain", "pub2"]) expect((await read(id, as)).status, `${status} ${as}`).toBe(404);
      for (const as of ["pub", "boss"]) expect((await read(id, as)).body, `${status} ${as}`).toMatchObject({ mine: true, status });
    }
  });

  it("is opened by nobody when it is hidden, also not its owner or an admin", async () => {
    const { make, read } = setup();
    const id = await make({ visibility: "hidden" });
    for (const as of [undefined, "plain", "pub2", "pub", "boss"]) expect((await read(id, as)).status, String(as)).toBe(404);
  });

  it("is no post when the tile has no body, is not there, or is not an information", async () => {
    const { call, make, read } = setup();
    const plain = await make({ markdown: undefined });
    const emptied = await make();
    await call("put", `/jigsaw-info/${emptied}`, "pub").send({ masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone", markdown: "" });
    const offer = (await call("post", "/jigsaw-offers", "pub").send({ masterLanguage: "en", title: "Autumn", text: "Ten.", label: "-20 %", link: "https://example.com", visibility: "everyone" })).body.item.id as string;
    for (const id of [plain, emptied, offer, "nothere"]) expect((await read(id, "boss")).status, id).toBe(404);
  });

  it("tells its owner and an admin that it is theirs to change", async () => {
    const { make, read } = setup();
    const id = await make();
    expect((await read(id, "pub")).body.mine).toBe(true);
    expect((await read(id, "boss")).body.mine).toBe(true);
  });
});

describe("the translation of a body follows the same rule", () => {
  it("is asked by the owner of a post that is not published yet, and by nobody else", async () => {
    const { call, make, postBodies } = setup();
    const id = await make({ from: NOW + DAY });
    postBodies.all.get(id)!.set("nb", { language: "nb", markdown: "Hele innlegget.", by: "author" }); // the author's own: there as it is, so no AI is asked
    const ask = (as?: string) => call("post", `/jigsaw-feed/${id}/body/translate`, as).send({ language: "nb" });
    expect((await ask("pub")).body.body).toMatchObject({ language: "nb", markdown: "Hele innlegget." });
    expect((await ask("boss")).status).toBe(200);
    for (const as of [undefined, "plain", "pub2"]) expect((await ask(as)).status, String(as)).toBe(404);
  });
});

describe("the press on the tile of a post", () => {
  const words = [{ language: "en", title: "A post", text: "The ingress.", by: "author" }];
  const tile = (extra: Record<string, unknown>) => FeedItems.of(FeedItems.stored({ id: "t9", kind: "info", masterLanguage: "en", texts: words, ...extra })!);

  it("leads to the page of the post, whatever route it also has; an information that is no post leads as before", () => {
    expect(tile({ hasBody: true }).action()).toEqual({ type: "route", to: "/play/post/t9" });
    expect(tile({ hasBody: true, route: "/play/packages" }).action()).toEqual({ type: "route", to: "/play/post/t9" });
    expect(tile({ route: "/play/packages" }).action()).toEqual({ type: "route", to: "/play/packages" });
    expect(tile({}).action()).toEqual({ type: "none" });
  });
});

describe("FeedItems.postAccess (the model)", () => {
  const base = { id: "t1", kind: "info", masterLanguage: "en", texts: [{ language: "en", title: "A post", text: "The ingress.", by: "author" }], hasBody: true, ownerUid: "pub", visibility: "everyone" };
  const tile = (extra: Record<string, unknown> = {}) => FeedItems.stored({ ...base, ...extra })!;
  const access = (extra: Record<string, unknown>, me?: string, admin = false) => FeedItems.postAccess(tile(extra), NOW, me, admin);

  it("says shown, own or none", () => {
    expect(access({})).toBe("shown");
    expect(access({ visibility: "owner" }, "pub")).toBe("shown"); // shown to its owner as in the feed
    expect(access({ visibility: "owner" }, "boss", true)).toBe("own");
    expect(access({ visibility: "owner" }, "pub2")).toBeNull();
    expect(access({ visibility: "owner" })).toBeNull();
    expect(access({ from: NOW + 1 })).toBeNull();
    expect(access({ from: NOW + 1 }, "pub")).toBe("own");
    expect(access({ to: NOW - 1 }, "boss", true)).toBe("own");
    expect(access({ visibility: "hidden" }, "pub")).toBeNull();
    expect(access({ visibility: "hidden" }, "boss", true)).toBeNull();
    expect(access({ hasBody: undefined }, "pub")).toBeNull();
    expect(access({ ownerUid: undefined, from: NOW + 1 }, "anybody")).toBeNull(); // a tile from before owners is nobody's to look at before its time
  });
});
