import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { JigsawUsers, REASONS } from "../src/models";
import { TEST_KEY_SECRET, memoryJigsaws, memoryPlays, memoryUsers } from "./memory-plays";

// No alias may be a word of the app's own addresses: `/play/<alias>/…` is to be the account's own page.

describe("an alias and the addresses of the app", () => {
  it("has every first word of an address under /play among the names no account may take", () => {
    const routes = readFileSync(join(__dirname, "../../frontend/src/play/play.routes.ts"), "utf8");
    // the pages of the app are the routes written at the depth of `list`; the deeper ones are under one of them
    const indent = /^( *)\{ path: 'list',/m.exec(routes)![1];
    const words = [...routes.matchAll(new RegExp(`^${indent}(?:\\{ path: |\\{\\r?\\n${indent}  path: )'([^'/:]+)`, "gm"))].map((m) => m[1]);
    expect(words).toContain("list");
    expect(words).toContain("mine");
    expect(words).toContain("info");
    expect(words.filter((w) => !JigsawUsers.PAGE_NAMES.includes(w))).toEqual([]);
    expect(JigsawUsers.PAGE_NAMES.filter((w) => !words.includes(w))).toEqual([]);
  });

  it("counts a page and a slash as a clash, in any capitals, and nothing else", () => {
    for (const alias of ["mine", " Info ", "PACKAGES", "a/b", "a\\b"]) expect(JigsawUsers.clashes(alias), alias).toBe(true);
    for (const alias of ["karin", "minee", "info-1", "my list"]) expect(JigsawUsers.clashes(alias), alias).toBe(false);
  });

  it("makes another alias from a name that is a page", () => {
    expect(JigsawUsers.usernameFrom("Mine", "")).toBe("mine-1");
    expect(JigsawUsers.usernameFrom("Mine", "2")).toBe("mine-2");
    expect(JigsawUsers.usernameFrom("Karin", "")).toBe("karin");
  });

  it("is refused by the service as taken, for a new account and a new alias; what an account is called already stays", async () => {
    const users = memoryUsers("ann", "info");
    const app = createJigsawApp({ users, plays: memoryPlays(), jigsaw: memoryJigsaws(), shareSecret: TEST_KEY_SECRET });
    const made = await request(app).post("/jigsaw/api/jigsaw-users").send({ username: "Mine", name: "Mine", language: "en" });
    expect([made.status, made.body.error]).toEqual([409, REASONS.aliasTaken]);
    const renamed = await request(app).put("/jigsaw/api/jigsaw-users/ann").set("X-Jigsaw-User", "ann").send({ username: "rounds" });
    expect([renamed.status, renamed.body.error]).toEqual([409, REASONS.aliasTaken]);
    // an account that had such a name before the rule can still save the rest, also with its alias sent along
    const own = (await users.get("info"))!.username;
    await request(app).put("/jigsaw/api/jigsaw-users/info").set("X-Jigsaw-User", "info").send({ username: own, name: "Still me" }).expect(200);
  });
});
