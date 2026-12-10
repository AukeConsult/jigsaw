import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PostBodyStore } from "../src/jigsaw/post-bodies";
import { AiUsage, FeedItemData, FeedItemInput, POST_BODY_MAX, PostBody, REASONS, UserLevel } from "../src/models";
import type { Translator } from "../src/jigsaw/translator";
import { AiUnavailable } from "../src/common/openai-chat";
import { memoryUsers, TEST_KEY_SECRET } from "./memory-plays";

// Step 1 of the posts (`docs/info-posts-plan.md`): an information can have a body, kept apart from its tile. Only a publisher or an admin writes it, only who may change the tile reads it back for the editor, and
// **an information with no body goes through none of it** (the store of the bodies is never asked). No test calls Firestore or OpenAI.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const usage: AiUsage = { provider: "openai", model: "m", inputTokens: 1, outputTokens: 1, totalTokens: 2 };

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
      const id = `t${++n}`;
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

/** the bodies in memory, counting every question that is asked of the store */
function memoryBodies(): PostBodyStore & { all: Map<string, Map<string, PostBody>>; asked: string[]; failPut: boolean } {
  const all = new Map<string, Map<string, PostBody>>();
  const asked: string[] = [];
  const store = {
    all,
    asked,
    failPut: false,
    async list(id: string) {
      asked.push(`list ${id}`);
      return [...(all.get(id)?.values() ?? [])];
    },
    async put(id: string, body: PostBody) {
      asked.push(`put ${id} ${body.language}`);
      if (store.failPut) throw new Error("the database is down");
      all.set(id, (all.get(id) ?? new Map()).set(body.language, body));
    },
    async remove(id: string, language: string) {
      asked.push(`remove ${id} ${language}`);
      all.get(id)?.delete(language);
    },
    async removeAll(id: string) {
      asked.push(`removeAll ${id}`);
      all.delete(id);
    },
  };
  return store;
}

