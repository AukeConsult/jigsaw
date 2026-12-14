import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { firestoreJigsawSearch, type JigsawSearchStore, type SearchCollectionLike } from "../src/jigsaw/jigsaw-search";
import { JigsawIndex, JigsawSearch, NO_OWNER, SEARCH_MAX_READ, SEARCH_MAX_TEXT, SEARCH_PAGE, SUMMARY_FIELDS } from "../src/models";
import type { JigsawQuery, JigsawSpec, JigsawSummary } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryPlays, memoryUsers, noTiles, PUBLISHER, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

/** a jigsaw of these pieces (a grid of 50, so 800 × 600 is 16 × 12 = 192 pieces) */
const jigsaw = (id: string, over: Partial<JigsawSpec> = {}): JigsawSpec => ({ id, name: id, width: 800, height: 600, gridSize: 50, gridVisible: false, placed: [], createdAt: 1, ...over });
const summary = (j: JigsawSpec): JigsawSummary => JigsawIndex.summaryOf(j.id, j as unknown as Record<string, unknown>);
const query = (over: Partial<JigsawQuery> = {}): JigsawQuery => ({ sort: "new", limit: 36, page: 1, ...over });
const ids = (list: { id: string }[]) => list.map((j) => j.id);

describe("what a jigsaw is matched by", () => {
  it("is the difficulty of its snap range, nearest of the three, and the default when it says nothing", () => {
    expect(JigsawIndex.levelOf(10)).toBe("hard");
    expect(JigsawIndex.levelOf(25)).toBe("medium");
    expect(JigsawIndex.levelOf(40)).toBe("easy");
    expect(JigsawIndex.levelOf(18)).toBe("medium"); // nearest
    expect(JigsawIndex.levelOf(0)).toBe("hard");
    expect(JigsawIndex.levelOf(undefined)).toBe("medium"); // the default
  });

  it("is the size class of the number of pieces: up to 48, 150, 352, and more", () => {
    expect([1, 48, 49, 150, 151, 352, 353, 1000].map(JigsawIndex.sizeClassOf)).toEqual(["small", "small", "medium", "medium", "large", "large", "huge", "huge"]);
  });

  it("is the categories and the category of each sub-category, once each", () => {
    expect(JigsawIndex.tagsOf(["nature/forest", "family"])).toEqual(["family", "nature", "nature/forest"]);
    expect(JigsawIndex.tagsOf(["nature", "nature/forest"])).toEqual(["nature", "nature/forest"]);
    expect(JigsawIndex.tagsOf(undefined)).toEqual([]);
  });

  it("is worked out from the jigsaw: its tags, and the difficulty and size it is found by (nothing of it is kept in the document)", () => {
    expect(JigsawIndex.of(jigsaw("a", { snapPercent: 40, categories: ["nature/forest"] }))).toEqual({ tags: ["nature", "nature/forest"] });
    expect([JigsawIndex.levelsOf(jigsaw("a", { snapPercent: 40 })), JigsawIndex.sizeClassesOf(jigsaw("a", { snapPercent: 40 }))]).toEqual([["easy"], ["large"]]);
    expect(JigsawIndex.of(jigsaw("b", { width: 200, height: 100 }))).toEqual({}); // no tags when it is in no category
    expect([JigsawIndex.levelsOf(jigsaw("b")), JigsawIndex.sizeClassesOf(jigsaw("b", { width: 200, height: 100 }))]).toEqual([["medium"], ["small"]]);
  });

  it("is a summary of a stored document without the pieces, the objects and the details of the picture", () => {
    const doc = { name: "x", width: 800, height: 600, gridSize: 50, placed: [], description: "long", pictureName: "a.jpg", lineColor: "#ff0000", categories: ["art"], createdAt: 5, tags: ["art"], listed: true };
    const s = JigsawIndex.summaryOf("id1", doc) as unknown as Record<string, unknown>;
    expect(s).toMatchObject({ id: "id1", name: "x", categories: ["art"], createdAt: 5 });
    for (const left of ["placed", "pictureName", "lineColor", "tags", "listed"]) expect(left in s).toBe(false);
    expect(s.description).toBe("long"); // read, so that words in it can be looked for
  });
});

describe("the parameters of a search", () => {
  const ok = (raw: Record<string, unknown>) => (JigsawSearch.parse(raw) as { query: JigsawQuery }).query;
  const bad = (raw: Record<string, unknown>) => (JigsawSearch.parse(raw) as { error: string }).error;

  it("have a default: the newest, one page", () => {
    expect(ok({})).toEqual({ sort: "new", limit: SEARCH_PAGE, page: 1 });
    expect(ok({ favorites: "true" })).toMatchObject({ favorites: true });
    expect(ok({ favorites: "1" })).toMatchObject({ favorites: true });
    expect("favorites" in ok({})).toBe(false);
    expect(ok({ languages: "nb,en", sizes: "small" })).not.toHaveProperty("languages"); // pictures are not looked for by language
    expect(ok({ categories: "", sizes: "", text: "  " })).toEqual({ sort: "new", limit: SEARCH_PAGE, page: 1 }); // an empty field says nothing
  });

  it("are read when they are right: lists written with commas, and a text", () => {
    expect(ok({ categories: "nature,nature/forest", sizes: "large,huge", difficulties: "easy", owners: "u1,u2", text: "  the   harbour ", sort: "name", limit: "10", page: "2" })).toEqual({
      categories: ["nature", "nature/forest"], sizes: ["large", "huge"], difficulties: ["easy"], owners: ["u1", "u2"], text: "the harbour", sort: "name", limit: 10, page: 2,
    });
  });

  it("are refused when they are not a category, a size, a difficulty, a user, a text of the right length, a sort or a whole number", () => {
    expect(bad({ categories: "nature,boats" })).toMatch(/"boats" is not allowed in categories/);
    expect(bad({ categories: "family,travel,nature,animals,flowers,food,art" })).toMatch(/At most 6/);
    expect(bad({ sizes: "small,tiny" })).toMatch(/"tiny" is not allowed in sizes/);
    expect(bad({ favorites: "yes" })).toMatch(/favorites must be true/);
    expect(bad({ difficulties: "insane" })).toMatch(/is not allowed in difficulties/);
    expect(bad({ owners: "u1,a/b" })).toMatch(/is not allowed in owners/);
    expect(bad({ owners: "u1,~other" })).toMatch(/is not allowed in owners/);
    expect(ok({ owners: "u1,~none" })).toMatchObject({ owners: ["u1", "~none"] }); // "no owner" is one that can be asked for
    expect(bad({ owners: "u1,,u2" })).toMatch(/is not allowed in owners/);
    expect(bad({ owners: Array.from({ length: 11 }, (_, i) => `u${i}`).join(",") })).toMatch(/At most 10/);
    expect(ok({ owners: "u1,u1", sizes: "small,small" })).toMatchObject({ owners: ["u1"], sizes: ["small"] }); // once each
    expect(bad({ text: "x".repeat(SEARCH_MAX_TEXT + 1) })).toMatch(/text can be at most/);
    expect(bad({ sort: "random" })).toMatch(/sort must be/);
    expect(bad({ limit: "0" })).toMatch(/limit must be/);
    expect(bad({ limit: "101" })).toMatch(/limit must be/);
    expect(bad({ page: "1.5" })).toMatch(/page must be/);
    expect(bad({ sizes: ["small", "large"] })).toMatch(/must be text/);
  });

});

