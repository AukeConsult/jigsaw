import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { BROWSER_KEEP_SECONDS, ImageStore, Picture, etagOf } from "../src/jigsaw/jigsaw-image";
import { JigsawSettings, THUMB_MAX_SIDE } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPlays, memoryThumbs, memoryUsers, PUBLISHER } from "./memory-plays";

// The small copy of a picture (`GET /jigsaw-image/:id/thumb`), which the tiles and lists show: made once, anew when the picture is replaced, as private as the picture, and "not changed" answered without reading
// any file.

const photo = (width: number, height: number, background = "#3a7") => sharp({ create: { width, height, channels: 3, background } }).jpeg().toBuffer();

/** the pictures in memory, counting how often one is read and how often only its tag is asked */
function counted() {
  const files = new Map<string, Buffer>();
  const asked = { read: 0, tag: 0 };
  const store: ImageStore = {
    async put(id, data) {
      files.set(id, data);
    },
    async get(id): Promise<Picture | null> {
      asked.read++;
      const data = files.get(id);
      return data ? { data, mime: "image/jpeg", etag: etagOf(data) } : null;
    },
    async remove(id) {
      files.delete(id);
    },
    async tag(id) {
      asked.tag++;
      const data = files.get(id);
      return data ? etagOf(data) : null;
    },
  };
  return { files, asked, store };
}

async function setup(visibility?: "owner") {
  const jigsaws = memoryJigsaws();
  const pictures = counted();
  const thumbs = memoryThumbs();
  const originals = counted();
  const made = await jigsaws.add(new JigsawSettings({ name: "Harbour", width: 800, height: 600, gridSize: 50, gridVisible: false, placed: [], ownerUid: "anna", ...(visibility ? { visibility } : {}) }).stored());
  // the ids of the memory store are shorter than a real one
  const id = "picture-aaaaaaaa";
  await jigsaws.update(made.id, made);
  const kept = { ...jigsaws, list: async () => (await jigsaws.list()).map((j) => ({ ...j, id })), get: async (wanted: string) => (wanted === id ? { ...(await jigsaws.list())[0], id } : null), remove: async () => true };
  const app = createJigsawApp({ viewKeySecret: TEST_KEY_SECRET, levels: PUBLISHER, users: memoryUsers("anna"), plays: memoryPlays(), jigsaw: kept, jigsawImages: pictures.store, jigsawOriginals: originals.store, jigsawThumbs: thumbs, jigsawExists: async () => true });
  pictures.files.set(id, await photo(2400, 1800));
  const get = (part: string, headers: Record<string, string> = {}) => request(app).get(`/jigsaw/api/jigsaw-image/${id}${part}`).set(headers).buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    res.on("data", (c: Buffer) => chunks.push(c));
    res.on("end", () => done(null, Buffer.concat(chunks)));
  });
  return { app, id, pictures, originals, thumbs, get };
}

describe("the small copy of a picture", () => {
  it("is a JPEG no longer than its limit, in the shape of the picture, made once and kept", async () => {
    const t = await setup();
    const first = await t.get("/thumb");
    expect(first.status).toBe(200);
    expect(first.headers["content-type"]).toBe("image/jpeg");
    const shape = await sharp(first.body as Buffer).metadata();
    expect([shape.width, shape.height]).toEqual([THUMB_MAX_SIDE, (THUMB_MAX_SIDE * 3) / 4]);
    expect((first.body as Buffer).length).toBeLessThan(t.pictures.files.get(t.id)!.length);
    t.pictures.asked.read = 0;
    expect((await t.get("/thumb")).body).toEqual(first.body);
    expect(t.pictures.asked.read).toBe(0); // the picture itself is not read again
  });

  it("is made anew when the picture has been replaced", async () => {
    const t = await setup();
    const first = await t.get("/thumb");
    t.pictures.files.set(t.id, await photo(600, 900, "#a33"));
    const second = await t.get("/thumb", { "If-None-Match": first.headers["etag"] });
    expect(second.status).toBe(200);
    expect(second.headers["etag"]).not.toBe(first.headers["etag"]);
    const shape = await sharp(second.body as Buffer).metadata();
    expect([shape.width, shape.height]).toEqual([427, THUMB_MAX_SIDE]);
  });

  it("is said to be unchanged without any file being read, and so is the picture itself", async () => {
    const t = await setup();
    for (const part of ["/thumb", ""]) {
      const first = await t.get(part);
      t.pictures.asked.read = 0;
      t.thumbs.files.clear();
      const again = await t.get(part, { "If-None-Match": first.headers["etag"] });
      expect(again.status, part).toBe(304);
      expect(again.headers["etag"]).toBe(first.headers["etag"]);
      expect(t.pictures.asked.read, part).toBe(0);
      expect(t.thumbs.files.size, part).toBe(0); // none was made for the answer
    }
  });

  it("is not there when there is no picture, and is the picture itself when no copy can be made of it", async () => {
    const t = await setup();
    t.pictures.files.set(t.id, Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    const broken = await t.get("/thumb");
    expect(broken.status).toBe(200);
    expect(broken.body).toEqual(t.pictures.files.get(t.id));
    expect(t.thumbs.files.size).toBe(0);
    t.pictures.files.delete(t.id);
    expect((await t.get("/thumb")).status).toBe(404);
  });

  it("is as private as the picture: read only with the key", async () => {
    const t = await setup("owner");
    expect((await t.get("/thumb")).status).toBe(404);
    expect((await t.get("/thumb?k=made-up")).status).toBe(404);
    const key = (await request(t.app).get(`/jigsaw/api/jigsaw/${t.id}`).set("X-Jigsaw-User", "anna")).body.imageKey as string;
    expect(key).toBeTruthy();
    expect((await t.get(`/thumb?k=${encodeURIComponent(key)}`)).status).toBe(200);
  });

  it("is used by a browser without asking for a short time only, as the picture is; the original is always asked about", async () => {
    const t = await setup();
    expect(BROWSER_KEEP_SECONDS).toBeLessThanOrEqual(60);
    for (const part of ["/thumb", ""]) {
      const first = await t.get(part);
      expect(first.headers["cache-control"], part).toBe(`private, max-age=${BROWSER_KEEP_SECONDS}`);
      expect((await t.get(part, { "If-None-Match": first.headers["etag"] })).headers["cache-control"], part).toBe(`private, max-age=${BROWSER_KEEP_SECONDS}`);
    }
    t.originals.files.set(t.id, await photo(800, 600));
    const original = await request(t.app).get(`/jigsaw/api/jigsaw-image/${t.id}/original`).set("X-Jigsaw-User", "anna");
    expect(original.status).toBe(200);
    expect(original.headers["cache-control"]).toBe("private, no-cache");
  });

  it("goes with the jigsaw when that is deleted", async () => {
    const t = await setup();
    await t.get("/thumb");
    expect(t.thumbs.files.size).toBe(1);
    expect((await request(t.app).delete(`/jigsaw/api/jigsaw/${t.id}`).set("X-Jigsaw-User", "anna")).status).toBe(204);
    expect(t.thumbs.files.size).toBe(0);
  });
});
