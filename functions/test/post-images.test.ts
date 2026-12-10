import request from "supertest";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import type { PostBodyStore } from "../src/jigsaw/post-bodies";
import type { PostImageStore } from "../src/jigsaw/post-images";
import { etagOf } from "../src/jigsaw/jigsaw-image";
import { AiUnavailable } from "../src/common/openai-chat";
import { AiUsage, FeedItemData, FeedItemInput, FeedItems, POST_IMAGES_MAX, POST_IMAGE_GRACE_MS, PostBodies, PostBody, REASONS, UserLevel } from "../src/models";
import type { Translator } from "../src/jigsaw/translator";
import { memoryUsers, TEST_KEY_SECRET } from "./memory-plays";

// Step 3 of the posts (`docs/info-posts-plan.md`): the images of a post are plain files that belong to it. Only who may change the post uploads, lists and deletes them; anybody with the address reads them
// (as the pictures of the jigsaws are read); a save takes away what no body names; and **an information that never had an image never touches the image store**. No test calls the bucket.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;
const usage: AiUsage = { provider: "openai", model: "m", inputTokens: 1, outputTokens: 1, totalTokens: 2 };

let png: Buffer;
beforeAll(async () => {
  png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#cc3300" } }).png().toBuffer();
});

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

/** the files in memory, counting every question asked of the store; `storedAt` of what is put is `stamp` (the time the test says it is) */
function memoryImages(): PostImageStore & { files: Map<string, { data: Buffer; mime: string; storedAt: number }>; thumbFiles: Map<string, { data: Buffer; of: string }>; asked: number; stamp: number } {
  const files = new Map<string, { data: Buffer; mime: string; storedAt: number }>();
  const thumbs = new Map<string, { data: Buffer; of: string }>();
  const store = {
    files,
    thumbFiles: thumbs,
    asked: 0,
    stamp: NOW,
    images: {
      async put(key: string, data: Buffer, mime: string) {
        store.asked++;
        files.set(key, { data, mime, storedAt: store.stamp });
      },
      async get(key: string) {
        store.asked++;
        const f = files.get(key);
        return f ? { data: f.data, mime: f.mime, etag: etagOf(f.data) } : null;
      },
      async remove(key: string) {
        store.asked++;
        files.delete(key);
      },
      async tag(key: string) {
        store.asked++;
        const f = files.get(key);
        return f ? etagOf(f.data) : null;
      },
    },
    thumbs: undefined as never,
    async list(post: string) {
      store.asked++;
      return [...files.entries()].filter(([key]) => key.startsWith(`${post}/`)).map(([key, f]) => ({ id: key.slice(post.length + 1), storedAt: f.storedAt }));
    },
  };
  const thumbStore = {
    async get(key: string, of: string) {
      const t = thumbs.get(key);
      return t && t.of === of ? t.data : null;
    },
    async put(key: string, data: Buffer, of: string) {
      thumbs.set(key, { data, of });
    },
    async remove(key: string) {
      thumbs.delete(key);
    },
  };
  return Object.assign(store, { thumbs: thumbStore }) as unknown as ReturnType<typeof memoryImages>;
}