describe("matching and paging what came back", () => {
  const items = [
    summary(jigsaw("old-big", { createdAt: 1, name: "Zebra", categories: ["animals"], snapPercent: 10, width: 1000, height: 800 })),
    summary(jigsaw("mid", { createdAt: 2, name: "Apple", categories: ["nature/forest", "family"], ownerUid: "u1" })),
    summary(jigsaw("new-small", { createdAt: 3, name: "Mango", width: 200, height: 150, snapPercent: 40, ownerUid: "u2" })),
  ];

  it("matches any of each list, and every list together: categories, sizes, difficulties and owners", () => {
    const found = (q: Partial<JigsawQuery>) => ids(items.filter((j) => JigsawSearch.matches(j, query(q))));
    expect(found({})).toEqual(["old-big", "mid", "new-small"]);
    expect(found({ categories: ["nature"] })).toEqual(["mid"]); // a category is every jigsaw in it, also in a sub-category
    expect(found({ categories: ["nature/forest"] })).toEqual(["mid"]);
    expect(found({ categories: ["nature/mountains"] })).toEqual([]);
    expect(found({ categories: ["animals", "family"] })).toEqual(["old-big", "mid"]); // any of them
    expect(found({ sizes: ["small"] })).toEqual(["new-small"]);
    expect(found({ sizes: ["small", "large"] })).toEqual(["old-big", "mid", "new-small"]);
    expect(found({ difficulties: ["hard"] })).toEqual(["old-big"]);
    expect(found({ difficulties: ["hard", "easy"] })).toEqual(["old-big", "new-small"]);
    expect(found({ owners: ["u2"] })).toEqual(["new-small"]);
    expect(found({ owners: ["u1", "u2"] })).toEqual(["mid", "new-small"]);
    expect(found({ categories: ["family"], difficulties: ["medium"], owners: ["u1"] })).toEqual(["mid"]); // every list
    expect(found({ categories: ["family"], owners: ["u2"] })).toEqual([]);
    expect(found({ owners: [NO_OWNER] })).toEqual(["old-big"]); // no owner: from before owners
  });

  it("matches the kind: ready jigsaws, pictures or both, and a document that says nothing is a ready jigsaw", () => {
    const entries = [...items, summary(jigsaw("a-picture", { createdAt: 5, name: "Photo", kind: "picture", gridSize: 0 }))];
    const found = (q: Partial<JigsawQuery>) => ids(entries.filter((j) => JigsawSearch.matches(j, query(q))));
    expect(found({ kinds: ["picture"] })).toEqual(["a-picture"]);
    expect(found({ kinds: ["jigsaw"] })).toEqual(["old-big", "mid", "new-small"]);
    expect(found({ kinds: ["jigsaw", "picture"] })).toEqual(["old-big", "mid", "new-small", "a-picture"]); // both
    expect(found({})).toHaveLength(4); // none: all
    expect(found({ kinds: ["picture"], sizes: ["small"] })).toEqual(["a-picture"]); // a picture is found by every size
    expect(JigsawSearch.facets(entries, query({ kinds: ["picture"] })).kinds).toEqual({ jigsaw: 3, picture: 1 }); // the kinds are counted with their own list left out
    expect(JigsawSearch.parse({ kinds: "picture,jigsaw" })).toEqual({ query: expect.objectContaining({ kinds: ["picture", "jigsaw"] }) });
    expect(JigsawSearch.parse({ kinds: "book" })).toEqual({ error: '"book" is not allowed in kinds.' });
  });

  it("matches words of the name, the author or the description, in any order and case, a part of a word being enough, and every word having to be there", () => {
    const named = [summary(jigsaw("a", { name: "Harbour at dawn", author: "Karin Auke", description: "Taken on a cold morning" })), summary(jigsaw("b", { name: "Mountain", author: "Leif" }))];
    const found = (text: string) => ids(named.filter((j) => JigsawSearch.matches(j, query({ text }))));
    expect(found("harbour")).toEqual(["a"]);
    expect(found("DAWN HARB")).toEqual(["a"]); // any order, any case, a part of a word
    expect(found("karin")).toEqual(["a"]); // the author
    expect(found("mount leif")).toEqual(["b"]);
    expect(found("harbour leif")).toEqual([]); // every word
    expect(found("cold morning")).toEqual(["a"]); // the description
    expect(found("morn mountain")).toEqual([]); // the words of different jigsaws
    expect(found("")).toEqual(["a", "b"]);
    expect(JigsawSearch.hasWords({ name: "x" }, undefined)).toBe(true);
  });

  it("puts them in order, and gives a page with how many there are in all", () => {
    expect(ids(JigsawSearch.page(items, query()).items)).toEqual(["new-small", "mid", "old-big"]); // the newest first
    expect(ids(JigsawSearch.page(items, query({ sort: "name" })).items)).toEqual(["mid", "new-small", "old-big"]);
    const first = JigsawSearch.page(items, query({ limit: 2 }));
    expect([ids(first.items), first.total, first.hasMore]).toEqual([["new-small", "mid"], 3, true]);
    const second = JigsawSearch.page(items, query({ limit: 2, page: 2 }));
    expect([ids(second.items), second.total, second.hasMore]).toEqual([["old-big"], 3, false]);
    expect(JigsawSearch.page(items, query({ page: 9 })).items).toEqual([]);
  });
});

