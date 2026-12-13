import { readFileSync } from "fs";
import { join } from "path";
import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { BROWSER_KEEP_SECONDS } from "../src/jigsaw/jigsaw-image";
import { JigsawIndex, PictureVersions, PlaySpec, SUMMARY_FIELDS } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPlays, memoryThumbs, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// What a browser may keep, and for how long: the pictures for a day, everything else the API says is asked about every time; Hosting passes that on; and a picture that is stored anew has another address.

const root = join(__dirname, "..", "..");
const KEPT = `private, max-age=${BROWSER_KEEP_SECONDS}`;

describe("the header rules of Hosting", () => {
  const rules = (JSON.parse(readFileSync(join(root, "firebase.json"), "utf8")) as { hosting: { headers: { source: string; headers: { key: string; value: string }[] }[] }[] }).hosting[0].headers;
  /** a `source` as an expression; only the forms used here are read, so another one fails the test until it is taught */
  const expression = (source: string): RegExp => {
    if (!/^\/([A-Za-z0-9_./-]|@\([A-Za-z0-9|-]+\)|\*\*)*$/.test(source)) throw new Error(`This test does not read the source ${source}`);
    return new RegExp(`^${source.replace(/\./g, "\\.").replace(/@\(([^)]*)\)/g, "($1)").replace(/\*\*/g, ".*")}$`);
  };
  const cacheFor = (path: string) => rules.filter((r) => expression(r.source).test(path)).flatMap((r) => r.headers.filter((h) => h.key === "Cache-Control").map((h) => h.value));

  it("leave what the function answers alone, so what it says about keeping reaches the browser", () => {
    for (const path of ["/jigsaw/api/health", "/jigsaw/api/jigsaw-feed", "/jigsaw/api/jigsaw-image/abc", "/jigsaw/api/jigsaw-image/abc/thumb", "/jigsaw/api/jigsaw-users/abc/picture", "/s/abc", "/s/abc/challenge/def", "/s/abc/image.jpg"]) {
      expect(cacheFor(path), path).toEqual([]);
    }
  });

  it("have the pages of the app asked about every time", () => {
    for (const path of ["/", "/index.html", "/version.json", "/play", "/play/list", "/play/info/help/mine/pictures", "/login", "/login/email", "/jigsaw", "/jigsaw/ai-use", "/install", "/i18n/nb/common.json", "/i18n/nb/jigsawBoard.json", "/i18n/nb/help/mine/pictures.md"]) {
      expect(cacheFor(path), path).toEqual(["no-cache"]);
    }
  });
});

const photo = () => sharp({ create: { width: 800, height: 600, channels: 3, background: "#3a7" } }).jpeg().toBuffer();
const NEW = { name: "Harbour", width: 800, height: 600, gridSize: 0, gridVisible: false, placed: [], kind: "picture", ownerUid: "anna" };

function setup() {
  const jigsaws = memoryJigsaws();
  const plays = memoryPlays();
  const clock = { now: 5000 };
  const users = memoryUsers("anna");
  const accountPictures = memoryImages();
  const withPicture = { ...users, get: async (id: string) => { const user = await users.get(id); return user ? { ...user, pictureAt: 1 } : null; } };
  const app = createJigsawApp({ shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, users: withPicture, accountPictures, plays, jigsaw: jigsaws, jigsawImages: memoryImages(), jigsawOriginals: memoryImages(), jigsawThumbs: memoryThumbs(), jigsawExists: async () => true, now: () => clock.now });
  const as = (call: request.Test) => call.set("X-Jigsaw-User", "anna");
  const make = async (more: object = {}) => (await as(request(app).post("/jigsaw/api/jigsaw")).send({ ...NEW, ...more })).body.id as string;
  const upload = async (id: string, part = "") => as(request(app).put(`/jigsaw/api/jigsaw-image/${id}${part}`)).set("Content-Type", "image/jpeg").send(await photo());
  const read = async (id: string) => (await as(request(app).get(`/jigsaw/api/jigsaw/${id}`))).body as { pictureAt?: number };
  return { app, plays, accountPictures, clock, as, make, upload, read };
}

