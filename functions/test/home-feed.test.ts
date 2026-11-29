import { describe, expect, it } from "vitest";
import { FEED_RECIPE, FeedItem, FeedItemData, HomeEntry, HomeFeed, InfoItem, JigsawSearch, NO_OWNER, OfferItem, PackageItem } from "../src/models";
import type { JigsawQuery } from "../src/models";

// The rules of the home page (`HomeFeed`): where the information, the offers and the packages go among the pictures, and what the filter lets through of the packages. The two things that must never fail:
// a page read later never moves or repeats anything, and one package comes for every four pictures.

const en = (title: string) => [{ language: "en", title, by: "author" as const }];
const info = (id: string, over: Partial<FeedItemData> = {}) => new InfoItem({ id, kind: "info", masterLanguage: "en", texts: en(id), ...over });
const offer = (id: string, over: Partial<FeedItemData> = {}) => new OfferItem({ id, kind: "offer", masterLanguage: "en", texts: en(id), link: "https://example.com", ...over });
const pack = (id: string, over: Partial<FeedItemData> = {}) => new PackageItem({ id, kind: "package", masterLanguage: "en", texts: en(id), ...over });
const numbers = (n: number) => Array.from({ length: n }, (_, i) => i);

/** the page as one line: a picture by its number, a tile by its id */
const line = (entries: readonly HomeEntry<number>[]) => entries.map((e) => ("tile" in e ? e.tile.id : String(e.picture))).join(" ");
/** all of it in one page */
const whole = (total: number, tiles: readonly FeedItem[], seed = 1) => HomeFeed.page(numbers(total), { from: 0, total }, tiles, seed);
/** read page by page, as the home page reads it */
const paged = (total: number, size: number, tiles: readonly FeedItem[], seed = 1) => {
  const out: HomeEntry<number>[] = [];
  for (let from = 0; from === 0 || from < total; from += size) out.push(...HomeFeed.page(numbers(total).slice(from, from + size), { from, total }, tiles, seed));
  return out;
};
const packagesOf = (entries: readonly HomeEntry<number>[]) => entries.flatMap((e) => ("tile" in e && e.tile.kind === "package" ? [{ id: e.tile.id, at: e.at }] : []));