describe("the counts of a filter", () => {
  const items = [
    summary(jigsaw("a", { author: "Karin", ownerUid: "u1", categories: ["nature/forest"], snapPercent: 10, language: "nb" })),
    summary(jigsaw("b", { author: "Karin", ownerUid: "u1", categories: ["nature"], snapPercent: 40 })),
    summary(jigsaw("c", { author: "Leif", ownerUid: "u2", categories: ["family"], width: 200, height: 150 })),
  ];

  it("counts each choice over everything, and what matches, when nothing is chosen", () => {
    const f = JigsawSearch.facets(items, query());
    expect(f.total).toBe(3);
    expect(f.categories).toEqual({ nature: 2, "nature/forest": 1, family: 1 }); // a category counts its sub-categories
    expect(f.sizes).toEqual({ large: 2, small: 1 });
    expect(f.difficulties).toEqual({ hard: 1, easy: 1, medium: 1 });
    expect(f.owners).toEqual([{ id: "u1", name: "Karin", count: 2 }, { id: "u2", name: "Leif", count: 1 }]);
    // everything adds up: the sizes, the difficulties and the owners (those with no owner too) each come to all the jigsaws
    const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);
    expect([sum(f.sizes), sum(f.difficulties), f.owners.reduce((a, o) => a + o.count, 0)]).toEqual([f.total, f.total, f.total]);
    const withNone = JigsawSearch.facets([...items, summary(jigsaw("old", { createdAt: 0 }))], query());
    expect(withNone.owners.at(-1)).toEqual({ id: NO_OWNER, name: "", count: 1 }); // from before owners: counted, last
    expect(withNone.owners.reduce((a, o) => a + o.count, 0)).toBe(withNone.total);
  });

  it("counts a list with the rest of the filter kept and that list left out, so a tick shows what ticking one more gives", () => {
    const f = JigsawSearch.facets(items, query({ categories: ["nature"], owners: ["u1"] }));
    expect(f.total).toBe(2);
    expect(f.categories).toEqual({ nature: 2, "nature/forest": 1 }); // owner kept, category left out: u1's jigsaws
    expect(f.owners).toEqual([{ id: "u1", name: "Karin", count: 2 }]); // category kept, owner left out: only Karin's are in nature
    expect(f.sizes).toEqual({ large: 2 }); // both lists kept
  });

  it("keeps the text in every count, and has nothing for a choice that no jigsaw has", () => {
    const f = JigsawSearch.facets(items, query({ text: "karin" }));
    expect(f.total).toBe(2);
    expect(f.owners).toEqual([{ id: "u1", name: "Karin", count: 2 }]);
    expect("family" in f.categories).toBe(false);
    expect(JigsawSearch.facets([], query())).toEqual({ total: 0, kinds: {}, categories: {}, locations: {}, sizes: {}, difficulties: {}, motives: {}, owners: [] });
  });
});

