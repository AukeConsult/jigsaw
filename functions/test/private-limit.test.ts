import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { AccountLimits, JigsawSpec, PRIVATE_PICTURES_MAX, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// A verified account that is no publisher has at most 100 pictures that are not on the front page (owner public, private and hidden together); a publisher and an admin have no limit.

describe("the limit on pictures that are not public", () => {
  it("is only for a user, and only for what is private or hidden", () => {
    for (const visibility of ["shared", "owner", "hidden"]) {
      expect(AccountLimits.privateError("user", visibility, PRIVATE_PICTURES_MAX - 1)).toBe("");
      expect(AccountLimits.privateError("user", visibility, PRIVATE_PICTURES_MAX)).toContain("100");
      expect(AccountLimits.privateError("publisher", visibility, PRIVATE_PICTURES_MAX + 1)).toBe("");
      expect(AccountLimits.privateError("admin", visibility, PRIVATE_PICTURES_MAX + 1)).toBe("");
    }
    expect(AccountLimits.privateError("user", "everyone", PRIVATE_PICTURES_MAX)).toBe("");
    expect(AccountLimits.privateError("user", undefined, PRIVATE_PICTURES_MAX)).toBe("");
  });

  it("is enforced when a picture is made: the one after the last is refused, and deleting one makes room", async () => {
    const levels: Record<string, UserLevel> = { pub: "publisher" };
    const users = memoryUsers("plain", "pub");
    const get = users.get.bind(users);
    users.get = async (id) => {
      const found = await get(id);
      return found ? ({ ...found, protected: true } as typeof found) : found; // verified (the flag the page is told, so the gate of this test asks nobody for a token)
    };
    const jigsaws = memoryJigsaws();
    const app = createJigsawApp({
      users,
      levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
      jigsaw: jigsaws,
      jigsawExists: async () => true,
      shareSecret: TEST_KEY_SECRET,
      jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
      favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
    });
    const add = (as: string, visibility: string, n: number) => request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", as).send({ name: `P${n}`, kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: as, visibility });
    const made: JigsawSpec[] = [];
    for (let i = 0; i < PRIVATE_PICTURES_MAX; i++) made.push((await add("plain", i % 2 ? "hidden" : "owner", i).expect(201)).body as JigsawSpec);
    const refused = await add("plain", "owner", PRIVATE_PICTURES_MAX);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toContain("100");
    await jigsaws.remove(made[0].id);
    await add("plain", "owner", PRIVATE_PICTURES_MAX + 1).expect(201);
    for (let i = 0; i < PRIVATE_PICTURES_MAX + 2; i++) await add("pub", "owner", i).expect(201);
  });
});
