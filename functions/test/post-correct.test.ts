import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PostBodyStore } from "../src/jigsaw/post-bodies";
import { AiUnavailable } from "../src/common/openai-chat";
import { FeedItemData, FeedItemInput, PostBodies, PostBody, REASONS, UserLevel } from "../src/models";
import { memoryUsers, TEST_KEY_SECRET } from "./memory-plays";

// Step 6 of the posts (`docs/info-posts-plan.md`): the editor corrects the text in another language by hand (`PUT /jigsaw-info/:id/body/:language`: it is then the author's and never overwritten) and gives it back to
// the AI (`DELETE`, the language is made again when it is next needed). Who may: who may change the tile. The links of a correction lead where the main text's do.

const NOW = 100 * 24 * 60 * 60 * 1000;
const MASTER = "The whole **post** with [a picture](picture:p1) and ![an image](image:i1).";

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
      const item = { ...input, id: `t${++n}`, createdAt: NOW } as FeedItemData;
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
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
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
  const info = { masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone", markdown: MASTER };
  const make = async (extra: Record<string, unknown> = {}) => (await call("post", "/jigsaw-info", "pub").send({ ...info, ...extra })).body.item.id as string;
  return { call, make, postBodies };
}

const NB = "Hele **innlegget** med [et bilde](picture:p1) og ![et bilde](image:i1).";

describe("correcting the text in another language", () => {
  it("is kept as the author's, and the editor reads it back", async () => {
    const { call, make, postBodies } = setup();
    const id = await make();
    const res = await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: `  ${NB}  ` });
    expect(res.status).toBe(200);
    expect(res.body.body).toEqual({ language: "nb", markdown: NB, by: "author" });
    expect(postBodies.all.get(id)!.get("nb")).toEqual({ language: "nb", markdown: NB, by: "author" });
    expect((await call("get", `/jigsaw-info/${id}/body`, "pub")).body.bodies).toContainEqual({ language: "nb", markdown: NB, by: "author" });
    expect((await call("get", `/jigsaw-feed/post/${id}?language=nb`)).body.body).toEqual({ language: "nb", markdown: NB, by: "author" });
  });

  it("is never overwritten when the main text is saved again, even changed (the main text is kept too)", async () => {
    const { call, make, postBodies } = setup();
    const id = await make();
    await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: NB });
    await call("put", `/jigsaw-info/${id}`, "pub").send({ masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone", markdown: `${MASTER} More.` });
    expect(postBodies.all.get(id)!.get("nb")).toMatchObject({ markdown: NB, by: "author" });
    expect(postBodies.all.get(id)!.get("en")!.markdown).toBe(`${MASTER} More.`);
  });

  it("is for who may change the post: its owner and an admin, not another publisher, a plain account or nobody", async () => {
    const { call, make } = setup();
    const id = await make();
    for (const as of ["pub", "boss"]) expect((await call("put", `/jigsaw-info/${id}/body/nb`, as).send({ markdown: NB })).status, as).toBe(200);
    for (const as of ["pub2", "plain", undefined]) expect((await call("put", `/jigsaw-info/${id}/body/nb`, as).send({ markdown: NB })).status, String(as)).toBe(403);
    expect((await call("put", "/jigsaw-info/nothere/body/nb", "pub").send({ markdown: NB })).status).toBe(404);
  });

  it("must lead where the main text does: the same links, images and cards, in any order and with other words", async () => {
    const { call, make } = setup();
    const id = await make();
    const other = (md: string) => call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: md });
    expect((await other("![bilde](image:i1) og [et annet](picture:p1)")).status).toBe(200);
    for (const md of ["No links at all.", "[x](picture:p2) ![y](image:i1)", "[x](picture:p1) ![y](image:i1) [z](https://example.com)", "[x](picture:p1)"]) {
      const res = await other(md);
      expect(res.status, md).toBe(400);
      expect(res.body.error).toBe(REASONS.postLinksChanged);
    }
  });

  it("is refused for the main language, a language that is none, an empty text and one that is too long", async () => {
    const { call, make } = setup();
    const id = await make();
    expect((await call("put", `/jigsaw-info/${id}/body/en`, "pub").send({ markdown: MASTER })).status).toBe(400);
    expect((await call("put", `/jigsaw-info/${id}/body/xx`, "pub").send({ markdown: NB })).status).toBe(400);
    expect((await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: "   " })).status).toBe(400);
    expect((await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({})).status).toBe(400);
    const plain = await make({ markdown: "No links." });
    expect((await call("put", `/jigsaw-info/${plain}/body/nb`, "pub").send({ markdown: "x".repeat(20_001) })).status).toBe(400);
  });

  it("is refused for an information that is no post, which keeps no body", async () => {
    const { call, make, postBodies } = setup();
    const id = await make({ markdown: undefined });
    expect((await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: NB })).status).toBe(404);
    expect(postBodies.all.size).toBe(0);
  });
});