describe("the search in Firestore", () => {
  type Ask = { kind: "newest" | "owner"; owner?: string; limit: number; select: string[] };
  /** a fake collection that remembers what it was asked, and answers when the test lets it (so that the questions can be seen to be in flight at the same time) */
  function fakeCollection(answers: Record<string, { id: string; data(): unknown }[]>) {
    const asked: Ask[] = [];
    const waiting: (() => void)[] = [];
    let held = false;
    const answer = (key: string) => ({ docs: answers[key] ?? [] });
    const ask = (kind: Ask["kind"], owner?: string) => ({
      limit: (limit: number) => ({
        select: (...select: string[]) => ({
          get: () => {
            asked.push({ kind, owner, limit, select });
            const key = owner ?? "newest";
            return held ? new Promise<ReturnType<typeof answer>>((resolve) => waiting.push(() => resolve(answer(key)))) : Promise.resolve(answer(key));
          },
        }),
      }),
    });
    const collection: SearchCollectionLike & { filters: string[] } = {
      filters: [],
      orderBy: (field, direction) => {
        collection.filters.push(`orderBy ${field} ${direction}`);
        return ask("newest");
      },
      where: (field, op, value) => {
        collection.filters.push(`where ${field} ${op} ${value}`);
        return ask("owner", value);
      },
    };
    return { collection, asked, waiting, hold: () => (held = true), release: () => waiting.splice(0).forEach((r) => r()) };
  }
  const doc = (id: string, createdAt: number, over: object = {}) => ({ id, data: () => ({ name: id, width: 800, height: 600, gridSize: 50, createdAt, ...over }) });

  const who = (...ids: string[]) => async () => ids;

  it("asks one question while there are fewer jigsaws than the limit, only the fields of a summary, and does not even ask who the owners are", async () => {
    const { collection, asked } = fakeCollection({ newest: [doc("b", 3), doc("a", 2)] });
    let named = 0;
    const found = await firestoreJigsawSearch("jigsaw", () => collection).load(async () => (named++, ["u1", "u2"]), 500);
    expect(found.map((j) => j.id)).toEqual(["b", "a"]);
    expect(asked.map((a) => [a.kind, a.limit])).toEqual([["newest", 500]]);
    expect(named).toBe(0);
    expect(asked[0].select).toEqual([...SUMMARY_FIELDS]);
    expect(asked[0].select).not.toContain("placed");
  });

  it("asks for each owner's too when the newest are as many as the limit, and gives each summary once, the newest first", async () => {
    const { collection, asked } = fakeCollection({ newest: [doc("b", 3), doc("a", 2)], u1: [doc("a", 2), doc("old", 1)], u2: [doc("c", 5, { ownerUid: "u2" })] });
    const found = await firestoreJigsawSearch("jigsaw", () => collection).load(who("u1", "u2"), 2);
    expect(found.map((j) => j.id)).toEqual(["c", "b", "a", "old"]); // a is in two answers and is there once
    expect(asked.map((a) => [a.kind, a.owner ?? "", a.limit])).toEqual([["newest", "", 2], ["owner", "u1", 2], ["owner", "u2", 2]]);
    for (const a of asked) expect(a.select).toEqual([...SUMMARY_FIELDS]);
    // an order only on its own, and an equality only on its own: neither needs a composite index
    expect(collection.filters).toEqual(["orderBy createdAt desc", "where ownerUid == u1", "where ownerUid == u2"]);
    expect(found.find((j) => j.id === "c")).toMatchObject({ ownerUid: "u2", createdAt: 5 });
  });

  it("asks for the owners all at the same time, none before the one before is answered", async () => {
    const { collection, waiting, hold, release } = fakeCollection({ newest: [doc("a", 1)] });
    hold();
    const loading = firestoreJigsawSearch("jigsaw", () => collection).load(who("u1", "u2", "u3"), 1);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(waiting).toHaveLength(1); // the newest first: it says whether more is needed
    release();
    await settle();
    expect(waiting).toHaveLength(3); // the three owners: all asked, none answered yet
    release();
    expect((await loading).map((j) => j.id)).toEqual(["a"]);
  });

  it("asks only for one owner's when only that owner is looked at", async () => {
    const { collection, asked } = fakeCollection({ newest: [doc("b", 3)], u1: [doc("a", 2)] });
    const search = firestoreJigsawSearch("jigsaw", () => collection);
    expect((await search.ofOwner("u1", 500)).map((j) => j.id)).toEqual(["a"]);
    await search.ofOwner("u1", 500); // kept
    expect(asked.map((a) => [a.kind, a.owner, a.limit])).toEqual([["owner", "u1", 500]]);
  });

  it("keeps what it read for a few seconds, reads again after that or when told to forget, and does not keep a read that failed", async () => {
    let time = 1000;
    const { collection, asked } = fakeCollection({ newest: [doc("a", 1)] });
    const search = firestoreJigsawSearch("jigsaw", () => collection, () => time);
    await search.load(who("u1"), 500);
    await search.load(who("u1"), 500);
    expect(asked).toHaveLength(1); // once
    time += 11_000;
    await search.load(who("u1"), 500);
    expect(asked).toHaveLength(2); // a few seconds later: read again
    await search.load(who("u1"), 500);
    expect(asked).toHaveLength(2);
    search.forget();
    await search.load(who("u1"), 500);
    expect(asked).toHaveLength(3);
    let failing = true;
    const broken: SearchCollectionLike = {
      orderBy: () => ({ limit: () => ({ select: () => ({ get: () => (failing ? Promise.reject(new Error("down")) : Promise.resolve({ docs: [] })) }) }) }),
      where: () => ({ limit: () => ({ select: () => ({ get: () => Promise.resolve({ docs: [] }) }) }) }),
    };
    const unlucky = firestoreJigsawSearch("jigsaw", () => broken, () => time);
    await expect(unlucky.load(who(), 500)).rejects.toThrow("down");
    failing = false;
    await expect(unlucky.load(who(), 500)).resolves.toEqual([]);
  });
});

/** the calls of the account that makes the jigsaws: writing one needs an account */
const u1 = (app: Parameters<typeof request>[0]) => request.agent(app).set("X-Jigsaw-User", "u1");

