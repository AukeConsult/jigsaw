import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { PublicIds } from "../src/jigsaw/public-ids";
import { PUBLISHER, TEST_KEY_SECRET, memoryJigsaws, memoryPlays, memoryUsers, standIn } from "./memory-plays";

// No answer says another account's id (`public-ids.ts`): for an account that needs no login the id is all it takes to act as it.

const ids = new PublicIds(TEST_KEY_SECRET);

describe("the stand-in for an account's id", () => {
  it("is the same for the same account, another for another, says nothing of the id, and is turned back by the server", async () => {
    const one = await standIn("anna");
    expect(await standIn("anna")).toBe(one);
    expect(await standIn("annb")).not.toBe(one);
    expect(one).toMatch(/^p\.[A-Za-z0-9_-]+$/);
    expect(one).not.toContain("anna");
    expect(one.length).toBeLessThanOrEqual(60); // the longest a filter takes
    expect(await ids.idOf(one)).toBe("anna");
    expect(await ids.idOf("anna")).toBe("anna");
    const made = one.slice(0, -2) + (one.endsWith("AA") ? "BB" : "AA");
    expect(await ids.idOf(made)).toBe(made); // one that was made up stands for nobody
  });

  it("is what somebody else is told, and it does nothing as that account", async () => {
    const jigsaws = memoryJigsaws();
    const app = createJigsawApp({ viewKeySecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsaw: jigsaws, users: memoryUsers("anna", "bo"), plays: memoryPlays() });
    const call = (method: "get" | "post" | "delete", path: string, as?: string) => {
      const r = request(app)[method](`/jigsaw/api${path}`);
      return as ? r.set("X-Jigsaw-User", as) : r;
    };
    const made = (await call("post", "/jigsaw", "anna").send({ name: "Harbour", width: 200, height: 150, gridSize: 50, gridVisible: false, placed: [], ownerUid: "anna" })).body;
    expect(made.ownerUid).toBe("anna"); // one's own
    const told = (await call("get", `/jigsaw/${made.id}`, "bo")).body.ownerUid as string;
    expect(told).toBe(await standIn("anna"));
    expect((await call("get", `/jigsaw/${made.id}`)).body.ownerUid).toBe(told);
    expect((await call("delete", `/jigsaw/${made.id}`, told)).status).toBe(403); // it is nobody's id
    expect((await call("get", `/jigsaw-users?ids=${told}`)).body).toMatchObject([{ id: told, name: "Anna" }]); // the name is found, under what was asked for
  });
});