const translator: Translator = {
  async translate(words, _from, to) {
    return { made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}`, text: words.text ? `${words.text} ${l}` : undefined }])), usage };
  },
};

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const feedInfo = memoryFeed();
  const postBodies = memoryBodies();
  const app = createJigsawApp({
    shareSecret: TEST_KEY_SECRET,
    users: memoryUsers("boss", "pub", "pub2", "plain"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    feedInfo,
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    postBodies,
    bodyTranslator: { translate: async () => Promise.reject(new AiUnavailable("not asked in these tests")) }, // making the other languages is `post-translate.test.ts`
    packagePictures: { list: async () => [] },
    translator,
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  return { call, postBodies, feedInfo };
}

const info = { masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone" };
const TEXT = "# Hello\n\nThe whole post, with [a picture](picture:abc12345).";

describe("writing a post", () => {
  it("is saved without translating when the editor saves by itself (`?translate=no`), and translated by the next save", async () => {
    const { call } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    const quiet = await call("put", `/jigsaw-info/${id}?translate=no`, "pub").send({ ...info, title: "A new title", markdown: `${TEXT} More.` });
    expect(quiet.status).toBe(200);
    expect(quiet.body.translation).toBe("none");
    expect(quiet.body.bodyTranslation).toBeUndefined();
    expect((quiet.body.item as FeedItemData).texts.find((t) => t.language === "en")?.title).toBe("A new title");
    expect((quiet.body.item as FeedItemData).texts.find((t) => t.language === "de")?.title).not.toBe("A new title de"); // (the other languages wait for the press)
    const full = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "A new title", markdown: `${TEXT} More.` });
    expect(full.body.translation).toBe("done");
    expect((full.body.item as FeedItemData).texts.find((t) => t.language === "de")?.title).toBe("A new title de");
  });

  it("keeps the text apart from the tile, in the master language, and marks the tile", async () => {
    const { call, postBodies } = setup();
    const res = await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(res.status).toBe(201);
    const item = res.body.item as FeedItemData;
    expect(item.hasBody).toBe(true);
    expect(item.texts.find((t) => t.language === "en")?.text).toBe("# Hello\n\nThe whole post, with a picture."); // the tile carries the start of the text as it is written, a link to a picture as its words, never the body itself
    expect(JSON.stringify(item)).not.toContain("picture:abc12345");
    expect(postBodies.all.get(item.id)?.get("en")).toEqual({ language: "en", markdown: TEXT, by: "author" });
    expect(postBodies.all.get(item.id)?.size).toBe(1);
  });

  it("is only for a publisher or an admin: nobody else writes, changes, deletes or reads a body", async () => {
    const { call, postBodies } = setup();
    for (const as of ["plain", undefined]) expect((await call("post", "/jigsaw-info", as).send({ ...info, markdown: TEXT })).status).toBe(403);
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    for (const as of ["plain", undefined]) {
      expect((await call("put", `/jigsaw-info/${id}`, as).send({ ...info, markdown: "taken" })).status).toBe(403);
      expect((await call("get", `/jigsaw-info/${id}/body`, as)).status).toBe(403);
      expect((await call("delete", `/jigsaw-info/${id}`, as)).status).toBe(403);
    }
    // a publisher does not touch another's post; an admin does
    expect((await call("put", `/jigsaw-info/${id}`, "pub2").send({ ...info, markdown: "taken" })).status).toBe(403);
    expect((await call("get", `/jigsaw-info/${id}/body`, "pub2")).status).toBe(403);
    expect((await call("delete", `/jigsaw-info/${id}`, "pub2")).status).toBe(403);
    expect(postBodies.all.get(id)?.get("en")?.markdown).toBe(TEXT);
    expect((await call("put", `/jigsaw-info/${id}`, "boss").send({ ...info, markdown: "By an admin" })).status).toBe(200);
    expect(postBodies.all.get(id)?.get("en")?.markdown).toBe("By an admin");
  });

  it("gives the editor every body of the tile (who may change it), and none for a tile that is not a post", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    postBodies.all.get(id)!.set("nb", { language: "nb", markdown: "Norsk", by: "ai", sourceHash: "h" });
    const got = (await call("get", `/jigsaw-info/${id}/body`, "pub")).body.bodies as PostBody[];
    expect(got.map((b) => b.language).sort()).toEqual(["en", "nb"]);
    const plain = (await call("post", "/jigsaw-info", "pub").send(info)).body.item.id as string;
    expect((await call("get", `/jigsaw-info/${plain}/body`, "pub")).body.bodies).toEqual([]);
  });

  it("refuses a text that is too long, with the reason of the list, and saves nothing", async () => {
    const { call, postBodies, feedInfo } = setup();
    const res = await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: "x".repeat(POST_BODY_MAX + 1) });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(REASONS.postBodyLong.replace("{{max}}", String(POST_BODY_MAX)));
    expect(await feedInfo.list()).toEqual([]);
    expect(postBodies.asked).toEqual([]);
    expect((await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: 42 })).status).toBe(400);
  });

  it("needs no short text (the tile's words are the start of the text), but a text with words in it", async () => {
    const { call } = setup();
    expect((await call("post", "/jigsaw-info", "pub").send({ masterLanguage: "en", title: "No short text", markdown: TEXT })).status).toBe(201);
    expect((await call("post", "/jigsaw-info", "pub").send({ masterLanguage: "en", title: "Only an image", markdown: "![x](image:abc12345)" })).status).toBe(400);
  });
});

describe("changing a post", () => {
  it("a save that sends no text leaves the body as it is, and a form that does not know the body cannot lose it", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    const before = postBodies.asked.length;
    const res = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "A new title", hasBody: false });
    expect(res.status).toBe(200);
    expect(res.body.item.hasBody).toBe(true);
    expect(postBodies.asked.length).toBe(before); // nothing was asked of the store
    expect(postBodies.all.get(id)?.get("en")?.markdown).toBe(TEXT);
  });

  it("a new text replaces the master body and keeps the bodies of the other languages", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    postBodies.all.get(id)!.set("nb", { language: "nb", markdown: "Norsk", by: "ai", sourceHash: "h" });
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "The new text" });
    expect(postBodies.all.get(id)?.get("en")?.markdown).toBe("The new text");
    expect(postBodies.all.get(id)?.get("nb")?.markdown).toBe("Norsk");
  });

  it("an empty text takes every body away and the tile is no post any more", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    const res = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "  " });
    expect(res.status).toBe(200);
    expect(res.body.item).not.toHaveProperty("hasBody");
    expect(postBodies.all.has(id)).toBe(false);
  });

  it("a text that is not allowed changes nothing", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "x".repeat(POST_BODY_MAX + 1) })).status).toBe(400);
    expect(postBodies.all.get(id)?.get("en")?.markdown).toBe(TEXT);
  });

  it("when the database cannot keep the body of a new post, no tile is left that says it has one", async () => {
    const { call, postBodies, feedInfo } = setup();
    postBodies.failPut = true;
    const res = await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    expect(res.status).toBe(503);
    expect(await feedInfo.list()).toEqual([]);
  });
});

describe("deleting a post", () => {
  it("deletes its bodies too, in every language", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT })).body.item.id as string;
    postBodies.all.get(id)!.set("nb", { language: "nb", markdown: "Norsk", by: "ai", sourceHash: "h" });
    expect((await call("delete", `/jigsaw-info/${id}`, "pub")).status).toBe(204);
    expect(postBodies.all.has(id)).toBe(false);
    expect((await call("get", `/jigsaw-info/${id}`, "pub")).status).toBe(404);
  });
});

describe("what readers are sent", () => {
  it("is that the tile is a post and the start of its text, never the text", async () => {
    const { call } = setup();
    await call("post", "/jigsaw-info", "pub").send({ ...info, markdown: TEXT });
    const items = (await call("get", "/jigsaw-feed")).body.items as FeedItemData[];
    expect(items).toHaveLength(1);
    expect(items[0].hasBody).toBe(true);
    expect(JSON.stringify(items)).not.toContain("picture:abc12345"); // the start of the text is the tile's words; the body with its marks and links is not sent
  });
});

describe("an information that is not a post", () => {
  it("goes through none of it: the store of the bodies is never asked, on any route", async () => {
    const { call, postBodies } = setup();
    const id = (await call("post", "/jigsaw-info", "pub").send(info)).body.item.id as string;
    const made = (await call("get", `/jigsaw-info/${id}`, "pub")).body.item as FeedItemData;
    expect(made).not.toHaveProperty("hasBody");
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "Changed" })).body.item).not.toHaveProperty("hasBody");
    expect((await call("get", "/jigsaw-feed")).body.items[0]).not.toHaveProperty("hasBody");
    expect((await call("delete", `/jigsaw-info/${id}`, "pub")).status).toBe(204);
    expect(postBodies.asked).toEqual([]);
  });

  it("is not made a post by the offers and the packages, which have no bodies", async () => {
    const { call, postBodies } = setup();
    const offer = { masterLanguage: "en", title: "Autumn", text: "Ten pictures.", label: "-20 %", link: "https://example.com", visibility: "everyone", markdown: TEXT };
    const res = await call("post", "/jigsaw-offers", "pub").send(offer);
    expect(res.status).toBe(201);
    expect(res.body.item).not.toHaveProperty("hasBody");
    expect((await call("get", `/jigsaw-offers/${res.body.item.id}/body`, "pub")).status).toBe(404);
    expect(postBodies.asked).toEqual([]);
  });
});
