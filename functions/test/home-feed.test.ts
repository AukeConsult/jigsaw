import { describe, expect, it } from "vitest";
import { FeedItem, FeedItemData, HomeEntry, HomeFeed, InfoItem, JigsawSearch, NO_OWNER, OfferItem, PackageItem } from "../src/models";
import type { JigsawQuery } from "../src/models";

// The rules of the home page (`HomeFeed`): where the information, the offers and the packages go among the pictures, and what the filter lets through of the packages. The two things that must never fail:
// a page read later never moves or repeats anything, and two packages never come after each other while there are pictures to part them.

const en = (title: string) => [{ language: "en", title, by: "author" as const }];
const info = (id: string, over: Partial<FeedItemData> = {}) => new InfoItem({ id, kind: "info", masterLanguage: "en", texts: en(id), ...over });
const offer = (id: string, over: Partial<FeedItemData> = {}) => new OfferItem({ id, kind: "offer", masterLanguage: "en", texts: en(id), link: "https://example.com", ...over });
const pack = (id: string, over: Partial<FeedItemData> = {}) => new PackageItem({ id, kind: "package", masterLanguage: "en", texts: en(id), ...over });
const numbers = (n: number) => Array.from({ length: n }, (_, i) => i);
/** `n` pictures of one class, in the order of the home page: picture 0 is the newest, made at time 1000, each next one 10 earlier */
const dated = (n: number, rank = 2) => numbers(n).map((i) => ({ rank, createdAt: 1000 - i * 10 }));
/** a package that comes after the first `after` of those pictures: made just before the last of them */
const at = (id: string, after: number, over: Partial<FeedItemData> = {}) => pack(id, { createdAt: 1000 - after * 10 + 5, ...over });

/** the page as one line: a picture by its number, a tile by its id */
const line = (entries: readonly HomeEntry<number>[]) => entries.map((e) => ("tile" in e ? e.tile.id : String(e.picture))).join(" ");
/** all of it in one page */
const whole = (total: number, tiles: readonly FeedItem[], all = dated(total)) => HomeFeed.page(numbers(total), { from: 0, all }, tiles);
/** read page by page, as the home page reads it */
const paged = (total: number, size: number, tiles: readonly FeedItem[]) => {
  const out: HomeEntry<number>[] = [];
  for (let from = 0; from === 0 || from < total; from += size) out.push(...HomeFeed.page(numbers(total).slice(from, from + size), { from, all: dated(total) }, tiles));
  return out;
};
/** two packages after each other */
const together = (entries: readonly HomeEntry<number>[]) => entries.filter((e, i) => "tile" in e && e.tile.kind === "package" && i > 0 && "tile" in entries[i - 1] && (entries[i - 1] as { tile: FeedItem }).tile.kind === "package").length;

describe("a package among the pictures", () => {
  it("is in the one order of the pictures, by its date, and is there once", () => {
    expect(line(whole(6, [at("A", 4), at("B", 1)]))).toBe("0 B 1 2 3 A 4 5");
    expect(line(whole(3, [at("new", 0), at("old", 3)]))).toBe("new 0 1 2 old");
    expect(line(whole(3, [pack("same", { createdAt: 990 })]))).toBe("0 1 same 2"); // the same time as a picture: after it
  });

  it("is by its class before its date, as a picture is: A, then B, then C", () => {
    // two pictures of each class, the newest first within it
    const all = [0, 0, 1, 1, 2, 2].map((rank, i) => ({ rank, createdAt: 100 - (i % 2) * 10 }));
    const tiles = [pack("c", { createdAt: 95 }), pack("a", { grade: "A", createdAt: 1 }), pack("b", { grade: "B", createdAt: 999 })];
    expect(line(whole(6, tiles, all))).toBe("0 1 a 2 b 3 4 c 5"); // b is the newest of B, and waits one picture after a
  });

  it("never comes right after another: the next one waits for a picture", () => {
    expect(line(whole(5, [at("A", 1), at("B", 1), at("C", 1)]))).toBe("0 A 1 B 2 C 3 4");
    for (let total = 2; total <= 12; total++) {
      for (let packages = 1; packages <= total + 1; packages++) {
        for (const after of [0, Math.floor(total / 2), total]) {
          const entries = whole(total, numbers(packages).map((i) => at(`p${i}`, after)));
          expect(together(entries), `${packages} packages after ${after} of ${total}`).toBe(0);
          expect(entries).toHaveLength(total + packages); // none is lost, none comes twice
        }
      }
    }
  });

  it("moves up among the last pictures when several would be left after the last one", () => {
    expect(line(whole(4, [at("A", 4), at("B", 4), at("C", 4)]))).toBe("0 1 A 2 B 3 C");
  });

  it("is next to another only where there are too few pictures to part them, and all are there when there is none", () => {
    expect(line(whole(1, [at("A", 0), at("B", 0), at("C", 0)]))).toBe("A 0 B C");
    expect(line(whole(0, [at("B", 2), at("A", 1)]))).toBe("A B");
  });

  it("with the same class and time goes by id, and a priority or a place of its own is not used", () => {
    expect(line(whole(4, [pack("b", { createdAt: 985 }), pack("a", { createdAt: 985, priority: 9, slot: 0 })]))).toBe("0 1 a 2 b 3");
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
  const tiles = [info("i1"), info("i2"), info("late", { slot: 33 }), offer("o1"), offer("o2"), at("A", 0), at("B", 7), at("C", 7), at("D", 100)];

  it("is the same as all of it at once: nothing moves, is lost or comes twice, whatever the sizes", () => {
    for (const total of [0, 1, 3, 4, 5, 8, 19, 20, 21, 40, 57]) {
      for (const size of [1, 2, 3, 4, 5, 7, 20, 100]) {
        expect(line(paged(total, size, tiles)), `${total} pictures, pages of ${size}`).toBe(line(whole(total, tiles)));
      }
    }
  });

  it("keeps every picture, in its order, and every tile once", () => {
    const entries = whole(37, tiles);
    expect(entries.flatMap((e) => ("picture" in e ? [e.picture] : []))).toEqual(numbers(37));
    expect(entries.flatMap((e) => ("tile" in e ? [e.tile.id] : [])).sort()).toEqual(tiles.map((t) => t.id).sort());
  });

  it("is the pictures alone when there is nothing else, and nothing past the end", () => {
    expect(line(whole(3, []))).toBe("0 1 2");
    expect(HomeFeed.page([], { from: 40, all: dated(12) }, tiles)).toEqual([]);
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
