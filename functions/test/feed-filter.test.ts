import { describe, expect, it } from "vitest";
import { FEED_FILTERS_MAX, FeedFilter, FeedFilters, JigsawFilters, JigsawUsers } from "../src/models";

// What a person has narrowed the feeds of accounts to, each feed for itself.

const nature = { ...JigsawFilters.empty(), categories: ["nature"] };

describe("the filters of the feeds", () => {
  it("are one for each feed, the last changed first, and a feed with nothing chosen is not kept", () => {
    let all = FeedFilters.with([], "ann", nature, []);
    all = FeedFilters.with(all, "bob", JigsawFilters.empty(), ["starred", "favorites"]);
    expect(all.map((f) => f.account)).toEqual(["bob", "ann"]);
    expect(FeedFilters.filterOf(all, "ann")).toBe(nature);
    expect(FeedFilters.onlyOf(all, "bob")).toEqual(["favorites", "starred"]); // in the order of the icons
    expect(FeedFilters.filterOf(all, "bob")).toEqual(JigsawFilters.empty());
    expect(FeedFilters.with(all, "ann", JigsawFilters.empty(), []).map((f) => f.account)).toEqual(["bob"]);
  });

  it("answers for a feed nothing is said of with the same objects every time", () => {
    expect(FeedFilters.filterOf([], "ann")).toBe(FeedFilters.filterOf([], "bob"));
    expect(FeedFilters.onlyOf([], "ann")).toBe(FeedFilters.onlyOf([], "bob"));
  });

  it("keeps the last changed only", () => {
    let all: FeedFilter[] = [];
    for (let i = 0; i <= FEED_FILTERS_MAX; i++) all = FeedFilters.with(all, `a${i}`, nature, []);
    expect(all).toHaveLength(FEED_FILTERS_MAX);
    expect(all[0].account).toBe(`a${FEED_FILTERS_MAX}`);
    expect(all.some((f) => f.account === "a0")).toBe(false);
  });

  it("does not narrow a feed by who made a picture, by what the icons say or by what is followed", () => {
    const filter = { ...nature, owners: ["bob"], favorites: true as const, followed: true as const };
    expect(FeedFilters.choices(filter)).toEqual(nature);
    expect(FeedFilters.choices(nature)).toBe(nature);
    expect(FeedFilters.with([], "ann", { ...JigsawFilters.empty(), owners: ["bob"] }, [])).toEqual([]);
  });

  it("asks for the icons with the choices; the box asks for packages only", () => {
    expect(FeedFilters.question(nature, ["favorites", "solved", "starred"])).toEqual({ ...nature, favorites: true, solved: true, starred: true });
    expect(FeedFilters.question(nature, ["packages"])).toEqual(JigsawFilters.packagesOnly(nature));
    expect(FeedFilters.question(nature, [])).toEqual(nature);
  });

  it("is checked when it is read", () => {
    const one = { account: "ann", filter: nature, only: ["favorites"] };
    expect(FeedFilters.is([one])).toBe(true);
    for (const bad of [null, {}, [one, one], [{ ...one, account: "" }], [{ ...one, only: ["other"] }], [{ ...one, filter: {} }], Array.from({ length: FEED_FILTERS_MAX + 1 }, (_, i) => ({ ...one, account: `a${i}` }))]) expect(FeedFilters.is(bad)).toBe(false);
    expect(FeedFilters.stored([{ ...one, extra: 1 } as never])[0]).not.toHaveProperty("extra");
  });

  it("is kept with an account and told to that account alone", () => {
    const feedFilters = FeedFilters.with([], "bob", nature, ["favorites"]);
    const changed = JigsawUsers.change({ feedFilters });
    expect("change" in changed && changed.change.feedFilters).toEqual(feedFilters);
    expect(JigsawUsers.change({ feedFilters: [{}] })).toHaveProperty("error");
    const user = JigsawUsers.fromStored("ann", { username: "ann", name: "Ann", feedFilters });
    expect(JigsawUsers.publicOf(user, "ann").feedFilters).toEqual(feedFilters);
    expect(JigsawUsers.publicOf(user, "bob")).not.toHaveProperty("feedFilters");
    expect(JigsawUsers.publicOf(user)).not.toHaveProperty("feedFilters");
    // cleared everywhere is kept as that, so another device takes it too
    expect(JigsawUsers.fromStored("ann", { feedFilters: [] }).feedFilters).toEqual([]);
  });
});
