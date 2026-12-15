import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { summarized, type JigsawStore } from "../src/common/jigsaw-list";
import { createJigsawApp } from "../src/jigsaw/app";
import { firestoreJigsawSearch, type SearchCollectionLike } from "../src/jigsaw/jigsaw-search";
import { SummaryParts, summaryTrigger, type SummaryStore } from "../src/jigsaw/summaries";
import { SUMMARY_FIELDS } from "../src/models";
import type { JigsawSpec } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryPlays, memoryUsers, noTiles, PUBLISHER } from "./memory-plays";

// The rules of the summaries. The parts themselves are tried on the real Firestore (`test-emulator/summaries.emulator.test.ts`).

const doc = { name: "Pier", ownerUid: "u1", width: 800, height: 600, gridSize: 50, createdAt: 3 };

describe("what is kept of a jigsaw in a summary", () => {
  it("has the fields of a summary and no other, never what is placed on the board", () => {
    expect(SummaryParts.entry({ ...doc, placed: [{ x: 1 }], description: undefined, somethingElse: 1 })).toEqual(doc);
    expect(SUMMARY_FIELDS).not.toContain("placed");
  });

  it("puts a jigsaw in the same part every time, and spreads the ids over all the parts", () => {
    expect(SummaryParts.of("abc")).toBe(SummaryParts.of("abc"));
    const used = new Set(Array.from({ length: 4000 }, (_, i) => SummaryParts.of(`jigsaw-${i}`)));
    expect(used.size).toBe(SummaryParts.COUNT);
    for (const name of used) expect(name).toMatch(/^part-\d{3}$/);
  });

  it("is changed by making, deleting and changing a field of the summary, not by moving what is on the board", () => {
    expect(SummaryParts.changed(undefined, doc)).toBe(true);
    expect(SummaryParts.changed(doc, undefined)).toBe(true);
    expect(SummaryParts.changed(doc, { ...doc, name: "Lake" })).toBe(true);
    const { name: _name, ...nameless } = doc;
    expect(SummaryParts.changed(doc, nameless)).toBe(true);
    expect(SummaryParts.changed({ ...doc, placed: [] }, { ...doc, placed: [{ x: 1 }] })).toBe(false);
    expect(SummaryParts.changed(undefined, undefined)).toBe(false);
  });
});

describe("the trigger", () => {
  const written = (before?: Record<string, unknown>, after?: Record<string, unknown>) => ({ params: { id: "a" }, data: { before: { data: () => before }, after: { data: () => after } } });

  it("puts the summary right when the write changes it", async () => {
    const refresh = vi.fn(async (_id: string) => {});
    const run = summaryTrigger({ refresh });
    await run(written({ ...doc, placed: [] }, { ...doc, placed: [{ x: 1 }] }));
    expect(refresh).not.toHaveBeenCalled();
    await run(written(doc, { ...doc, visibility: "owner" }));
    await run(written(doc, undefined));
    expect(refresh.mock.calls).toEqual([["a"], ["a"]]);
  });

  it("fails when the summary could not be written, so that it is run again", async () => {
    const run = summaryTrigger({ refresh: async () => Promise.reject(new Error("busy")) });
    await expect(run(written(undefined, doc))).rejects.toThrow("busy");
  });
});

describe("a store of jigsaws whose summaries are kept", () => {
  const store = (found: boolean): JigsawStore => ({
    list: async () => [],
    add: async (input) => ({ ...input, id: "new", createdAt: 1 }) as JigsawSpec,
    update: async (id, input) => (found ? ({ ...input, id, createdAt: 1 }) as JigsawSpec : null),
    patch: async () => found,
    remove: async () => found,
  });
  const input = {} as never;
  const change = { set: { name: "x" }, remove: [] };

  it("puts the summary right after every write, and only after one that was made", async () => {
    const refreshed: string[] = [];
    const kept = summarized(store(true), async (id) => void refreshed.push(id));
    await kept.add(input);
    await kept.update("a", input);
    await kept.patch!("b", change);
    await kept.remove("c");
    expect(refreshed).toEqual(["new", "a", "b", "c"]);
    const none = summarized(store(false), async (id) => void refreshed.push(id));
    await none.update("a", input);
    await none.patch!("b", change);
    await none.remove("c");
    expect(refreshed).toHaveLength(4);
  });

  it("saves the jigsaw also when the summary could not be written (the trigger does it)", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const kept = summarized(store(true), async () => Promise.reject(new Error("busy")));
    expect((await kept.add(input)).id).toBe("new");
    expect(await kept.remove("a")).toBe(true);
    expect(logged).toHaveBeenCalledTimes(2);
    logged.mockRestore();
  });

  it("is what the API writes through: the summary is right when a save is answered", async () => {
    const refreshed: string[] = [];
    const summaries = { refresh: async (id: string) => void refreshed.push(id), read: async () => null } as unknown as SummaryStore;
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, plays: memoryPlays(), users: memoryUsers("u1"), jigsaw: store(true), summaries });
    const body = { name: "x", width: 100, height: 100, gridSize: 50, gridVisible: false, placed: [], visibility: "owner" };
    const made = await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "u1").send(body);
    expect(made.status).toBe(201);
    expect(refreshed).toEqual(["new"]);
  });
});

describe("what the search reads", () => {
  const answer = (...ids: string[]) => ({ docs: ids.map((id, i) => ({ id, data: () => ({ ...doc, createdAt: i + 1 }) })) });
  const jigsaws = (asked: string[]) => (): SearchCollectionLike => ({
    select: () => ({ get: async () => (asked.push("all"), answer("from-the-jigsaws")) }),
    where: () => ({ limit: () => ({ select: () => ({ get: async () => answer() }) }) }),
  });

  it("is the summaries, the newest first, and no jigsaw, when they have been made", async () => {
    const asked: string[] = [];
    const search = firestoreJigsawSearch("jigsaw", jigsaws(asked), undefined, { read: async () => answer("older", "newer") });
    expect((await search.load()).map((j) => j.id)).toEqual(["newer", "older"]);
    expect(asked).toEqual([]);
  });

  it("is the jigsaws themselves until then", async () => {
    const asked: string[] = [];
    const search = firestoreJigsawSearch("jigsaw", jigsaws(asked), undefined, { read: async () => null });
    expect((await search.load()).map((j) => j.id)).toEqual(["from-the-jigsaws"]);
    expect(asked).toEqual(["all"]);
  });
});