describe("the route", () => {
  /** the search store of a small fake: what Firestore gives (the newest, and the jigsaws of each owner, each once, the newest first, at most the limit of each) */
  function fakeSearch(all: JigsawSpec[], calls: { owners: string[]; limit: number }[] = [], forgot: number[] = []): JigsawSearchStore {
    const newest = (list: JigsawSpec[], limit: number) => [...list].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    return {
      async load(who, limit) {
        const owners = await who();
        calls.push({ owners: [...owners], limit });
        const found = new Map<string, JigsawSpec>();
        for (const j of [...newest(all, limit), ...owners.flatMap((o) => newest(all.filter((x) => x.ownerUid === o), limit))]) found.set(j.id, j);
        return newest([...found.values()], Infinity).map(summary);
      },
      async ofOwner(owner, limit) {
        return newest(all.filter((x) => x.ownerUid === owner), limit).map(summary);
      },
      forget() {
        forgot.push(1);
      },
    };
  }
  /** asks the home page (there are no other tiles: only the pictures) or, with "/facets", the counts; the answer of the home page is given with its pictures as `items` */
  const get = async (app: ReturnType<typeof createJigsawApp>, qs: string, me?: string) => {
    const counts = qs.startsWith("/facets");
    const r = request(app).get(`/jigsaw/api/jigsaw-search${counts ? qs : `/home${qs}`}`);
    const res = await (me ? r.set("X-Jigsaw-User", me) : r);
    if (!counts && res.status === 200) res.body = { ...res.body, items: (res.body.entries as { picture: JigsawSummary }[]).map((entry) => entry.picture) };
    return res;
  };
  const all = [
    jigsaw("forest", { createdAt: 3, categories: ["nature/forest"], ownerUid: "u1", snapPercent: 10 }),
    jigsaw("family", { createdAt: 2, categories: ["family"], ownerUid: "u2", width: 200, height: 150 }),
    jigsaw("secret", { createdAt: 4, categories: ["nature"], ownerUid: "u1", visibility: "owner" }),
  ];

  it("finds by category, sub-category, size, difficulty and owner, and says how many", async () => {
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), plays: memoryPlays(), users: memoryUsers() });
    const body = async (qs: string, me?: string) => (await get(app, qs, me)).body as { items: JigsawSummary[]; total: number; hasMore: boolean };
    expect(ids((await body("")).items)).toEqual(["forest", "family"]);
    expect(ids((await body("?categories=nature")).items)).toEqual(["forest"]);
    expect(ids((await body("?categories=nature/forest")).items)).toEqual(["forest"]);
    expect(ids((await body("?categories=nature,family")).items)).toEqual(["forest", "family"]); // a list of more than one is looked at on what came back
    expect(ids((await body("?sizes=small")).items)).toEqual(["family"]);
    expect(ids((await body("?sizes=small,large")).items)).toEqual(["forest", "family"]);
    expect(ids((await body("?difficulties=hard")).items)).toEqual(["forest"]);
    expect(ids((await body("?text=FOR")).items)).toEqual(["forest"]);
    expect(ids((await body("?owners=u2")).items)).toEqual(["family"]);
    expect(ids((await body("?owners=u1,u2")).items)).toEqual(["forest", "family"]);
    expect(ids((await body("?categories=nature&difficulties=hard&owners=u1,u3")).items)).toEqual(["forest"]);
    expect(ids((await body("?sort=name")).items)).toEqual(["family", "forest"]);
    const paged = await body("?limit=1");
    expect([ids(paged.items), paged.total, paged.hasMore]).toEqual([["forest"], 2, true]);
  });

  it("never finds a hidden jigsaw: not even for its owner (it is only in the list of the owner's own jigsaws)", async () => {
    const some = [jigsaw("open", { createdAt: 2, ownerUid: "u1" }), jigsaw("tucked", { createdAt: 3, ownerUid: "u1", visibility: "hidden" })];
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(some), plays: memoryPlays(), users: memoryUsers() });
    expect(ids((await get(app, "", "u1")).body.items)).toEqual(["open"]);
    expect(ids((await get(app, "?owners=u1", "u1")).body.items)).toEqual(["open"]);
    expect(ids((await get(app, "")).body.items)).toEqual(["open"]);
  });

  it("finds words in the description, and sends the description on for the tiles to show", async () => {
    const some = [jigsaw("harbour", { createdAt: 2, description: "A cold morning at the pier" }), jigsaw("other", { createdAt: 1 })];
    const res = await get(createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(some), plays: memoryPlays(), users: memoryUsers() }), "?text=pier");
    expect(ids(res.body.items)).toEqual(["harbour"]);
    expect(res.body.items[0].description).toBe("A cold morning at the pier");
  });

  it("gives the summary of a jigsaw: never its objects", async () => {
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), plays: memoryPlays(), users: memoryUsers() });
    const res = await get(app, "?categories=nature");
    expect(res.body.items[0]).toMatchObject({ id: "forest", name: "forest", categories: ["nature/forest"] });
    expect("placed" in res.body.items[0]).toBe(false);
  });

  it("counts the jigsaws for each choice of the filter, with the rest of the filter kept, and says who made them", async () => {
    const some = [
      jigsaw("a", { ownerUid: "u2", author: "Zoe", categories: ["nature/forest"], language: "nb" }),
      jigsaw("b", { ownerUid: "u1", author: "Ann", categories: ["family"] }),
      jigsaw("c", { ownerUid: "u2", author: "Zoe", width: 200, height: 150, snapPercent: 10 }),
      jigsaw("d"),
      jigsaw("e", { ownerUid: "u3", author: "Hidden", visibility: "owner", language: "sv" }),
    ];
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(some), plays: memoryPlays(), users: memoryUsers() });
    const all = (await get(app, "/facets")).body;
    expect(all.total).toBe(4); // not the private one
    expect(all.categories).toEqual({ nature: 1, "nature/forest": 1, family: 1 });
    expect(all.sizes).toEqual({ large: 3, small: 1 });
    const [u1, u2] = ["u1", "u2"];
    expect(all.owners).toEqual([{ id: u1, name: "Ann", count: 1 }, { id: u2, name: "Zoe", count: 2 }, { id: "~none", name: "", count: 1 }]); // the one with no owner is counted, last; not the private one
    const sum = (counts: Record<string, number>) => Object.values(counts).reduce((a: number, b: number) => a + b, 0);
    expect([sum(all.sizes), sum(all.difficulties), all.owners.reduce((a: number, o: { count: number }) => a + o.count, 0)]).toEqual([4, 4, 4]); // each adds up to all
    // with the rest kept and the list itself not: an owner ticked does not take the other owners away
    const zoe = (await get(app, "/facets?owners=u2")).body;
    expect(zoe.total).toBe(2);
    expect(zoe.owners.map((o: { id: string }) => o.id)).toEqual([u1, u2, "~none"]);
    expect(zoe.categories).toEqual({ nature: 1, "nature/forest": 1 }); // the categories of Zoe's jigsaws
    expect((await get(app, "/facets?sizes=tiny")).status).toBe(400);
    expect((await get(app, "/facets", "u3")).body.total).toBe(4); // the private one is not counted for its owner either: the home page is public only
  });

  it("refuses what is not a search, with the reason", async () => {
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), plays: memoryPlays(), users: memoryUsers() });
    const res = await get(app, "?sizes=tiny");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not allowed in sizes/);
  });

  it("shows a jigsaw only its owner sees to nobody: not its owner, not a player who has a round on it, not who does not say who they are (the home page is public only)", async () => {
    const plays = memoryPlays();
    await plays.create("secret", { jigsawId: "secret", userId: "u3", userName: "U3", status: "active", startedAt: 1, matched: 0, total: 1, storeWidth: 0, overrides: {} } as never, {});
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), plays, users: memoryUsers() });
    const seen = async (me?: string) => ids((await get(app, "?sort=name", me)).body.items);
    expect(await seen()).toEqual(["family", "forest"]);
    expect(await seen("u2")).toEqual(["family", "forest"]); // not the owner, and no round on it
    expect(await seen("u1")).toEqual(["family", "forest"]); // its owner: they find it in My pictures
    expect(await seen("u3")).toEqual(["family", "forest"]); // a player who has a round on it: they find it among their rounds
    expect(await seen("u4")).toEqual(["family", "forest"]); // somebody with no round on it
  });

  it("reads once for each question, with the limit, the newest and each user's: what is found and what is counted are the same jigsaws", async () => {
    const calls: { owners: string[]; limit: number }[] = [];
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all, calls), plays: memoryPlays(), users: memoryUsers("u1", "u2") });
    await get(app, "?categories=nature");
    await get(app, "/facets?categories=nature", "u1");
    expect(calls).toEqual([{ owners: ["u1", "u2"], limit: SEARCH_MAX_READ }, { owners: ["u1", "u2"], limit: SEARCH_MAX_READ }]); // the users are the owners
  });

  it("reads up to the limit of each owner's jigsaws, and of the newest: an owner with few jigsaws is read whole even when they are old", async () => {
    const many = [
      ...Array.from({ length: SEARCH_MAX_READ + 20 }, (_, i) => jigsaw(`a${i}`, { createdAt: 1000 + i, ownerUid: "ua" })),
      ...Array.from({ length: 10 }, (_, i) => jigsaw(`b${i}`, { createdAt: 1 + i, ownerUid: "ub" })), // all older than every jigsaw of ua
    ];
    const big = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(many), plays: memoryPlays(), users: memoryUsers("ua", "ub") });
    const found = (await get(big, "?limit=100")).body;
    expect(found.total).toBe(SEARCH_MAX_READ + 10); // 500 of ua (the newest) and the 10 of ub, which the newest 500 overall would not have
    const facets = (await get(big, "/facets")).body;
    expect(facets.total).toBe(SEARCH_MAX_READ + 10);
    expect(facets.owners.map((o: { count: number }) => o.count).sort((x: number, y: number) => x - y)).toEqual([10, SEARCH_MAX_READ]);
    expect((await get(big, "?owners=ub")).body.total).toBe(10);
  });

  it("looks only at the favorites of the user who asks, in the search and in the counts, and at none for nobody", async () => {
    const favorites = { list: async (u: string) => (u === "u1" ? ["forest", "secret"] : []), add: async () => undefined, remove: async () => undefined, removeAllOf: async () => undefined };
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), favorites, plays: memoryPlays(), users: memoryUsers("u1", "u2") });
    const found = async (qs: string, me?: string) => ids((await get(app, qs, me)).body.items);
    expect(await found("?favorites=true", "u1")).toEqual(["forest"]); // not their own private jigsaw: the home page is public only
    expect(await found("?favorites=true&categories=nature", "u1")).toEqual(["forest"]); // with the rest of the filter
    expect(await found("?favorites=true&categories=family", "u1")).toEqual([]);
    expect(await found("?favorites=true", "u2")).toEqual([]); // u2 has none
    expect(await found("?favorites=true")).toEqual([]); // nobody: none
    expect(await found("", "u2")).toEqual(["forest", "family"]); // without it, all the user may see
    const facets = (await get(app, "/facets?favorites=true", "u1")).body;
    expect([facets.total, facets.sizes]).toEqual([1, { large: 1 }]); // the counts are over the favorites, public ones only
  });

  it("looks only at the jigsaws the user who asks has solved, in the search and in the counts, and at none for nobody", async () => {
    const plays = memoryPlays();
    const round = (userId: string, status: "solved" | "active") => ({ jigsawId: "x", userId, userName: userId, status, startedAt: 1, matched: 0, total: 1, overrides: {} }) as never;
    await plays.create("forest", round("u1", "solved"), {});
    await plays.create("family", round("u1", "active"), {}); // not solved yet
    await plays.create("forest", round("u2", "active"), {});
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all), plays, users: memoryUsers("u1", "u2") });
    const found = async (qs: string, me?: string) => ids((await get(app, qs, me)).body.items);
    expect(await found("?solved=true", "u1")).toEqual(["forest"]);
    expect(await found("?solved=true&categories=family", "u1")).toEqual([]); // with the rest of the filter
    expect(await found("?solved=true", "u2")).toEqual([]); // u2 has solved none
    expect(await found("?solved=true")).toEqual([]); // nobody: none
    expect((await get(app, "/facets?solved=true", "u1")).body.total).toBe(1);
    expect((await get(app, "?solved=maybe", "u1")).status).toBe(400);
  });

  it("makes the search forget what it read when a jigsaw is made, changed or deleted", async () => {
    const forgot: number[] = [];
    const users = memoryUsers("u1");
    const app = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: fakeSearch(all, [], forgot), plays: memoryPlays(), users, jigsaw: { list: async () => [], add: async (i) => ({ id: "n", ...i, createdAt: 1 }) as JigsawSpec, update: async (id, i) => ({ id, ...i, createdAt: 1 }) as JigsawSpec, remove: async () => true } });
    const body = { name: "x", width: 100, height: 100, gridSize: 50, gridVisible: false, placed: [] };
    await u1(app).post("/jigsaw/api/jigsaw").send(body);
    await u1(app).put("/jigsaw/api/jigsaw/n").send(body);
    await u1(app).delete("/jigsaw/api/jigsaw/n");
    expect(forgot.length).toBeGreaterThanOrEqual(3);
  });
});

