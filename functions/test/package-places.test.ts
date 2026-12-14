import { describe, expect, it } from "vitest";
import { FeedItems, HomeFeed, JigsawFacets, JigsawQuery, JigsawSearch, JigsawSummary, PackageItem } from "../src/models";
import { withPictureLocations } from "../src/jigsaw/jigsaw-feed";

const query = (more: Partial<JigsawQuery> = {}): JigsawQuery => ({ sort: "newest", limit: 20, page: 1, ...more });
const delhi = { lat: 28.6, lon: 77.2 };
const picture = (id: string, more: Partial<JigsawSummary> = {}) => ({ id, name: id, createdAt: 1, ...more }) as JigsawSummary;
const pack = (more: Record<string, unknown> = {}) => FeedItems.of({ id: "p", kind: "package", masterLanguage: "en", texts: [], ownerUid: "o", ...more } as never) as PackageItem;
const withPictures = async (item: PackageItem, ...pictures: JigsawSummary[]) => (await withPictureLocations(item, { list: async () => pictures })) as PackageItem;
const none = (): JigsawFacets => JigsawSearch.facets([], query());

describe("a package is found by the places of its pictures too", () => {
  it("is found by its own place and by those of the pictures in it", async () => {
    const found = await withPictures(pack({ location: "NO" }), picture("a", { location: "IN", place: "Pushkar", point: delhi }));
    for (const locations of [["NO"], ["IN"], ["IN/pushkar"]]) expect(found.matchesFilter(query({ locations }))).toBe(true);
    expect(found.matchesFilter(query({ locations: ["FR"] }))).toBe(false);
    expect(found.matchesFilter(query({ around: { point: delhi, km: 100 } }))).toBe(true);
    expect(pack({ location: "NO" }).matchesFilter(query({ locations: ["IN"] }))).toBe(false); // without its pictures' places
  });

  it("does not take the place of a private or hidden picture", async () => {
    const found = await withPictures(pack(), picture("a", { location: "IN", visibility: "owner" }), picture("b", { location: "FR", visibility: "hidden" }), picture("c", { location: "LV", visibility: "shared" }));
    expect(found.matchesFilter(query({ locations: ["IN", "FR"] }))).toBe(false);
    expect(found.matchesFilter(query({ locations: ["LV"] }))).toBe(true);
  });

  it("counts a package once for each country and place, however many pictures are from there", async () => {
    const india = { location: "IN", place: "Pushkar" };
    const found = await withPictures(pack({ location: "IN" }), picture("a", india), picture("b", india), picture("c", { location: "FR" }));
    expect(HomeFeed.counted(none(), [found], query()).locations).toEqual({ IN: 1, "IN/Pushkar": 1, FR: 1 });
  });

  it("is without a point in a circle only when none of its places has one", async () => {
    const around = { point: delhi, km: 100 as const };
    const bare = await withPictures(pack({ location: "IN" }), picture("a", { location: "IN" }));
    expect(HomeFeed.counted(none(), [bare], query({ around })).unplaced).toEqual({ IN: 1 });
    const pointed = await withPictures(pack({ location: "IN" }), picture("a", { location: "IN", point: delhi }));
    expect(HomeFeed.counted(none(), [pointed], query({ around })).unplaced).toEqual({});
  });

  it("never sends or keeps the places of the pictures", async () => {
    const found = await withPictures(pack(), picture("a", { location: "IN" }));
    expect(FeedItems.publicOf(found.data, "o", true)).not.toHaveProperty("pictureLocations");
    expect(FeedItems.stored(found.data as unknown as Record<string, unknown>)).not.toHaveProperty("pictureLocations");
  });
});
