import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { AccountLimits, JigsawSpec, JigsawUsers, LICENSE_PRIVATE_PICTURES, LICENSE_PUBLISH_EVERY_MS, REASONS, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// What the full license gives: room for 250 pictures that are not public, and one picture a day made public (24 hours from the last, not a calendar day).

const DAY = LICENSE_PUBLISH_EVERY_MS;

describe("the limits of the full license", () => {
  it("has room for 250 pictures that are not public", () => {
    for (const visibility of ["owner", "hidden"]) {
      expect(AccountLimits.privateError("user", visibility, LICENSE_PRIVATE_PICTURES - 1, true)).toBe("");
      expect(AccountLimits.privateError("user", visibility, LICENSE_PRIVATE_PICTURES, true)).toContain("250");
    }
  });

  it("is a turn that is free again after 24 hours", () => {
    expect(DAY).toBe(24 * 60 * 60 * 1000);
    expect(AccountLimits.publishAgainAt(undefined, 5)).toBeNull();
    expect(AccountLimits.publishAgainAt(1000, 1000)).toBe(1000 + DAY);
    expect(AccountLimits.publishAgainAt(1000, 999 + DAY)).toBe(1000 + DAY);
    expect(AccountLimits.publishAgainAt(1000, 1000 + DAY)).toBeNull();
  });

  it("is not told to the page with the account", () => {
    const user = { id: "u", username: "u", name: "U", language: "en", createdAt: 1, publishedAt: 5 };
    expect(JigsawUsers.publicOf(user, "u")).not.toHaveProperty("publishedAt");
    expect(JigsawUsers.ownerView(user)).not.toHaveProperty("publishedAt");
    expect(JigsawUsers.fromStored("u", user).publishedAt).toBe(5);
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

describe("making a picture public with the license", () => {
  it("is one a day, also by a change, and saving one that is public already does not count", async () => {
    const { time, add, save, patch, offer, made } = setup();
    expect(await offer()).not.toHaveProperty("publishAgainAt");
    const first = await made("everyone");
    expect((await offer()).publishAgainAt).toBe(time.now + DAY);
    const kept = await made("owner");
    const second = await add("holder", "everyone");
    expect([second.status, second.body.error]).toEqual([403, REASONS.publishWait]);
    expect((await patch(kept, "everyone")).status).toBe(403);
    expect((await save(kept, "everyone")).status).toBe(403);
    await save(first, "everyone").expect(200); // public already
    await patch(first, "owner").expect(200); // and taking it off the home page gives no new turn
    expect((await patch(first, "everyone")).status).toBe(403);
    time.now += DAY;
    await patch(kept, "everyone").expect(200);
    expect((await save(first, "everyone")).status).toBe(403);
  });

  it("gives the turn back when the save does not happen", async () => {
    const { add, offer } = setup();
    await add("holder", "everyone", { width: -1 }).expect(400);
    expect(await offer()).not.toHaveProperty("publishAgainAt");
    await add("holder", "everyone").expect(201);
  });

  it("gives the turn back when the new picture is taken away before its file arrived, and not for one that was there before", async () => {
    const { time, patch, remove, offer, made } = setup();
    const failed = await made("everyone");
    await remove(failed);
    expect(await offer()).not.toHaveProperty("publishAgainAt");
    const older = await made("owner");
    time.now += 1000;
    await patch(older, "everyone").expect(200);
    await remove(older); // made before the turn was taken: deleting it gives none back
    expect((await offer()).publishAgainAt).toBe(time.now + DAY);
  });

  it("is not for an account without the license, nor for a picture of a package", async () => {
    const { add, offer } = setup();
    const plain = await add("plain", "everyone");
    expect(plain.status).toBe(403);
    expect(plain.body.error).toMatch(/publisher/);
    expect((await add("holder", "everyone", { packageId: "pack-1" })).status).toBe(403);
    expect(await offer()).not.toHaveProperty("publishAgainAt"); // no turn was used
  });
});