describe("the jigsaws of one user, a page at a time", () => {
  const mine = [
    summary(jigsaw("a", { createdAt: 1, name: "Harbour", ownerUid: "u1" })),
    summary(jigsaw("b", { createdAt: 2, name: "Forest path", ownerUid: "u1", visibility: "owner" })),
    summary(jigsaw("c", { createdAt: 3, name: "Harbour at night", ownerUid: "u1", visibility: "hidden", width: 200, height: 150 })),
    summary(jigsaw("d", { createdAt: 4, name: "Apple", ownerUid: "u1" })),
  ];
  const q = (over: Record<string, unknown> = {}) => ({ text: undefined, sort: "new" as const, limit: 2, page: 1, ...over });

  it("gives a page of them, with how many there are in all, and counts of who sees them", () => {
    const first = JigsawSearch.mine(mine, q());
    expect(ids(first.items)).toEqual(["d", "c"]);
    expect([first.total, first.hasMore]).toEqual([4, true]);
    expect(first.counts).toEqual({ all: 4, everyone: 2, shared: 0, owner: 1, hidden: 1, package: 0 }); // the hidden and the private ones are in it: they are the user's own
    expect(ids(JigsawSearch.mine(mine, q({ page: 2 })).items)).toEqual(["b", "a"]);
    expect(JigsawSearch.mine(mine, q({ page: 2 })).hasMore).toBe(false);
  });

  it("looks for words, and the counts follow the words but not the choice of who sees them", () => {
    const found = JigsawSearch.mine(mine, q({ text: "harbour", limit: 10 }));
    expect(ids(found.items)).toEqual(["c", "a"]);
    expect(found.counts).toEqual({ all: 2, everyone: 1, shared: 0, owner: 0, hidden: 1, package: 0 });
    const hiddenOnly = JigsawSearch.mine(mine, q({ text: "harbour", limit: 10 }), "hidden");
    expect(ids(hiddenOnly.items)).toEqual(["c"]);
    expect(hiddenOnly.counts).toEqual(found.counts); // so the buttons still say what the other choices would give
    expect(ids(JigsawSearch.mine(mine, q({ limit: 10 }), "everyone").items)).toEqual(["d", "a"]);
  });

  it("puts them in the order asked for: newest, oldest, name", () => {
    const order = (sort: string) => ids(JigsawSearch.mine(mine, q({ sort, limit: 10 })).items);
    expect(order("new")).toEqual(["d", "c", "b", "a"]);
    expect(order("old")).toEqual(["a", "b", "c", "d"]);
    expect(order("name")).toEqual(["d", "b", "a", "c"]); // Apple, Forest path, Harbour, Harbour at night
  });
});