describe("a package among the pictures", () => {
  const tiles = [pack("A"), pack("B"), pack("C")];

  it("is one in each full group of four pictures", () => {
    for (let seed = 0; seed < 50; seed++) {
      for (const total of [4, 5, 7, 8, 12, 23, 40, 100]) {
        const placed = packagesOf(whole(total, tiles, seed));
        expect(placed.length, `${total} pictures, seed ${seed}`).toBe(Math.floor(total / FEED_RECIPE.picturesPerPackage));
        placed.forEach((p, group) => {
          expect(p.at).toBeGreaterThan(group * 4);
          expect(p.at).toBeLessThanOrEqual(group * 4 + 4);
        });
      }
    }
  });

  it("comes at a place in its group that is spread evenly, so one for four on average with no pattern", () => {
    const places = [0, 0, 0, 0];
    for (let seed = 0; seed < 500; seed++) for (const p of packagesOf(whole(40, tiles, seed))) places[(p.at - 1) % 4]++;
    const all = places.reduce((a, b) => a + b, 0);
    expect(all).toBe(500 * 10);
    for (const count of places) expect(count / all).toBeGreaterThan(0.22); // a quarter each, near enough
    for (const count of places) expect(count / all).toBeLessThan(0.28);
  });

  it("takes turns: each has had one before one comes again, and a single one comes again and again", () => {
    const order = packagesOf(whole(36, tiles, 5)).map((p) => p.id);
    expect(order).toHaveLength(9);
    for (let i = 0; i + 3 <= order.length; i += 3) expect(new Set(order.slice(i, i + 3)).size).toBe(3);
    expect(order.slice(3, 6)).toEqual(order.slice(0, 3));
    expect(packagesOf(whole(16, [pack("A")], 5)).map((p) => p.id)).toEqual(["A", "A", "A", "A"]);
  });

  it("with a higher priority has its turn first; those of one priority in an order of the visit", () => {
    const with5 = [pack("low1"), pack("top", { priority: 5 }), pack("low2")];
    for (let seed = 0; seed < 20; seed++) expect(HomeFeed.turns(with5, seed)[0].id).toBe("top");
    const firsts = new Set(numbers(60).map((seed) => HomeFeed.turns(tiles, seed)[0].id));
    expect(firsts).toEqual(new Set(["A", "B", "C"])); // another visit, another order
  });

  it("comes once after them when there are fewer pictures than a group", () => {
    for (const total of [1, 2, 3]) {
      const entries = whole(total, [pack("A"), pack("B")], 3);
      expect(packagesOf(entries), `${total} pictures`).toHaveLength(1);
      expect("tile" in entries[entries.length - 1]).toBe(true);
      expect(entries).toHaveLength(total + 1);
    }
  });

  it("is there with all the others when there is no picture to mix them among", () => {
    expect(packagesOf(whole(0, tiles, 3)).map((p) => p.id).sort()).toEqual(["A", "B", "C"]);
  });

  it("is always there when it is the person's own: one that had no turn comes after the last picture, whatever the sizes of the pages", () => {
    const mine = new Set(["B", "C"]);
    for (const seed of [0, 3, 99]) {
      for (const total of [1, 3, 4, 7, 12]) {
        const all = HomeFeed.page(numbers(total), { from: 0, total }, tiles, seed, FEED_RECIPE, mine);
        const ids = packagesOf(all).map((p) => p.id);
        for (const own of mine) expect(ids, `${total} pictures, seed ${seed}`).toContain(own);
        for (const size of [1, 3, 5]) {
          const pages: HomeEntry<number>[] = [];
          for (let from = 0; from < total; from += size) pages.push(...HomeFeed.page(numbers(total).slice(from, from + size), { from, total }, tiles, seed, FEED_RECIPE, mine));
          expect(line(pages)).toBe(line(all));
        }
      }
    }
    // with room for all of them none comes twice for being the person's own
    expect(packagesOf(HomeFeed.page(numbers(12), { from: 0, total: 12 }, tiles, 1, FEED_RECIPE, mine))).toHaveLength(3);
  });

  it("has its pictures listed for who has added it, and stands for them for who made it (except under My favorites and Solved)", () => {
    const none = new Set<string>();
    const k = new Set(["k"]);
    expect(HomeFeed.lists({}, {}, none, none)).toBe(true);
    expect(HomeFeed.lists({ packageId: "k" }, {}, none, none)).toBe(false);
    expect(HomeFeed.lists({ packageId: "k" }, {}, k, none)).toBe(true); // added
    expect(HomeFeed.lists({ packageId: "k" }, {}, none, k)).toBe(false); // made
    expect(HomeFeed.lists({ packageId: "k" }, {}, k, k)).toBe(false); // made, and added too
    expect(HomeFeed.lists({ packageId: "k" }, { favorites: true }, none, k)).toBe(true);
    expect(HomeFeed.lists({ packageId: "k" }, { solved: true }, none, k)).toBe(true);
  });

  it("is counted in the filter where it is found: its categories, public and package, and who published it", () => {
    const facets = JigsawSearch.facets([], { sort: "new", limit: 36, page: 1 });
    const two = [pack("one", { categories: ["nature/forest"], ownerUid: "karin" }), pack("two", { categories: ["animals"], ownerUid: "leif" })] as PackageItem[];
    const all = HomeFeed.counted(facets, two, { sort: "new", limit: 36, page: 1 });
    expect(all).toMatchObject({ total: 0, packages: 2, visibilities: { public: 2, package: 2 }, categories: { nature: 1, "nature/forest": 1, animals: 1 } });
    expect(all.owners.map((o) => [o.id, o.count])).toEqual([["karin", 1], ["leif", 1]]);
    const chosen = HomeFeed.counted(facets, two, { sort: "new", limit: 36, page: 1, owners: ["leif"], categories: ["animals"] });
    expect(chosen.packages).toBe(1);
    expect(chosen.categories).toEqual({ animals: 1 }); // the categories left out, the publisher kept
    expect(chosen.owners.map((o) => o.id)).toEqual(["leif"]); // the publisher left out, the category kept
    expect(HomeFeed.counted(facets, two, { sort: "new", limit: 36, page: 1, sizes: ["small"] }).packages).toBe(0);
  });

  it("does not come after a last group that is not full", () => {
    const entries = whole(7, [pack("A")], 2);
    expect(packagesOf(entries)).toHaveLength(1);
    expect(packagesOf(entries)[0].at).toBeLessThanOrEqual(4);
  });

  it("has no place of its own: the one it says is not used", () => {
    expect(line(whole(8, [pack("A", { slot: 0 })], 9))).toBe(line(whole(8, [pack("A")], 9)));
  });
});

describe("the information and the offers among the pictures", () => {
  it("each come once, after as many pictures as their place says", () => {
    expect(line(whole(4, [info("t", { slot: 2 })]))).toBe("0 1 t 2 3");
    expect(line(whole(3, [info("t", { slot: 0 })]))).toBe("t 0 1 2");
    expect(line(whole(8, [offer("o")]))).toBe("0 1 2 3 4 5 6 o 7"); // an offer: after the seventh
    expect(line(whole(7, [info("first"), info("second")]))).toBe("first 0 1 2 3 4 5 second 6"); // information: 0, 6, 12 ...
  });

  it("with a place further down than the pictures come at the end", () => {
    expect(line(whole(2, [info("t", { slot: 9 })]))).toBe("0 1 t");
    expect(line(whole(0, [info("t", { slot: 3 })]))).toBe("t");
  });

  it("on the same place go by priority, then by id; with a package at the same place they come first", () => {
    expect(line(whole(2, [info("b", { slot: 1 }), info("a", { slot: 1 }), info("c", { slot: 1, priority: 5 })]))).toBe("0 c a b 1");
    const entries = whole(3, [pack("P"), info("t", { slot: 3 })]);
    expect(line(entries)).toBe("0 1 2 t P");
  });
});

