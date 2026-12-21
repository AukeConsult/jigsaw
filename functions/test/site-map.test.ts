import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore } from "../src/jigsaw/jigsaw-feed";
import { FeedItemData, JigsawSpec, SITEMAP_MAX, SiteMap } from "../src/models";
import { memoryImages, memoryJigsaws, memoryPieces, memoryUsers } from "./memory-plays";

// What a search engine is told of the site (`/sitemap.xml`): only what the front page shows everybody, and the guide. Never what is private, hidden, owner public, or inside a package (its tile stands for it).

const packageDoc = (id: string, visibility: string | undefined): FeedItemData => ({ id, kind: "package", ownerUid: "ann", visibility, masterLanguage: "en", title: id, createdAt: 1, status: "active", texts: [{ language: "en", title: id, by: "author" }] }) as unknown as FeedItemData;
const feed = (items: FeedItemData[]) => ({ list: async () => items, get: async (id: string) => items.find((i) => i.id === id) ?? null }) as unknown as FeedStore;
const picture = (id: string, ownerUid: string, visibility: string | undefined, extra: Record<string, unknown> = {}): JigsawSpec =>
  ({ id, ownerUid, visibility, kind: "picture", name: id, width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], createdAt: Date.UTC(2026, 11, 1), language: "en", ...extra }) as unknown as JigsawSpec;

const SITE = "https://site.test";

function setup() {
  const pictures = [
    picture("front", "ann", undefined),
    picture("edited", "ann", "everyone", { pictureAt: Date.UTC(2026, 11, 20) }),
    picture("open", "ann", "shared"),
    picture("secret", "ann", "owner"),
    picture("gone", "ann", "hidden"),
    picture("inside", "ann", undefined, { packageId: "summer" }),
    picture("other", "cat", undefined), // cat has no logon: no page of its own
  ];
  const users = memoryUsers("ann", "bob", "cat");
  const get = users.get.bind(users);
  const list = users.list.bind(users);
  const verified = <T extends { id: string }>(u: T): T => (u.id === "cat" ? u : ({ ...u, protected: true } as T));
  users.get = async (id) => {
    const found = await get(id);
    return found && verified(found);
  };
  users.list = async () => (await list()).map(verified);
  const app = createJigsawApp({
    users,
    levels: { of: async () => "user", forget() {} },
    jigsaw: { ...memoryJigsaws(), list: async () => pictures, get: async (id: string) => pictures.find((p) => p.id === id) ?? null } as never,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    jigsawSearch: { load: async () => pictures as never, ofOwner: async (u) => pictures.filter((p) => p.ownerUid === u) as never, forget() {} },
    feedInfo: feed([]),
    feedOffers: feed([]),
    feedPackages: feed([packageDoc("summer", undefined), packageDoc("mine", "owner"), packageDoc("secret", "hidden"), packageDoc("friends", "shared")]),
    packagePictures: { list: async () => [] },
    site: SITE,
  });
  return { app };
}

/** the addresses the file lists */
const locs = (xml: string): string[] => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replace(SITE, ""));

describe("the sitemap", () => {
  it("lists the guide, the front page's pictures and packages and the accounts that have a page, and nothing else", async () => {
    const { app } = setup();
    const got = await request(app).get("/sitemap.xml");
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("application/xml");
    const found = locs(got.text);
    expect(found).toEqual(expect.arrayContaining(SiteMap.fixed().map((e) => e.path)));
    expect(found).toContain("/play/pictureview/front");
    expect(found).toContain("/play/pictureview/edited");
    expect(found).toContain("/play/package/summer");
    expect(found).toContain("/play/ann/list");
    // owner public, private, hidden, in a package: not listed; an account with no logon has no page
    for (const never of ["open", "secret", "gone", "inside"]) expect(found).not.toContain(`/play/pictureview/${never}`);
    for (const never of ["mine", "secret", "friends"]) expect(found).not.toContain(`/play/package/${never}`);
    expect(found).not.toContain("/play/cat/list");
    expect(found).not.toContain("/play/bob/list"); // owns nothing on the front page
    // an address is nowhere told twice
    expect(new Set(found).size).toBe(found.length);
  });

  it("says when a picture last changed", async () => {
    const { app } = setup();
    const text = (await request(app).get("/sitemap.xml")).text;
    expect(text).toContain(`<loc>${SITE}/play/pictureview/edited</loc><lastmod>2026-12-20</lastmod>`);
    expect(text).toContain(`<loc>${SITE}/play/pictureview/front</loc><lastmod>2026-12-01</lastmod>`);
  });

  it("is kept by the browser and the CDN for an hour", async () => {
    const { app } = setup();
    expect((await request(app).get("/sitemap.xml")).headers["cache-control"]).toBe("public, max-age=3600");
  });
});

describe("the file of the sitemap", () => {
  it("writes a name that needs it safe for XML and an address once", () => {
    const xml = SiteMap.xml(SITE, [{ path: "/play/a&b/list" }, { path: "/play/a&b/list" }]);
    expect(xml).toContain("<loc>https://site.test/play/a&#38;b/list</loc>");
    expect(locs(xml)).toHaveLength(1);
  });

  it("holds no more than a search engine takes", () => {
    const many = Array.from({ length: SITEMAP_MAX + 5 }, (_, i) => ({ path: `/play/pictureview/${i}` }));
    expect(locs(SiteMap.xml(SITE, many))).toHaveLength(SITEMAP_MAX);
  });

  it("encodes an alias, so a space or a slash cannot make another address", () => {
    const [entry] = SiteMap.accounts([picture("p", "u1", undefined) as never], [{ id: "u1", username: "a b/c" }], () => true);
    expect(entry.path).toBe("/play/a%20b%2Fc/list");
  });
});
