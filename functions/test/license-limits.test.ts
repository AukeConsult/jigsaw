import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { AccountLimits, JigsawSpec, JigsawUsers, LICENSE_PRIVATE_PICTURES, REASONS, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// What the full license gives: room for 250 pictures that are not on the front page. It makes nothing public: that is an admin's.

describe("the limits of the full license", () => {
  it("has room for 250 pictures that are not public", () => {
    for (const visibility of ["shared", "owner", "hidden"]) {
      expect(AccountLimits.privateError("user", visibility, LICENSE_PRIVATE_PICTURES - 1, true)).toBe("");
      expect(AccountLimits.privateError("user", visibility, LICENSE_PRIVATE_PICTURES, true)).toContain("250");
    }
  });

});

function setup() {
  const users = memoryUsers("holder", "plain");
  const get = users.get.bind(users);
  users.get = async (id) => {
    const found = await get(id);
    // verified (the flag the page is told, so the gate of this test asks nobody for a token); `holder` has paid
    return found ? ({ ...found, protected: true, ...(id === "holder" ? { license: { paymentId: "pi_1", boughtAt: 1 } } : {}) } as typeof found) : found;
  };
  const time = { now: 1_000_000 };
  const jigsaws = memoryJigsaws();
  const addToStore = jigsaws.add.bind(jigsaws);
  jigsaws.add = async (input) => Object.assign(await addToStore(input), { createdAt: time.now }); // made at the time of the test, as the database does
  const app = createJigsawApp({
    users,
    now: () => time.now,
    levels: { of: async () => "user" as UserLevel, forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawExists: async () => true,
    shareSecret: TEST_KEY_SECRET,
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const body = (as: string, visibility: string, more: object = {}) => ({ name: "P", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: as, visibility, ...more });
  const add = (as: string, visibility: string, more: object = {}) => request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", as).send(body(as, visibility, more));
  const save = (id: string, visibility: string) => request(app).put(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", "holder").send(body("holder", visibility));
  const patch = (id: string, visibility: string) => request(app).patch(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", "holder").send({ visibility });
  const offer = async () => (await request(app).get("/jigsaw/api/payments/license").set("X-Jigsaw-User", "holder").expect(200)).body;
  const made = async (visibility: string) => ((await add("holder", visibility).expect(201)).body as JigsawSpec).id;
  const remove = (id: string) => request(app).delete(`/jigsaw/api/jigsaw/${id}`).set("X-Jigsaw-User", "holder").expect(204);
  return { time, add, save, patch, remove, offer, made };
}

describe("the license and the front page", () => {
  it("makes nothing public: a holder is refused as anybody who is no admin, and chooses owner public as anybody with a sign-in", async () => {
    const { add, patch, made } = setup();
    for (const who of ["holder", "plain"]) {
      const refused = await add(who, "everyone");
      expect([refused.status, refused.body.error]).toEqual([403, REASONS.publicByAdmin]);
      await add(who, "shared").expect(201);
    }
    const kept = await made("owner");
    expect((await patch(kept, "everyone")).status).toBe(403);
    await patch(kept, "shared").expect(200);
  });
});
