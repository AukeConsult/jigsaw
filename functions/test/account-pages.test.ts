import request from "supertest";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { accountCard } from "../src/jigsaw/account-card";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import { FeedItemData, JigsawSpec, PlaySpec, SHARE_CARD, SharePage } from "../src/models";
import { TEST_KEY_SECRET, memoryChallenges, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// The pages of one account (`/play/<alias>/list`, `/rounds`): what of its own everybody sees there, and the preview of a shared one.

const packageDoc = (id: string, ownerUid: string, visibility: string | undefined): FeedItemData => ({ id, kind: "package", ownerUid, visibility, masterLanguage: "en", title: id, createdAt: 1, status: "active", texts: [{ language: "en", title: id, by: "author" }] }) as unknown as FeedItemData;
const feed = (items: FeedItemData[]) => ({ list: async () => items, get: async (id: string) => items.find((i) => i.id === id) ?? null }) as unknown as FeedStore;

const picture = (id: string, ownerUid: string, visibility: string | undefined, extra: Record<string, unknown> = {}): JigsawSpec =>
  ({ id, ownerUid, visibility, kind: "picture", name: id, width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], createdAt: 1, language: "en", ...extra }) as unknown as JigsawSpec;

function setup(level: "publisher" | "user" = "publisher") {
  const pictures = [
    picture("front", "ann", undefined),
    picture("open", "ann", "shared"),
    picture("secret", "ann", "owner"),
    picture("gone", "ann", "hidden"),
    picture("inside", "ann", "shared", { packageId: "summer" }),
    picture("other", "bob", undefined),
    picture("try", "cat", "shared"),
  ];
  const users = memoryUsers("ann", "bob", "cat");
  const get = users.get.bind(users);
  // ann and bob have a logon, cat has none (the flag the page is told, so the gate of this test asks nobody for a token)
  users.get = async (id) => {
    const found = await get(id);
    return found && id !== "cat" ? ({ ...found, protected: true } as typeof found) : found;
  };
  const jigsaws = { ...memoryJigsaws(), list: async () => pictures, get: async (id: string) => pictures.find((p) => p.id === id) ?? null, byIds: async (ids: readonly string[]) => pictures.filter((p) => ids.includes(p.id!)) };
  const plays = memoryPlays();
  const challenges = memoryChallenges();
  const packages = [packageDoc("summer", "ann", "shared"), packageDoc("mine", "ann", "owner"), packageDoc("theirs", "bob", undefined)];
  const packagePictures: PackagePictures = { list: async (packageId) => pictures.filter((p) => p.packageId === packageId) };
  const accountPictures = memoryImages();
  const favored = new Map<string, string[]>();
  const app = createJigsawApp({
    users,
    levels: { of: async (who) => (who === "ann" ? level : "user"), forget() {} },
    jigsaw: jigsaws as never,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    plays,
    challenges,
    shareSecret: TEST_KEY_SECRET,
    accountPictures,
    shareCard: async (data) => data,
    site: "https://site.test",
    jigsawSearch: { load: async () => pictures as never, ofOwner: async (u) => pictures.filter((p) => p.ownerUid === u) as never, forget() {} },
    feedInfo: feed([]),
    feedOffers: feed([]),
    feedPackages: feed(packages),
    packagePictures,
    bought: { list: async () => [], add: async () => {} },
    favorites: { list: async (who: string) => favored.get(who) ?? [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  const read = async (path: string, as?: string) => {
    const call = request(app).get(`/jigsaw/api${path}`);
    if (as) call.set("X-Jigsaw-User", as);
    return (await call.expect(200)).body;
  };
  const home = async (query: string, as?: string) => {
    const answer = (await read(`/jigsaw-search/home?limit=100${query}`, as)) as { entries: { picture?: JigsawSpec; tile?: FeedItemData }[] };
    return { pictures: answer.entries.flatMap((e) => (e.picture ? [e.picture.id] : [])).sort(), tiles: answer.entries.flatMap((e) => (e.tile ? [e.tile.id] : [])).sort() };
  };
  const round = (jigsawId: string, userId: string, extra: Partial<PlaySpec> = {}) =>
    plays.create(jigsawId, { userId, userName: userId, startedAt: 1, createdAt: 1, updatedAt: 2, status: "solved", elapsedMs: 10, timed: true, ...extra } as never, {} as never);
  return { app, users, read, home, round, plays, challenges, accountPictures, pictures, favored };
}

describe("the pictures and packages of one account", () => {
  it("are its public and owner public ones, the same for everybody: a picture of a package is behind the tile, and nothing private or hidden", async () => {
    const { home } = setup();
    for (const who of [undefined, "bob", "ann"]) expect(await home("&account=ann", who)).toEqual({ pictures: ["front", "open"], tiles: ["summer"] });
    expect(await home("&account=ann&kinds=package")).toEqual({ pictures: [], tiles: ["summer"] });
    expect(await home("")).toMatchObject({ pictures: ["front", "other"] }); // the home page is as before
  });

  it("can be narrowed by the person who looks: the heart to their favorites, the check to what they have solved, the star to what has been played twice; a package has none of them", async () => {
    const { home, round, favored } = setup();
    favored.set("bob", ["open", "other", "secret", "inside"]);
    await round("front", "bob");
    await round("other", "bob");
    await round("open", "ann");
    await round("open", "ann");
    expect(await home("&account=ann&favorites=true", "bob")).toEqual({ pictures: ["open"], tiles: [] });
    expect(await home("&account=ann&solved=true", "bob")).toEqual({ pictures: ["front"], tiles: [] });
    expect(await home("&account=ann&starred=true", "bob")).toEqual({ pictures: ["open"], tiles: [] });
    expect(await home("&account=ann&favorites=true&solved=true", "bob")).toEqual({ pictures: [], tiles: [] });
    // nobody has no favorites and has solved nothing
    for (const query of ["favorites=true", "solved=true"]) expect(await home(`&account=ann&${query}`), query).toEqual({ pictures: [], tiles: [] });
  });

  it("is counted for a filter as it is shown: that account's pictures and packages alone", async () => {
    const { read, app } = setup();
    expect(await read("/jigsaw-search/facets?account=ann")).toMatchObject({ total: 2, packages: 1 });
    expect(await read("/jigsaw-search/facets?account=bob")).toMatchObject({ total: 1 });
    expect((await read("/jigsaw-search/facets")).total).toBe(2); // the home page as before
    await request(app).get("/jigsaw/api/jigsaw-search/facets?account=a%2Fb").expect(400);
  });

  it("is not there for an account without a logon: no pictures, no counts, no games and no card", async () => {
    const { home, read, round, app } = setup();
    await round("try", "bob");
    expect(await home("&account=cat")).toEqual({ pictures: [], tiles: [] });
    expect(await read("/jigsaw-search/facets?account=cat")).toMatchObject({ total: 0 });
    expect((await read("/jigsaw-rounds?account=cat")).games).toEqual([]);
    expect((await request(app).get("/s/u/cat").expect(200)).text).toContain('href="/play/list"');
  });

  it("has no packages for an account that is not a publisher, whose pictures are there as before", async () => {
    const { home } = setup("user");
    expect(await home("&account=ann")).toEqual({ pictures: ["front", "open"], tiles: [] });
  });

  it("is asked for by the id of an account and nothing else", async () => {
    const { app } = setup();
    await request(app).get("/jigsaw/api/jigsaw-search/home?account=a/b").expect(400);
    await request(app).get("/jigsaw/api/jigsaw-rounds?account=a%2Fb").expect(400);
    await request(app).get("/jigsaw/api/jigsaw-challenges?account=a%2Fb").expect(400);
  });
});

describe("the games on one account's pictures", () => {
  it("are the public ones on its public and owner public pictures, whoever played them", async () => {
    const { read, round } = setup();
    await round("front", "bob");
    await round("open", "ann", { updatedAt: 3 });
    await round("secret", "ann");
    await round("front", "bob", { private: true }); // a private game
    await round("front", "bob", { status: "playing" }); // somebody else's unfinished one
    await round("open", "ann", { status: "playing", updatedAt: 1 }); // ann's own unfinished one
    await round("other", "ann"); // ann played it, on another's picture
    const games = (await read("/jigsaw-rounds?account=ann")).games as { jigsaw: { id: string } }[];
    expect(games.map((g) => g.jigsaw.id)).toEqual(["open", "front"]);
    // and whoever asks finds their own unfinished one too, as among everybody's games
    expect((await read("/jigsaw-rounds?account=ann", "ann")).games).toHaveLength(3);
    expect((await read("/jigsaw-rounds?account=bob")).games.map((g: { jigsaw: { id: string } }) => g.jigsaw.id)).toEqual(["other"]);
  });

  it("has the challenges of those pictures alone", async () => {
    const { read, round, challenges } = setup();
    for (const [jigsawId, challengeId] of [["front", "c1"], ["other", "c2"]]) {
      const extra = { challengeId, challengeOwner: "bob" };
      const first = await round(jigsawId, "bob", extra);
      const second = await round(jigsawId, "ann", extra);
      challenges.all.set(`bob/${challengeId}`, { id: challengeId, ownerId: "bob", jigsawId, timed: true, private: false, listedAt: 5, open: { count: 2, lastAt: 5, leadId: first.id, top: [first, second] } } as never);
    }
    const found = (await read("/jigsaw-challenges?account=ann")).challenges as { jigsaw: { id: string } }[];
    expect(found.map((c) => c.jigsaw.id)).toEqual(["front"]);
  });
});

describe("a shared link to an account", () => {
  it("shows its name, what it wrote and its picture, and leads to its page by the alias", async () => {
    const { app, users, accountPictures } = setup();
    await users.update("ann", { name: "Ann Berg", bio: "I like the sea.", pictureAt: 7 });
    await accountPictures.put("ann", await sharp({ create: { width: 40, height: 40, channels: 3, background: "#0000ff" } }).jpeg().toBuffer(), "image/jpeg");
    const alias = (await users.get("ann"))!.username;
    const page = (await request(app).get("/s/u/ann").expect(200)).text;
    expect(page).toContain(`og:title" content="Ann Berg – Karin&#39;s jigsaw"`);
    expect(page).toContain('content="I like the sea."');
    expect(page).toContain('content="https://site.test/s/u/ann/image.jpg"');
    expect(page).toContain(`href="${SharePage.accountPath(alias)}"`);
    await request(app).get("/s/u/ann/image.jpg").expect(200);
  });

  it("is the plain page of the app for an account that is not there, and has a card also for one with no picture of its own", async () => {
    const { app } = setup();
    const none = (await request(app).get("/s/u/nobody").expect(200)).text;
    expect(none).toContain('href="/play/list"');
    const bob = (await request(app).get("/s/u/bob").expect(200)).text;
    expect(bob).toContain("https://site.test/s/u/bob/image.jpg");
    await request(app).get("/s/u/bob/image.jpg").expect(200);
    await request(app).get("/s/u/nobody/image.jpg").expect(404);
  });
});

describe("a picture shared from the feed of an account", () => {
  it("has the preview of the picture and leads to it under that account; one that is not in the feed leads where a picture does", async () => {
    const { app, users, pictures } = setup();
    // (the id of a picture that can be linked to has 8 letters or more)
    pictures.push(picture("in-the-feed", "ann", "shared"), picture("kept-private", "ann", "owner"), picture("in-a-package", "ann", "shared", { packageId: "summer" }));
    const alias = (await users.get("ann"))!.username;
    const page = async (id: string) => (await request(app).get(`/s/${id}/feed`).expect(200)).text;
    const shared = await page("in-the-feed");
    expect(shared).toContain(`href="${SharePage.feedPath(alias, "in-the-feed")}"`);
    expect(shared).toContain('content="https://site.test/s/in-the-feed/feed"');
    expect(shared).toContain('content="https://site.test/s/in-the-feed/image.jpg"');
    for (const id of ["kept-private", "in-a-package"]) expect(await page(id), id).toContain(`href="${SharePage.viewPath(id)}"`);
  });
});

describe("a package shared from the feed of an account", () => {
  it("has a preview of its own and leads to it under that account", async () => {
    const { app, users } = setup();
    const alias = (await users.get("ann"))!.username;
    const page = (await request(app).get("/s/p/summer").expect(200)).text;
    expect(page).toContain('og:title" content="summer"');
    expect(page).toContain('content="https://site.test/s/p/summer/image.jpg"');
    expect(page).toContain(`href="${SharePage.packagePath(alias, "summer")}"`);
    await request(app).get("/s/p/summer/image.jpg").expect(200);
  });

  it("is the plain page of the app for a private one or one that is not there", async () => {
    const { app } = setup();
    for (const id of ["mine", "nothing"]) {
      expect((await request(app).get(`/s/p/${id}`).expect(200)).text, id).toContain('href="/play/list"');
      await request(app).get(`/s/p/${id}/image.jpg`).expect(404);
    }
  });
});

describe("the card of a shared account", () => {
  const red = () => sharp({ create: { width: 300, height: 200, channels: 3, background: "#ff0000" } }).jpeg().toBuffer();
  /** the green of a spot of the card: nearly nothing in a red picture, much in the light ground and panel */
  const green = async (card: Buffer, x: number, y: number) => {
    const { data, info } = await sharp(card).raw().toBuffer({ resolveWithObject: true });
    return data[(y * info.width + x) * info.channels + 1];
  };

  it("is a picture of the shape the social sites show, with the newest pictures under the panel", async () => {
    const card = await accountCard({ name: "Ann <Berg> & Co", about: "I like the sea. ".repeat(20), face: await red(), pictures: [await red(), await red()] });
    expect(await sharp(card).metadata()).toMatchObject({ width: SHARE_CARD.width, height: SHARE_CARD.height, format: "jpeg" });
    expect(card.length).toBeLessThan(300_000);
    expect(await green(card, 300, 450)).toBeLessThan(60);
    expect(await green(card, 900, 450)).toBeLessThan(60);
  });

  it("is the panel alone for an account with no picture of its own and none to show", async () => {
    const card = await accountCard({ name: "Ann", about: "", face: null, pictures: [] });
    expect(await green(card, 300, 550)).toBeGreaterThan(180);
  });
});
