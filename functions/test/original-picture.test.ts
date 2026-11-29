import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { FreeCrop, JigsawSpec, Rotation, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// The whole picture each jigsaw is cut from is kept beside it, so the owner can cut it anew. It shows what was cut away, so it is its owner's (and an admin's) alone, and it goes with the jigsaw.

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]);
const other = Buffer.concat([jpeg, Buffer.from([2])]);

function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin" };
  const jigsaws = memoryJigsaws();
  const images = memoryImages();
  const originals = memoryImages();
  const app = createJigsawApp({
    users: memoryUsers("boss", "anna", "bo"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawImages: images,
    jigsawOriginals: originals,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    viewKeySecret: TEST_KEY_SECRET,
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const call = (method: "get" | "put" | "post" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  const send = (path: string, as: string, bytes: Buffer = jpeg) => call("put", path, as).set("Content-Type", "image/jpeg").send(bytes);
  const make = async () => (await call("post", "/jigsaw", "anna").send({ name: "Boats", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: "anna", visibility: "owner" })).body as JigsawSpec;
  return { call, send, make, images, originals };
}

describe("the original of a picture", () => {
  it("is kept beside the picture, and read by its owner or an admin only", async () => {
    const { call, send, make, images, originals } = setup();
    const { id } = await make();
    await send(`/jigsaw-image/${id}`, "anna").expect(200);
    await send(`/jigsaw-image/${id}/original`, "anna", other).expect(200);
    expect(images.files.get(id)!.data).toEqual(jpeg);
    expect(originals.files.get(id)!.data).toEqual(other);
    expect((await call("get", `/jigsaw-image/${id}/original`, "anna")).status).toBe(200);
    expect((await call("get", `/jigsaw-image/${id}/original`, "boss")).status).toBe(200);
    expect((await call("get", `/jigsaw-image/${id}/original`, "bo")).status).toBe(404);
    expect((await call("get", `/jigsaw-image/${id}/original`)).status).toBe(404);
  });

  it("and the picture are written by the owner (or an admin), not by another account", async () => {
    const { send, make, images, originals } = setup();
    const { id } = await make();
    await send(`/jigsaw-image/${id}`, "bo").expect(403);
    await send(`/jigsaw-image/${id}/original`, "bo").expect(403);
    expect(images.files.size + originals.files.size).toBe(0);
    await send(`/jigsaw-image/${id}`, "boss").expect(200);
  });

  it("goes with the picture when that is deleted", async () => {
    const { call, send, make, images, originals } = setup();
    const { id } = await make();
    await send(`/jigsaw-image/${id}`, "anna");
    await send(`/jigsaw-image/${id}/original`, "anna");
    await call("delete", `/jigsaw/${id}`, "anna").expect(204);
    expect(images.files.size + originals.files.size).toBe(0);
  });
});

describe("a turned picture", () => {
  const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

  it("takes the box round it, which a quarter turn swaps", () => {
    near(Rotation.box(400, 200, 0).w, 400);
    near(Rotation.box(400, 200, 90).w, 200);
    near(Rotation.box(400, 200, 90).h, 400);
    expect(Rotation.box(400, 200, 10).w).toBeGreaterThan(400);
  });

  it("starts its cut inside it: all of it unturned or turned a quarter, less when turned by degrees", () => {
    for (const [deg, w, h] of [[0, 400, 200], [90, 200, 400], [180, 400, 200], [270, 200, 400]]) {
      const r = Rotation.inner(400, 200, deg);
      near(r.x, 0);
      near(r.y, 0);
      near(r.w, w);
      near(r.h, h);
    }
    for (const deg of [-30, -5, 3, 10, 44, 45]) {
      const r = Rotation.inner(400, 200, deg);
      const box = Rotation.box(400, 200, deg);
      expect(r.w).toBeLessThan(400);
      expect(r.h).toBeLessThan(200 + 1e-6);
      // every corner of the cut, turned back, is on the picture
      const a = (-deg * Math.PI) / 180;
      for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
        const [cx, cy] = [x - box.w / 2, y - box.h / 2];
        expect(Math.abs(cx * Math.cos(a) - cy * Math.sin(a))).toBeLessThanOrEqual(200 + 1e-6);
        expect(Math.abs(cx * Math.sin(a) + cy * Math.cos(a))).toBeLessThanOrEqual(100 + 1e-6);
      }
    }
  });
});

describe("a cut of free shape", () => {
  const whole = new FreeCrop(1000, 500);

  it("begins as the whole picture, and its corners are dragged with the opposite one staying", () => {
    expect(whole.rect).toEqual({ x: 0, y: 0, w: 1000, h: 500 });
    expect(whole.cornered("nw", 100, 50).rect).toEqual({ x: 100, y: 50, w: 900, h: 450 });
    expect(whole.cornered("se", -200, -100).rect).toEqual({ x: 0, y: 0, w: 800, h: 400 });
    expect(whole.cornered("ne", -100, 100).rect).toEqual({ x: 0, y: 100, w: 900, h: 400 });
    expect(whole.cornered("sw", 100, -100).rect).toEqual({ x: 100, y: 0, w: 900, h: 400 });
  });

  it("stays inside the picture, and never gets smaller than a tenth of a side", () => {
    expect(whole.cornered("nw", -50, -50).rect).toEqual(whole.rect);
    expect(whole.cornered("se", -5000, -5000).rect).toEqual({ x: 0, y: 0, w: 100, h: 50 });
    const part = whole.cornered("se", -500, -250);
    expect(part.moved(100, 50).rect).toEqual({ x: 100, y: 50, w: 500, h: 250 });
    expect(part.moved(9999, 9999).rect).toEqual({ x: 500, y: 250, w: 500, h: 250 });
    expect(part.moved(-9999, -9999).rect).toEqual({ x: 0, y: 0, w: 500, h: 250 });
  });
});