describe("the route of one user's jigsaws", () => {
  function store(list: JigsawSpec[]): JigsawSearchStore {
    return { async load() { return list.map(summary); }, async ofOwner(owner) { return list.filter((j) => j.ownerUid === owner).map(summary); }, forget() {} };
  }
  const owned = [
    jigsaw("a", { createdAt: 1, ownerUid: "u1" }),
    jigsaw("b", { createdAt: 2, ownerUid: "u1", visibility: "hidden" }),
    jigsaw("c", { createdAt: 3, ownerUid: "u2" }),
    jigsaw("d", { createdAt: 4, ownerUid: "u1", visibility: "owner" }),
  ];
  const app = () => createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: store(owned), plays: memoryPlays(), users: memoryUsers("u1", "u2") });
  const mineOf = (qs: string, me?: string) => {
    const r = request(app()).get(`/jigsaw/api/jigsaw-search/mine${qs}`);
    return me ? r.set("X-Jigsaw-User", me) : r;
  };

  it("gives only the jigsaws of the user who asks, the private and the hidden ones too, never another user's; 401 without a user", async () => {
    const res = await mineOf("", "u1");
    expect(res.status).toBe(200);
    expect(ids(res.body.items)).toEqual(["d", "b", "a"]);
    expect(res.body.counts).toEqual({ all: 3, everyone: 1, shared: 0, owner: 1, hidden: 1, package: 0 });
    expect(ids((await mineOf("", "u2")).body.items)).toEqual(["c"]);
    expect((await mineOf("")).status).toBe(401);
  });

  it("narrows to the pictures the user has ticked with a heart (`favorites=true`), also in the counts, and only among their own", async () => {
    const hearts = { async list(user: string) { return user === "u1" ? ["a", "d", "c"] : []; }, async add() {}, async remove() {}, async removeAllOf() {} }; // "c" is another user's: not in this list
    const withHearts = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: store(owned), plays: memoryPlays(), users: memoryUsers("u1", "u2"), favorites: hearts });
    const res = await request(withHearts).get("/jigsaw/api/jigsaw-search/mine?favorites=true").set("X-Jigsaw-User", "u1");
    expect(res.status).toBe(200);
    expect(ids(res.body.items)).toEqual(["d", "a"]);
    expect(res.body.counts.all).toBe(2);
    expect(ids((await request(withHearts).get("/jigsaw/api/jigsaw-search/mine?favorites=true").set("X-Jigsaw-User", "u2")).body.items)).toEqual([]);
    expect(ids((await request(withHearts).get("/jigsaw/api/jigsaw-search/mine").set("X-Jigsaw-User", "u1")).body.items)).toEqual(["d", "b", "a"]); // not asked: all of them
  });

  it("narrows to the pictures the user has solved (`solved=true`), also in the counts, and only among their own", async () => {
    const plays = memoryPlays();
    const round = (userId: string, status: "solved" | "active") => ({ jigsawId: "x", userId, userName: userId, status, startedAt: 1, matched: 0, total: 1, overrides: {} }) as never;
    await plays.create("b", round("u1", "solved"), {});
    await plays.create("a", round("u1", "active"), {}); // not solved yet
    await plays.create("c", round("u1", "solved"), {}); // another user's picture: not in this list
    const withRounds = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: store(owned), plays, users: memoryUsers("u1", "u2") });
    const res = await request(withRounds).get("/jigsaw/api/jigsaw-search/mine?solved=true").set("X-Jigsaw-User", "u1");
    expect(res.status).toBe(200);
    expect(ids(res.body.items)).toEqual(["b"]);
    expect(res.body.counts.all).toBe(1);
    expect(ids((await request(withRounds).get("/jigsaw/api/jigsaw-search/mine?solved=true").set("X-Jigsaw-User", "u2")).body.items)).toEqual([]);
    expect(ids((await request(withRounds).get("/jigsaw/api/jigsaw-search/mine").set("X-Jigsaw-User", "u1")).body.items)).toEqual(["d", "b", "a"]); // not asked: all of them
  });

  it("gives the description, in every language it is kept in: the list shows it and changes it where it is read, so it must never seem to have none", async () => {
    const said = [jigsaw("a", { ownerUid: "u1", description: "A cold morning", translations: { nb: { name: "Brygge", description: "En kald morgen" } } })];
    const own = createJigsawApp({ follows: memoryFollows(), ...noTiles(), shareSecret: TEST_KEY_SECRET, levels: PUBLISHER, jigsawSearch: store(said), plays: memoryPlays(), users: memoryUsers("u1") });
    const [item] = (await request(own).get("/jigsaw/api/jigsaw-search/mine").set("X-Jigsaw-User", "u1")).body.items;
    expect(item.description).toBe("A cold morning");
    expect(item.translations.nb.description).toBe("En kald morgen");
  });

  it("pages, sorts, looks for words and chooses who sees them; refuses what is not allowed", async () => {
    expect(ids((await mineOf("?visibility=hidden", "u1")).body.items)).toEqual(["b"]);
    const page = (await mineOf("?limit=2&page=2&sort=old", "u1")).body;
    expect(ids(page.items)).toEqual(["d"]);
    expect(page.hasMore).toBe(false);
    expect((await mineOf("?visibility=secret", "u1")).status).toBe(400);
    expect((await mineOf("?sort=random", "u1")).status).toBe(400);
    expect((await mineOf("?limit=500", "u1")).status).toBe(400);
  });
});