describe("the home page read a page at a time", () => {
  const tiles = [info("i1"), info("i2"), info("late", { slot: 33 }), offer("o1"), offer("o2"), pack("A"), pack("B"), pack("C", { priority: 1 })];

  it("is the same as all of it at once: nothing moves, is lost or comes twice, whatever the sizes", () => {
    for (const seed of [0, 1, 7, 12345, 0x7fffffff]) {
      for (const total of [0, 1, 3, 4, 5, 8, 19, 20, 21, 40, 57]) {
        for (const size of [1, 2, 3, 4, 5, 7, 20, 100]) {
          expect(line(paged(total, size, tiles, seed)), `seed ${seed}, ${total} pictures, pages of ${size}`).toBe(line(whole(total, tiles, seed)));
        }
      }
    }
  });

  it("keeps every picture, in its order, and gives each tile of a page a place of its own", () => {
    for (let seed = 0; seed < 30; seed++) {
      const entries = whole(37, tiles, seed);
      expect(entries.flatMap((e) => ("picture" in e ? [e.picture] : []))).toEqual(numbers(37));
      const keys = entries.flatMap((e) => ("tile" in e ? [`${e.tile.id}@${e.at}`] : []));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("is the same for the same visit, and mixed anew for another", () => {
    expect(line(whole(40, tiles, 4))).toBe(line(whole(40, tiles, 4)));
    expect(new Set(numbers(10).map((seed) => line(whole(40, tiles, seed)))).size).toBeGreaterThan(5);
  });

  it("is the pictures alone when there is nothing else, and nothing past the end", () => {
    expect(line(whole(3, []))).toBe("0 1 2");
    expect(HomeFeed.page([], { from: 40, total: 12 }, tiles, 1)).toEqual([]);
  });
});

describe("what the filter lets through", () => {
  const forest = pack("forest", { categories: ["nature", "nature/forest"], ownerUid: "karin", texts: en("Summer forests") });
  const through = (filter: Partial<JigsawQuery>) => forest.matchesFilter(filter);

  it("lets a package through when nothing is chosen, or only lists that are empty", () => {
    expect(through({})).toBe(true);
    expect(through({ kinds: [], categories: [], sizes: [], difficulties: [], motives: [], owners: [], visibilities: [], text: "" })).toBe(true);
  });

  it("by access: with Public or Package, not with Private alone", () => {
    expect(through({ visibilities: ["public"] })).toBe(true);
    expect(through({ visibilities: ["package"] })).toBe(true);
    expect(through({ visibilities: ["private", "package"] })).toBe(true);
    expect(through({ visibilities: ["private", "public"] })).toBe(true);
    expect(through({ visibilities: ["private"] })).toBe(false);
  });

  it("by category, words and who made it, as a picture is", () => {
    expect(through({ categories: ["nature"] })).toBe(true);
    expect(through({ categories: ["animals", "nature/forest"] })).toBe(true);
    expect(through({ categories: ["animals"] })).toBe(false);
    expect(through({ text: "forest" })).toBe(true);
    expect(through({ text: "winter" })).toBe(false);
    expect(through({ categories: ["nature"], text: "winter" })).toBe(false);
    expect(through({ owners: ["karin"] })).toBe(true);
    expect(through({ owners: ["leif"] })).toBe(false);
    expect(pack("none").matchesFilter({ owners: [NO_OWNER] })).toBe(true);
  });

  it("not when only ready jigsaws are asked for", () => {
    expect(through({ kinds: ["picture"] })).toBe(true);
    expect(through({ kinds: ["picture", "jigsaw"] })).toBe(true);
    expect(through({ kinds: ["jigsaw"] })).toBe(false);
  });

  it("not when something is asked that a package can not have", () => {
    expect(through({ sizes: ["small"] })).toBe(false);
    expect(through({ difficulties: ["easy"] })).toBe(false);
    expect(through({ motives: ["easy"] })).toBe(false);
    expect(through({ favorites: true })).toBe(false);
    expect(through({ solved: true })).toBe(false);
  });

  it("never stops an information or an offer: they are not content", () => {
    const asked: Partial<JigsawQuery> = { visibilities: ["private"], categories: ["animals"], text: "nothing", favorites: true, sizes: ["small"] };
    expect(info("i").matchesFilter(asked)).toBe(true);
    expect(offer("o").matchesFilter(asked)).toBe(true);
  });
});