describe("giving a language back to the AI", () => {
  it("takes that language's text away, and only that, for who may change the post", async () => {
    const { call, make, postBodies } = setup();
    const id = await make();
    await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: NB });
    postBodies.all.get(id)!.set("de", { language: "de", markdown: "Deutsch ![x](image:i1) [y](picture:p1)", by: "ai", sourceHash: PostBodies.hashOf(MASTER) });
    for (const as of ["pub2", "plain", undefined]) expect((await call("delete", `/jigsaw-info/${id}/body/nb`, as)).status, String(as)).toBe(403);
    expect((await call("delete", `/jigsaw-info/${id}/body/nb`, "pub")).status).toBe(204);
    expect([...postBodies.all.get(id)!.keys()].sort()).toEqual(["de", "en"]);
    expect((await call("delete", `/jigsaw-info/${id}/body/nb`, "boss")).status).toBe(204); // already gone: fine
    expect((await call("delete", `/jigsaw-info/${id}/body/en`, "pub")).status).toBe(400); // the main text is the form's
  });

  it("leaves the language to be made again: the reader gets the main text until then", async () => {
    const { call, make } = setup();
    const id = await make();
    await call("put", `/jigsaw-info/${id}/body/nb`, "pub").send({ markdown: NB });
    await call("delete", `/jigsaw-info/${id}/body/nb`, "pub");
    expect((await call("get", `/jigsaw-feed/post/${id}?language=nb`)).body.body.language).toBe("en");
  });
});

describe("what the editor puts into the text (PostBodies.linkTo and inserted)", () => {
  it("links to a picture, a package or a post, with the words given or the id, and shows a picture as a card", () => {
    expect(PostBodies.linkTo("picture", "p1", "Play this")).toBe("[Play this](picture:p1)");
    expect(PostBodies.linkTo("package", "k1", "  Our [best] package \n")).toBe("[Our best package](package:k1)");
    expect(PostBodies.linkTo("post", "t1")).toBe("[t1](post:t1)");
    expect(PostBodies.linkTo("picture", "p1", "x", true)).toBe("::picture[p1]");
    expect(PostBodies.linkTo("package", "k1", "x", true)).toBe("[x](package:k1)"); // only a picture is a card
    for (const snippet of [PostBodies.linkTo("picture", "p1", "a ] b"), PostBodies.linkTo("picture", "p1", "x", true)]) expect(PostBodies.references(snippet).pictures).toEqual(["p1"]);
  });

  it("puts a snippet in place of what is chosen, and says where the cursor is", () => {
    expect(PostBodies.inserted("Hello world", 6, 11, "there")).toEqual({ text: "Hello there", cursor: 11 });
    expect(PostBodies.inserted("Hello", 5, 5, "!")).toEqual({ text: "Hello!", cursor: 6 });
    expect(PostBodies.inserted("", 0, 0, "x")).toEqual({ text: "x", cursor: 1 });
    expect(PostBodies.inserted("abc", 2, 0, "-")).toEqual({ text: "-c", cursor: 1 }); // the smaller first
    expect(PostBodies.inserted("abc", -5, 99, "-")).toEqual({ text: "-", cursor: 1 }); // put right
  });

  it("stands a block alone: blank lines round it unless it is at the start or the end of the text or already has them", () => {
    const card = "::picture[p1]";
    expect(PostBodies.inserted("One. Two.", 4, 4, card, true).text).toBe("One.\n\n::picture[p1]\n\n Two.");
    expect(PostBodies.inserted("One.\nTwo.", 5, 5, card, true).text).toBe("One.\n\n::picture[p1]\n\nTwo.");
    expect(PostBodies.inserted("One.\n\nTwo.", 6, 6, card, true).text).toBe("One.\n\n::picture[p1]\n\nTwo.");
    expect(PostBodies.inserted("", 0, 0, card, true)).toEqual({ text: card, cursor: card.length });
    expect(PostBodies.inserted("One.", 4, 4, card, true).text).toBe("One.\n\n::picture[p1]");
    const made = PostBodies.inserted("Before after", 7, 7, card, true);
    expect(PostBodies.references(made.text).pictures).toEqual(["p1"]);
    expect(made.text.slice(made.cursor)).toBe("after");
  });
});