const tileWords: Translator = {
  async translate(words, _from, to) {
    return { made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}`, text: words.text ? `${words.text} ${l}` : undefined }])), usage };
  },
};

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const feedInfo = memoryFeed();
  const postBodies = memoryBodies();
  const postImages = memoryImages();
  const app = createJigsawApp({
    shareSecret: TEST_KEY_SECRET,
    users: memoryUsers("boss", "pub", "pub2", "plain"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    feedInfo,
    feedOffers: memoryFeed("o"),
    feedPackages: memoryFeed("p"),
    postBodies,
    postImages,
    bodyTranslator: { translate: async () => Promise.reject(new AiUnavailable("not asked here")) },
    packagePictures: { list: async () => [] },
    translator: tileWords,
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const upload = (id: string, as?: string, bytes: Buffer = png) => call("post", `/jigsaw-info/${id}/images`, as).set("Content-Type", "image/png").send(bytes);
  const make = async (extra: Record<string, unknown> = {}) => (await call("post", "/jigsaw-info", "pub").send({ ...info, ...extra })).body.item.id as string;
  return { call, upload, make, postImages, postBodies, feedInfo };
}

const info = { masterLanguage: "en", title: "A post", text: "The ingress.", visibility: "everyone" };

describe("uploading images to a post", () => {
  it("is for who may change the post: it is stored under the post, and the tile says it has images", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const res = await upload(id, "pub");
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ mime: "image/png", bytes: png.length, etag: etagOf(png) });
    expect(res.body.id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(postImages.files.get(`${id}/${res.body.id}`)?.data.equals(png)).toBe(true);
    expect((await call("get", `/jigsaw-info/${id}`, "pub")).body.item.hasImages).toBe(true);
    expect((await call("get", `/jigsaw-info/${id}/images`, "pub")).body.images).toEqual([{ id: res.body.id, storedAt: NOW }]);
    // a save of the form leaves it as it is
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "New", hasImages: false })).body.item.hasImages).toBe(true);
  });

  it("is only for a publisher or an admin, and a publisher touches only their own post", async () => {
    const { call, upload, make } = setup();
    const id = await make();
    for (const as of ["plain", undefined]) {
      expect((await upload(id, as)).status).toBe(403);
      expect((await call("get", `/jigsaw-info/${id}/images`, as)).status).toBe(403);
    }
    const mine = (await upload(id, "pub")).body.id as string;
    expect((await upload(id, "pub2")).status).toBe(403);
    expect((await call("get", `/jigsaw-info/${id}/images`, "pub2")).status).toBe(403);
    expect((await call("delete", `/jigsaw-info/${id}/images/${mine}`, "pub2")).status).toBe(403);
    expect((await call("delete", `/jigsaw-info/${id}/images/${mine}`, "plain")).status).toBe(403);
    expect((await upload(id, "boss")).status).toBe(201);
    expect((await upload("nothere", "pub")).status).toBe(404);
  });

  it("takes only images: what is not one, and nothing, is refused", async () => {
    const { upload, make, postImages } = setup();
    const id = await make();
    expect((await upload(id, "pub", Buffer.from("<script>alert(1)</script> and more bytes"))).status).toBe(415);
    expect((await upload(id, "pub", Buffer.alloc(0))).status).toBe(400);
    expect(postImages.files.size).toBe(0);
  });

  it("is at most POST_IMAGES_MAX, with the reason of the list", async () => {
    const { upload, make } = setup();
    const id = await make();
    for (let i = 0; i < POST_IMAGES_MAX; i++) expect((await upload(id, "pub")).status).toBe(201);
    const over = await upload(id, "pub");
    expect(over.status).toBe(400);
    expect(over.body.error).toBe(REASONS.postImagesFull.replace("{{max}}", String(POST_IMAGES_MAX)));
  });

  it("is deleted one by one, with its small copy", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const a = (await upload(id, "pub")).body.id as string;
    const b = (await upload(id, "pub")).body.id as string;
    await call("get", `/jigsaw-feed/${id}/images/${a}/thumb`, "pub"); // a small copy is made
    expect(postImages.thumbFiles.has(`${id}/${a}`)).toBe(true);
    expect((await call("delete", `/jigsaw-info/${id}/images/${a}`, "pub")).status).toBe(204);
    expect(postImages.files.has(`${id}/${a}`)).toBe(false);
    expect(postImages.thumbFiles.has(`${id}/${a}`)).toBe(false);
    expect(postImages.files.has(`${id}/${b}`)).toBe(true);
    expect((await call("delete", `/jigsaw-info/${id}/images/${a}`, "pub")).status).toBe(404);
  });
});

describe("reading the images of a post", () => {
  it("is for everybody when the post is public: the file with its type, kept by the browser, and 'not changed' for the one it has", async () => {
    const { call, upload, make } = setup();
    const id = await make();
    const image = (await upload(id, "pub")).body.id as string;
    const res = await call("get", `/jigsaw-feed/${id}/images/${image}`).buffer(true).parse((r, done) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => done(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(res.headers["cache-control"]).toMatch(/max-age=\d+/);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect((res.body as Buffer).equals(png)).toBe(true);
    expect((await call("get", `/jigsaw-feed/${id}/images/${image}`).set("If-None-Match", res.headers["etag"] as string)).status).toBe(304);
    const small = await call("get", `/jigsaw-feed/${id}/images/${image}/thumb`);
    expect(small.status).toBe(200);
    expect(small.headers["content-type"]).toBe("image/jpeg");
  });

  it("is read by its address, as the pictures are: also of a private, hidden, not yet published or expired post, by anybody (an <img> in the editor carries no account)", async () => {
    const { call, upload, make } = setup();
    const privatePost = await make({ visibility: "owner" });
    const hiddenPost = await make({ visibility: "hidden" });
    const upcoming = await make({ from: NOW + DAY });
    const expired = await make({ from: NOW - 3 * DAY, to: NOW - DAY });
    for (const id of [privatePost, hiddenPost, upcoming, expired]) {
      const image = (await upload(id, "pub")).body.id as string;
      for (const path of [`/jigsaw-feed/${id}/images/${image}`, `/jigsaw-feed/${id}/images/${image}/thumb`]) {
        expect([await call("get", path), await call("get", path, "plain"), await call("get", path, "pub")].map((r) => r.status)).toEqual([200, 200, 200]);
      }
    }
  });

  it("is 404 for an image there is not, a bad id, a post with no images and a tile that is no information", async () => {
    const { call, upload, make } = setup();
    const id = await make();
    const image = (await upload(id, "pub")).body.id as string;
    const none = await make();
    expect((await call("get", `/jigsaw-feed/${id}/images/nothere1234`)).status).toBe(404);
    expect((await call("get", `/jigsaw-feed/${id}/images/bad%20id`)).status).toBe(404);
    expect((await call("get", `/jigsaw-feed/${none}/images/${image}`)).status).toBe(404);
    expect((await call("get", `/jigsaw-feed/nothere/images/${image}`)).status).toBe(404);
    const offer = (await call("post", "/jigsaw-offers", "pub").send({ masterLanguage: "en", title: "Autumn", text: "Ten.", label: "-20 %", link: "https://example.com", visibility: "everyone" })).body.item.id as string;
    expect((await call("get", `/jigsaw-feed/${offer}/images/${image}`)).status).toBe(404);
  });
});

describe("what a save does to the images", () => {
  const named = (image: string) => `A text with ![an image](image:${image}).`;
  const age = (postImages: ReturnType<typeof memoryImages>, key: string) => (postImages.files.get(key)!.storedAt = NOW - POST_IMAGE_GRACE_MS - 1);

  it("takes away what no body names, but not what was stored in the last day", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const used = (await upload(id, "pub")).body.id as string;
    const unused = (await upload(id, "pub")).body.id as string;
    const fresh = (await upload(id, "pub")).body.id as string;
    age(postImages, `${id}/${used}`);
    age(postImages, `${id}/${unused}`);
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: named(used) })).status).toBe(200);
    expect([...postImages.files.keys()].sort()).toEqual([`${id}/${used}`, `${id}/${fresh}`].sort()); // the old one nobody names is gone, the fresh one stays
    age(postImages, `${id}/${fresh}`);
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: named(used) });
    expect([...postImages.files.keys()]).toEqual([`${id}/${used}`]);
  });

  it("keeps what a body in another language names, and takes everything old away when the text is emptied", async () => {
    const { call, upload, make, postImages, postBodies } = setup();
    const id = await make();
    const a = (await upload(id, "pub")).body.id as string;
    const b = (await upload(id, "pub")).body.id as string;
    age(postImages, `${id}/${a}`);
    age(postImages, `${id}/${b}`);
    postBodies.all.set(id, new Map([["nb", { language: "nb", markdown: `Hei ![x](image:${b})`, by: "author" }]])); // an author's own entry in another language names the second one
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: named(a) });
    expect(postImages.files.size).toBe(2);
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "" });
    expect(postImages.files.size).toBe(0);
  });

  it("does nothing to the images when no text is sent", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const old = (await upload(id, "pub")).body.id as string;
    age(postImages, `${id}/${old}`);
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, title: "Only the title" })).status).toBe(200);
    expect(postImages.files.size).toBe(1);
  });

  it("is saved whatever the bucket says", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    await upload(id, "pub");
    postImages.list = async () => Promise.reject(new Error("the bucket is down"));
    const res = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "A text." });
    expect(res.status).toBe(200);
    expect(res.body.item.hasBody).toBe(true);
  });
});

describe("deleting a post", () => {
  it("takes every image away with it, and its small copies", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const other = await make();
    const a = (await upload(id, "pub")).body.id as string;
    await upload(id, "pub");
    await upload(other, "pub");
    await call("get", `/jigsaw-feed/${id}/images/${a}/thumb`);
    expect((await call("delete", `/jigsaw-info/${id}`, "pub")).status).toBe(204);
    expect([...postImages.files.keys()].every((k) => k.startsWith(`${other}/`))).toBe(true);
    expect(postImages.files.size).toBe(1);
    expect(postImages.thumbFiles.size).toBe(0);
  });
});

describe("an information that never had an image", () => {
  it("never touches the image store, on any route", async () => {
    const { call, make, postImages } = setup();
    const id = await make({ markdown: "A text, with no image." });
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "Another text." });
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...info, markdown: "" });
    expect((await call("get", `/jigsaw-info/${id}/images`, "pub")).body.images).toEqual([]);
    expect((await call("get", `/jigsaw-feed/${id}/images/abcdefghijkl`)).status).toBe(404);
    expect((await call("delete", `/jigsaw-info/${id}/images/abcdefghijkl`, "pub")).status).toBe(404);
    expect((await call("get", "/jigsaw-feed")).body.items[0]).not.toHaveProperty("hasImages");
    expect((await call("delete", `/jigsaw-info/${id}`, "pub")).status).toBe(204);
    expect(postImages.asked).toBe(0);
  });
});

describe("the tile and the images (the model)", () => {
  const raw = { id: "t1", kind: "info", masterLanguage: "en", texts: [{ language: "en", title: "Welcome", text: "Press.", by: "author" }] };

  it("says hasImages only for an information, keeps it through a save of the form, and never sends it to readers", () => {
    expect(FeedItems.stored({ ...raw, hasImages: true })?.hasImages).toBe(true);
    expect(FeedItems.stored({ ...raw })).not.toHaveProperty("hasImages");
    expect(FeedItems.stored({ ...raw, kind: "offer", hasImages: true })).not.toHaveProperty("hasImages");
    const post = FeedItems.stored({ ...raw, hasImages: true })!;
    expect(FeedItems.edited(post, "info", { masterLanguage: "en", title: "Welcome", text: "Press." }, "pub", 1).hasImages).toBe(true);
    expect(FeedItems.edited(null, "info", { masterLanguage: "en", title: "Welcome", text: "Press.", hasImages: true }, "pub", 1)).not.toHaveProperty("hasImages");
    expect(FeedItems.publicOf(post)).not.toHaveProperty("hasImages");
  });

  it("knows an image id", () => {
    expect(PostBodies.isImageId("abc_DEF-123")).toBe(true);
    for (const bad of ["", "a b", "a/b", "a.b", 5, null, "x".repeat(129)]) expect(PostBodies.isImageId(bad)).toBe(false);
  });
});

describe("the icon of a post", () => {
  const body = { ...info, markdown: "Some words of the post." };
  const age = (postImages: ReturnType<typeof memoryImages>, key: string) => (postImages.files.get(key)!.storedAt = NOW - POST_IMAGE_GRACE_MS - 1);

  it("is one of its own images: kept by a save and taken away by sending an empty one", async () => {
    const { call, upload, make } = setup();
    const id = await make();
    const image = (await upload(id, "pub")).body.id as string;
    const saved = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, icon: image });
    expect(saved.status).toBe(200);
    expect(saved.body.item.icon).toBe(image);
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, title: "Other" })).body.item.icon).toBe(image); // a save that sends none leaves it
    const none = await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, icon: "" });
    expect(none.status).toBe(200);
    expect(none.body.item.icon).toBeUndefined();
  });

  it("is refused when it is not an image of the post (or when the post is new)", async () => {
    const { call, upload, make } = setup();
    const id = await make();
    const other = await make();
    const foreign = (await upload(other, "pub")).body.id as string;
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, icon: foreign })).status).toBe(400); // an image of another post
    expect((await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, icon: "nothing" })).status).toBe(400);
    expect((await call("post", "/jigsaw-info", "pub").send({ ...body, icon: foreign })).status).toBe(400);
  });

  it("keeps its image when the text names none, and the tile loses it when the image is deleted", async () => {
    const { call, upload, make, postImages } = setup();
    const id = await make();
    const image = (await upload(id, "pub")).body.id as string;
    const unused = (await upload(id, "pub")).body.id as string;
    age(postImages, `${id}/${image}`);
    age(postImages, `${id}/${unused}`);
    await call("put", `/jigsaw-info/${id}`, "pub").send({ ...body, icon: image });
    expect([...postImages.files.keys()]).toEqual([`${id}/${image}`]); // the icon is in use, the other is not
    expect((await call("delete", `/jigsaw-info/${id}/images/${image}`, "pub")).status).toBe(204);
    expect((await call("get", `/jigsaw-info/${id}`, "pub")).body.item.icon).toBeUndefined();
  });

  it("is only for an information (the model)", () => {
    expect(FeedItems.stored({ kind: "info", texts: [], icon: "abc_DEF-12" })?.icon).toBe("abc_DEF-12");
    expect(FeedItems.stored({ kind: "info", texts: [], icon: "a b/c" })?.icon).toBeUndefined();
    expect(FeedItems.stored({ kind: "offer", texts: [], icon: "abc" })?.icon).toBeUndefined();
    expect(FeedItems.publicOf({ id: "x", kind: "info", masterLanguage: "en", texts: [], icon: "abc", hasImages: true }).icon).toBe("abc");
  });
});