describe("the kind: picture, ready jigsaw, package", () => {
  const some = [
    summary(jigsaw("pic", { createdAt: 3, ownerUid: "u1", kind: "picture", categories: ["nature"] })),
    summary(jigsaw("ready", { createdAt: 2, ownerUid: "u1", categories: ["nature"] })),
    summary(jigsaw("boxed", { createdAt: 1, ownerUid: "u1", kind: "picture", packageId: "k1" })),
  ];

  it("is asked for in an address as a list of picture, jigsaw and package, and nothing else is allowed (the home page is public only: no private, no hidden)", () => {
    expect(JigsawSearch.parse({ kinds: "package" })).toMatchObject({ query: { kinds: ["package"] } });
    expect(JigsawSearch.parse({ kinds: "picture,jigsaw,package" })).toMatchObject({ query: { kinds: ["picture", "jigsaw", "package"] } });
    expect(JigsawSearch.parse({ kinds: "addedPackage" })).toMatchObject({ query: { kinds: ["addedPackage"] } });
    expect(JigsawSearch.parse({})).not.toHaveProperty("query.kinds");
    for (const wrong of ["private", "public", "hidden", "picture,jigsaw,package,hidden"]) expect(JigsawSearch.parse({ kinds: wrong }), wrong).toHaveProperty("error");
    expect(JigsawSearch.parse({ visibilities: "package" })).not.toHaveProperty("query.visibilities"); // the old choice of public or package is not asked any more
  });

  it("matches a picture by Picture (also one of a package), a ready jigsaw by Ready jigsaw, and no entry by Package: only the tile of a package matches it", () => {
    const found = (over: Partial<JigsawQuery>) => ids(some.filter((j) => JigsawSearch.matches(j, query(over))));
    expect(found({ kinds: ["picture"] })).toEqual(["pic", "boxed"]);
    expect(found({ kinds: ["jigsaw"] })).toEqual(["ready"]);
    expect(found({ kinds: ["picture", "jigsaw"] })).toEqual(["pic", "ready", "boxed"]);
    expect(found({ kinds: ["package"] })).toEqual([]);
    expect(found({ kinds: ["picture", "package"], categories: ["nature"] })).toEqual(["pic"]); // with the other choices
    expect(found({})).toEqual(["pic", "ready", "boxed"]);
  });

  it("From my packages: only a picture of a package the asker has added matches it, and none when nobody is known to have added any", () => {
    const added = new Set(["k1"]);
    const found = (over: Partial<JigsawQuery>, mine?: ReadonlySet<string>) => ids(some.filter((j) => JigsawSearch.matches(j, query(over), mine)));
    expect(found({ kinds: ["addedPackage"] }, added)).toEqual(["boxed"]);
    expect(found({ kinds: ["addedPackage"] })).toEqual([]); // a visitor, or a search that does not know who asks
    expect(found({ kinds: ["addedPackage"] }, new Set(["other"]))).toEqual([]); // a package they have not added
    expect(found({ kinds: ["jigsaw", "addedPackage"] }, added)).toEqual(["ready", "boxed"]); // any of the choices
    expect(found({ kinds: ["picture", "addedPackage"] }, added)).toEqual(["pic", "boxed"]);
    expect(JigsawSearch.kindsOf(some[2], added)).toEqual(["picture", "addedPackage"]);
    expect(JigsawSearch.kindsOf(some[0], added)).toEqual(["picture"]);
  });

  it("counts From my packages with the rest kept, and offers nothing to who has added no package", () => {
    const added = new Set(["k1"]);
    expect(JigsawSearch.facets(some, query(), added).kinds).toEqual({ picture: 2, jigsaw: 1, addedPackage: 1 });
    expect(JigsawSearch.facets(some, query({ kinds: ["addedPackage"] }), added).total).toBe(1);
    expect(JigsawSearch.facets(some, query()).kinds).toEqual({ picture: 2, jigsaw: 1 });
  });

  it("counts for each kind with the rest kept, and narrows the total like the other choices", () => {
    expect(JigsawSearch.facets(some, query()).kinds).toEqual({ picture: 2, jigsaw: 1 });
    expect(JigsawSearch.facets(some, query({ kinds: ["jigsaw"] })).total).toBe(1);
    expect(JigsawSearch.facets(some, query({ kinds: ["jigsaw"] })).kinds).toEqual({ picture: 2, jigsaw: 1 }); // the kinds left out of their own count
    expect(JigsawSearch.facets(some, query({ kinds: ["picture"], categories: ["nature"] })).kinds).toEqual({ picture: 1, jigsaw: 1 });
  });
});
