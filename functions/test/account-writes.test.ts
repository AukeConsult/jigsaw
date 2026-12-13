import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { Classifier } from "../src/jigsaw/classifier";
import { JigsawSettings, JigsawSpec, UNVERIFIED_PICTURES_MAX } from "../src/models";
import { PUBLISHER, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// Making, changing and deleting a jigsaw, its picture, its pieces and what the AI says of it are for an account that exists: a call that names none would be counted against no limit.

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 7)]);
const body = { name: "Harbour", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [] };

function setup() {
  const jigsaws = memoryJigsaws();
  const images = memoryImages();
  const pieces = memoryPieces();
  const asked: string[] = [];
  const classifier = { classify: async () => (asked.push("asked"), { categories: [], name: "River" }) } as unknown as Classifier;
  const app = createJigsawApp({
    users: memoryUsers("anna", "bo"),
    levels: PUBLISHER,
    jigsaw: jigsaws,
    jigsawImages: images,
    jigsawPieces: pieces,
    plays: memoryPlays(),
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    classifier,
  });
  const call = (method: "get" | "post" | "put" | "delete", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    return as === undefined ? r : r.set("X-Jigsaw-User", as);
  };
  /** a jigsaw as one from before owners is kept: the API makes none */
  const ownerless = () => jigsaws.add(new JigsawSettings(body).stored());
  const stored = async (id: string) => (await jigsaws.list()).find((j) => j.id === id);
  return { call, ownerless, stored, jigsaws, images, asked };
}

/** nobody, an account that is not there, and what is not an id */
const nobody = [undefined, "", "gone", "a b"];

describe("writing a jigsaw", () => {
  it("is refused when the call names no account that exists, and nothing is changed", async () => {
    const { call, ownerless, stored, jigsaws, images, asked } = setup();
    const made = await ownerless();
    for (const who of nobody) {
      const writes = [
        call("post", "/jigsaw", who).send(body),
        call("post", "/jigsaw", who).send({ ...body, ownerUid: "anna" }), // naming an owner is not being one
        call("put", `/jigsaw/${made.id}`, who).send({ ...body, name: "Changed" }),
        call("put", `/jigsaw-image/${made.id}`, who).set("Content-Type", "image/jpeg").send(jpeg),
        call("put", `/jigsaw-pieces/${made.id}`, who).send({ pieces: [] }),
        call("post", `/jigsaw/${made.id}/classify?apply=true`, who),
        call("delete", `/jigsaw/${made.id}/plays`, who),
        call("delete", `/jigsaw/${made.id}`, who),
      ];
      for (const write of writes) {
        const res = await write;
        expect(res.status, `${res.req.method} ${res.req.path} as ${who}`).toBe(403);
        expect(res.body.error).toContain("account");
      }
    }
    expect(await jigsaws.list()).toHaveLength(1);
    expect((await stored(made.id))?.name).toBe("Harbour");
    expect(images.files.size).toBe(0);
    expect(asked).toEqual([]);
  });

  it("is refused for the other spellings of an address too", async () => {
    const { call } = setup();
    expect((await call("post", "/jigsaw/").send(body)).status).toBe(403);
    expect((await call("post", "/Jigsaw").send(body)).status).toBe(403);
  });

  it("takes nothing away from looking", async () => {
    const { call, ownerless } = setup();
    const made = await ownerless();
    await call("get", `/jigsaw/${made.id}`).expect(200);
  });

  it("of a jigsaw from before owners is for any account", async () => {
    const { call, ownerless, stored, images } = setup();
    const made = await ownerless();
    await call("put", `/jigsaw-image/${made.id}`, "bo").set("Content-Type", "image/jpeg").send(jpeg).expect(200);
    expect(images.files.size).toBe(1);
    await call("put", `/jigsaw/${made.id}`, "bo").send({ ...body, name: "Changed" }).expect(200);
    expect((await stored(made.id))?.ownerUid).toBeUndefined(); // not taken over by changing it
    await call("delete", `/jigsaw/${made.id}`, "anna").expect(204);
  });
});

describe("the owner of what an account writes", () => {
  it("is the one who asks, when a new jigsaw names none, so it counts against their limit", async () => {
    const { call } = setup();
    const first = (await call("post", "/jigsaw", "anna").send({ ...body, author: "Somebody else" }).expect(201)).body as JigsawSpec;
    expect(first).toMatchObject({ ownerUid: "anna", author: "Anna" });
    for (let i = 1; i < UNVERIFIED_PICTURES_MAX; i++) await call("post", "/jigsaw", "anna").send(body).expect(201);
    const more = await call("post", "/jigsaw", "anna").send(body);
    expect(more.status).toBe(403);
    expect(more.body.error).toContain(String(UNVERIFIED_PICTURES_MAX));
  });

  it("is kept by a change that names none", async () => {
    const { call, stored } = setup();
    const made = (await call("post", "/jigsaw", "anna").send({ ...body, ownerUid: "anna", visibility: "owner" }).expect(201)).body as JigsawSpec;
    await call("put", `/jigsaw/${made.id}`, "anna").send({ ...body, name: "Changed", visibility: "owner" }).expect(200);
    expect(await stored(made.id)).toMatchObject({ name: "Changed", ownerUid: "anna", author: "Anna" });
    await call("put", `/jigsaw/${made.id}`, "bo").send(body).expect(404); // still private, still not bo's
  });
});