describe("what the API says may be kept", () => {
  it("is a day for a picture, its small copy and the picture of an account, and nothing for the rest and for a no", async () => {
    expect(BROWSER_KEEP_SECONDS).toBe(24 * 60 * 60);
    const t = setup();
    const id = await t.make();
    expect((await request(t.app).get("/jigsaw/api/health")).headers["cache-control"]).toBe("no-cache");
    expect((await t.as(request(t.app).get(`/jigsaw/api/jigsaw/${id}`))).headers["cache-control"]).toBe("no-cache");
    const missing = await request(t.app).get(`/jigsaw/api/jigsaw-image/${id}`);
    expect([missing.status, missing.headers["cache-control"]]).toEqual([404, "no-cache"]);
    await t.upload(id);
    for (const part of ["", "/thumb"]) expect((await request(t.app).get(`/jigsaw/api/jigsaw-image/${id}${part}`)).headers["cache-control"], part).toBe(KEPT);
    await t.accountPictures.put("anna", await photo(), "image/jpeg");
    expect((await request(t.app).get("/jigsaw/api/jigsaw-users/anna/picture")).headers["cache-control"]).toBe(KEPT);
  });
});

describe("when a picture was stored", () => {
  it("is kept with the jigsaw as the picture is stored, said in the answer, and new for a new picture; the original does not change it", async () => {
    const t = setup();
    const id = await t.make();
    expect((await t.read(id)).pictureAt).toBeUndefined();
    expect((await t.upload(id)).body.pictureAt).toBe(5000);
    expect((await t.read(id)).pictureAt).toBe(5000);
    t.clock.now = 9000;
    expect((await t.upload(id, "/original")).body.pictureAt).toBeUndefined();
    expect((await t.read(id)).pictureAt).toBe(5000);
    await t.upload(id);
    expect((await t.read(id)).pictureAt).toBe(9000);
  });

  it("is the service's alone: what a page sends of it is not used, and a save keeps it", async () => {
    const t = setup();
    const id = await t.make({ pictureAt: 123 });
    expect((await t.read(id)).pictureAt).toBeUndefined();
    await t.upload(id);
    await t.as(request(t.app).put(`/jigsaw/api/jigsaw/${id}`)).send({ ...NEW, name: "Another", pictureAt: 123 }).expect(200);
    expect((await t.read(id)).pictureAt).toBe(5000);
    await t.as(request(t.app).put(`/jigsaw/api/jigsaw/${id}`)).send(NEW).expect(200);
    expect((await t.read(id)).pictureAt).toBe(5000);
  });

  it("goes with the lists: the summaries and the rounds say it", async () => {
    expect(SUMMARY_FIELDS).toContain("pictureAt");
    expect(JigsawIndex.summaryOf("a", { ...NEW, pictureAt: 7, createdAt: 1 }).pictureAt).toBe(7);
    const t = setup();
    const id = await t.make();
    await t.upload(id);
    await t.plays.create(id, { userId: "anna", userName: "Anna", startedAt: 1, updatedAt: 2, elapsedMs: 0, status: "active", matched: 0, total: 4 } as unknown as Omit<PlaySpec, "id">, {});
    const games = (await t.as(request(t.app).get("/jigsaw/api/jigsaw-users/anna/plays"))).body as { jigsaw: { pictureAt?: number } }[];
    expect(games.map((g) => g.jigsaw.pictureAt)).toEqual([5000]);
  });

  it("is a time or nothing", () => {
    expect([5, 0, -1, 1.5, "5", undefined].map((v) => PictureVersions.kept(v))).toEqual([5, undefined, undefined, undefined, undefined, undefined]);
    expect(PictureVersions.keptOver({}, { name: "a", pictureAt: 3 })).toEqual({ name: "a" });
    expect(PictureVersions.keptOver({ pictureAt: 2 }, { name: "a", pictureAt: 3 })).toEqual({ name: "a", pictureAt: 2 });
  });
});
