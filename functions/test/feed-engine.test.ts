import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import type { FeedStore, PackagePictures } from "../src/jigsaw/jigsaw-feed";
import type { Translator } from "../src/jigsaw/translator";
import { BoughtPackage, FeedItemData, FeedItemInput, JigsawSpec, UserLevel } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// The home page as the service decides it (`FeedEngine`, `GET /jigsaw-search/home`), through the whole app: who sees what, what each choice of the filter gives, and that reading page by page is the same as
// all of it at once. The rules of the places are tested by themselves in `home-feed.test.ts`.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 100 * DAY;

function memoryFeed(): FeedStore {
  const all = new Map<string, FeedItemData>();
  let n = 0;
  const id = () => `t${Math.random().toString(36).slice(2, 8)}${++n}`;
  return {
    async list() {
      return [...all.values()].reverse();
    },
    async get(key) {
      return all.get(key) ?? null;
    },
    async add(input: FeedItemInput) {
      const item = { ...input, id: id(), createdAt: NOW } as FeedItemData;
      all.set(item.id, item);
      return item;
    },
    async update(key, input) {
      const before = all.get(key);
      if (!before) return null;
      const item = { ...input, id: key, createdAt: before.createdAt } as FeedItemData;
      all.set(key, item);
      return item;
    },
    async remove(key) {
      return all.delete(key);
    },
  };
}

const translator: Translator = { translate: async (words, _from, to) => ({ made: Object.fromEntries(to.map((l) => [l, { title: `${words.title} ${l}` }])) }) };

type Entry = { picture?: JigsawSpec; tile?: FeedItemData; at?: number };

/** A home page with: public and private and hidden pictures and a ready jigsaw, packages of every state, an information and an offer. */
async function setup() {
  const levels: Record<string, UserLevel> = { boss: "admin", pub: "publisher", pub2: "publisher", plain: "user" };
  const jigsaws = memoryJigsaws();
  const bought = new Map<string, BoughtPackage[]>();
  const favorites = new Map<string, string[]>();
  const packagePictures: PackagePictures = { list: async (packageId) => ((await jigsaws.list()) as JigsawSpec[]).filter((j) => j.packageId === packageId) };
  const plays = memoryPlays();
  const app = createJigsawApp({ follows: memoryFollows(),
    users: memoryUsers("boss", "pub", "pub2", "plain"),
    levels: { of: async (who) => levels[who ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    jigsawImages: memoryImages(),
    jigsawOriginals: memoryImages(),
    plays,
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    accountPictures: memoryImages(),
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    feedInfo: memoryFeed(),
    feedOffers: memoryFeed(),
    feedPackages: memoryFeed(),
    packagePictures,
    bought: {
      list: async (who) => bought.get(who) ?? [],
      add: async (who, one) => void bought.set(who, [...(bought.get(who) ?? []), one]),
    },
    favorites: { list: async (who) => favorites.get(who) ?? [], add: async (who, id) => void favorites.set(who, [...(favorites.get(who) ?? []), id]), remove: async () => {}, removeAllOf: async () => {} },
    translator,
    tokenUsage: { add: async (_who, u) => ({ ...u, id: "u" }), list: async () => [] },
    random: () => 0,
    now: () => NOW,
  });
  const call = (method: "get" | "post" | "put", path: string, as?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    return r;
  };
  // (made by the admin, for the account: an account that is open to everyone may only upload a few)
  const make = async (as: string, name: string, extra: Record<string, unknown> = {}) => {
    const res = await call("post", "/jigsaw", "boss").send({ name, kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: as, ...extra });
    expect(res.status, `${name}: ${res.body.error}`).toBe(201);
    return res.body as JigsawSpec;
  };
  const tile = async (kind: "info" | "offers" | "packages", as: string, title: string, extra: Record<string, unknown> = {}) => {
    const res = await call("post", `/jigsaw-${kind}`, as).send({ masterLanguage: "en", title, ...(kind === "packages" ? {} : { text: "Words" }), visibility: "everyone", ...(kind === "offers" ? { label: "-10 %", link: "https://example.com" } : {}), ...extra });
    expect(res.status, `${title}: ${res.body.error}`).toBe(201);
    return res.body.item.id as string;
  };

  // twelve public pictures, of two accounts; the newest is made last
  const open: JigsawSpec[] = [];
  for (let i = 0; i < 12; i++) open.push(await make(i % 3 ? "pub" : "boss", `Open ${i}`, { visibility: "everyone", ...(i < 4 ? { categories: ["nature"] } : {}) }));
  const secret = await make("pub", "Secret", { visibility: "owner" });
  const hidden = await make("pub", "Hidden", { visibility: "hidden" });
  const ready = await make("boss", "Ready", { kind: "jigsaw", gridSize: 50, visibility: "everyone" });
  // packages: one with pictures, one more, an empty one, a private one, a hidden one, an expired one and one that is not yet shown
  const summer = await tile("packages", "pub", "Summer", { categories: ["nature"] });
  const winter = await tile("packages", "pub", "Winter");
  const empty = await tile("packages", "pub", "Empty");
  const mineOnly = await tile("packages", "pub", "Mine only", { visibility: "owner" });
  const off = await tile("packages", "pub", "Off", { visibility: "hidden" });
  const past = await tile("packages", "pub", "Past", { to: 5 * DAY });
  const future = await tile("packages", "pub", "Future", { from: 200 * DAY });
  const inSummer = await make("pub", "In summer", { packageId: summer, visibility: undefined });
  const inWinter = await make("pub", "In winter", { packageId: winter, visibility: undefined });
  for (const id of [mineOnly, off, past, future]) await make("pub", `In ${id}`, { packageId: id, visibility: undefined });
  const note = await tile("info", "boss", "Note");
  const sale = await tile("offers", "boss", "Sale");

  const home = async (as?: string, query = "") => {
    const res = await call("get", `/jigsaw-search/home?limit=100${query}`, as);
    expect(res.status, res.body.error).toBe(200);
    return res.body as { entries: Entry[]; total: number; hasMore: boolean };
  };
  const names = (answer: { entries: Entry[] }) => answer.entries.flatMap((e) => (e.picture ? [e.picture.name] : [])).sort();
  const tiles = (answer: { entries: Entry[] }, kind = "package") => [...new Set(answer.entries.flatMap((e) => (e.tile?.kind === kind ? [e.tile.id] : [])))].sort();
  return { make, call, home, names, tiles, bought, favorites, jigsaws, plays, ids: { summer, winter, empty, mineOnly, off, past, future, note, sale }, pictures: { open, secret, hidden, ready, inSummer, inWinter } };
}

const OPEN = (extra: string[] = []) => [...Array.from({ length: 12 }, (_, i) => `Open ${i}`), "Ready", ...extra].sort();

describe("what a person finds on the home page", () => {
  it("sends the words of the tiles only in the language that is asked for (and the one they were written in), and all of them when none is", async () => {
    const t = await setup();
    const languages = (answer: { entries: Entry[] }) => [...new Set(answer.entries.flatMap((e) => (e.tile?.kind === "info" ? (e.tile as unknown as { texts: { language: string }[] }).texts.map((x) => x.language) : [])))].sort();
    expect(languages(await t.home()).length).toBeGreaterThan(2);
    expect(languages(await t.home(undefined, "&language=de"))).toEqual(["de", "en"]);
    expect(languages(await t.home(undefined, "&language=en"))).toEqual(["en"]);
    expect((await t.call("get", "/jigsaw-search/home?language=xx")).status).toBe(400);
  });

  it("marks a picture with two finished games or more with their number (one going or only opened does not count), and no other", async () => {
    const t = await setup();
    const round = (fresh?: true) => ({ userId: "plain", userName: "Plain", status: "solved", total: 20, startedAt: 1, ...(fresh ? { fresh } : { updatedAt: 2 }) }) as never;
    const [one, two, three, opened] = t.pictures.open;
    for (const [picture, played] of [[one, 1], [two, 2], [three, 3]] as const) for (let i = 0; i < played; i++) await t.plays.create(picture.id, round(), {} as never);
    await t.plays.create(opened.id, round(true), {} as never);
    await t.plays.create(opened.id, round(true), {} as never);
    for (let i = 0; i < 2; i++) await t.plays.create(opened.id, { userId: "plain", userName: "Plain", status: "active", total: 20, startedAt: 1, updatedAt: 2 } as never, {} as never); // going: not counted
    const answer = await t.home();
    const rounds = (name: string) => answer.entries.find((e) => e.picture?.name === name)?.picture as (JigsawSpec & { rounds?: number }) | undefined;
    expect(rounds(one.name)?.rounds).toBeUndefined();
    expect(rounds(two.name)?.rounds).toBe(2);
    expect(rounds(three.name)?.rounds).toBe(3);
    expect(rounds(opened.name)?.rounds).toBeUndefined();
    expect(rounds(t.pictures.open[4].name)?.rounds).toBeUndefined();
    // only the starred ones: the pictures with two rounds or more, and no others (what else is chosen still narrows them, and the counts follow)
    const starred = await t.home(undefined, "&starred=true");
    expect(t.names(starred)).toEqual([two.name, three.name].sort());
    expect(starred.total).toBe(2);
    expect((await t.call("get", "/jigsaw-search/home?starred=maybe")).status).toBe(400);
  });

  it("counts only public finished games for the star: a private one, one going, or one of an account without a name, is not counted, though the picture still counts as played", async () => {
    const t = await setup();
    const round = (userId: string, extra: Record<string, unknown> = {}) => ({ userId, userName: userId, status: "solved", total: 20, startedAt: 1, updatedAt: 2, ...extra }) as never;
    const [two, one] = t.pictures.open;
    for (const extra of [{}, {}, { private: true }, { status: "active" }]) await t.plays.create(two.id, round("plain", extra), {} as never);
    for (const extra of [{}, { private: true }, { userName: "" }]) await t.plays.create(one.id, round("plain", extra), {} as never);
    const answer = await t.home();
    const rounds = (name: string) => (answer.entries.find((e) => e.picture?.name === name)?.picture as (JigsawSpec & { rounds?: number }) | undefined)?.rounds;
    expect(rounds(two.name)).toBe(2); // the private one is not counted
    expect(rounds(one.name)).toBeUndefined(); // one public round alone: no star
    expect(t.names(await t.home("plain", "&starred=true"))).toEqual([two.name]); // the player's own private rounds do not count either
    expect((await t.call("get", `/jigsaw/${two.id}/plays/summary`)).body).toEqual({ played: true, rounds: 2, players: 1 });
    expect((await t.call("get", `/jigsaw/${one.id}/plays/summary`)).body).toEqual({ played: true, rounds: 1, players: 1 });
  });

  it("for nobody: the public pictures; no private, no hidden one, none of a package; the packages that are on show and have pictures", async () => {
    const t = await setup();
    const answer = await t.home();
    expect(t.names(answer)).toEqual(OPEN());
    expect(answer.total).toBe(13);
    expect(t.tiles(answer)).toEqual([t.ids.summer, t.ids.winter].sort());
    expect(t.tiles(answer, "info")).toEqual([t.ids.note]);
    expect(t.tiles(answer, "offer")).toEqual([t.ids.sale]);
  });

  it("the basic rule: only public things, whoever asks. Not a private or hidden picture or package, not even for who made it or for an admin; no picture of a package they made", async () => {
    const t = await setup();
    for (const as of ["pub", "boss"]) {
      const answer = await t.home(as);
      expect(t.names(answer), as).toEqual(OPEN());
      expect(t.tiles(answer), as).toEqual([t.ids.summer, t.ids.winter].sort());
      expect(t.tiles(answer, "info"), as).toEqual([t.ids.note]);
      expect(t.tiles(answer, "offer"), as).toEqual([t.ids.sale]);
    }
  });

  it("the basic rule holds for a private or hidden information or offer too: only its owner has it, in their own lists, and never on the home page", async () => {
    const t = await setup();
    const quiet = await t.call("post", "/jigsaw-info", "boss").send({ masterLanguage: "en", title: "Draft", text: "Words", visibility: "owner" });
    expect(quiet.status, quiet.body.error).toBe(201);
    const off = await t.call("post", "/jigsaw-offers", "boss").send({ masterLanguage: "en", title: "Gone", text: "Words", label: "-5 %", link: "https://example.com", visibility: "hidden" });
    expect(off.status, off.body.error).toBe(201);
    for (const as of [undefined, "pub", "boss"]) expect(t.tiles(await t.home(as), "info"), String(as)).toEqual([t.ids.note]);
    expect(((await t.call("get", "/jigsaw-info", "boss")).body.items as { id: string }[]).map((i) => i.id)).toContain(quiet.body.item.id);
  });

  it("the basic rule holds under Favorites, Solved and Starred: a private picture is not listed there either, for its owner", async () => {
    const t = await setup();
    const round = (userId: string) => ({ userId, userName: userId, status: "solved", total: 20, startedAt: 1, updatedAt: 2 }) as never;
    for (const picture of [t.pictures.secret, t.pictures.open[3]]) for (const who of ["pub", "plain"]) await t.plays.create(picture.id, round(who), {} as never); // (the counts of rounds are kept for a while: made before the first question)
    t.favorites.set("pub", [t.pictures.secret.id, t.pictures.open[2].id]);
    expect(t.names(await t.home("pub", "&favorites=true"))).toEqual(["Open 2"]);
    expect(t.names(await t.home("pub", "&starred=true"))).toEqual(["Open 3"]);
  });

  it("for another publisher: nothing of theirs that is private or in a package", async () => {
    const t = await setup();
    const answer = await t.home("pub2");
    expect(t.names(answer)).toEqual(OPEN());
    expect(t.tiles(answer)).toEqual([t.ids.summer, t.ids.winter].sort());
  });

  it("for who has added a package: its pictures among the others, and the package is not offered again; also when it is not on show any more", async () => {
    const t = await setup();
    for (const id of [t.ids.summer, t.ids.past]) t.bought.set("plain", [...(t.bought.get("plain") ?? []), { packageId: id, boughtAt: NOW, price: 0, paid: true }]); // as buying keeps it (who may buy is tested with the buying)
    const answer = await t.home("plain");
    expect(t.names(answer)).toEqual(OPEN(["In summer", `In ${t.ids.past}`]));
    expect(t.tiles(answer)).toEqual([t.ids.winter]);
    const made = answer.entries.flatMap((e) => (e.picture ? [e.picture.createdAt] : []));
    expect(made).toEqual([...made].sort((x, y) => y - x)); // in one order, the newest first, whatever package they are in
  });

  it("for who made a package and has added it too: still the package, not its pictures", async () => {
    const t = await setup();
    t.bought.set("pub", [{ packageId: t.ids.summer, boughtAt: NOW, price: 0, paid: true }]);
    const answer = await t.home("pub");
    expect(t.names(answer)).toEqual(OPEN());
    expect(t.tiles(answer)).toEqual([t.ids.summer, t.ids.winter].sort());
  });

  it("always has the person's own public packages, however few pictures there are to mix them among", async () => {
    const t = await setup();
    const answer = await t.home("pub", "&kinds=package"); // no picture: too few to part two packages
    expect(t.names(answer)).toEqual([]);
    expect(t.tiles(answer)).toEqual([t.ids.summer, t.ids.winter].sort());
  });

  it("lists a picture of a package under My favorites, for who has the package", async () => {
    const t = await setup();
    for (const who of ["plain", "pub2"]) t.favorites.set(who, [t.pictures.inSummer.id]);
    t.bought.set("plain", [{ packageId: t.ids.summer, boughtAt: NOW, price: 0, paid: true }]);
    expect(t.names(await t.home("pub2", "&favorites=true"))).toEqual([]); // not theirs to play: not theirs to list
    expect(t.names(await t.home("plain", "&favorites=true"))).toEqual(["In summer"]);
    expect(t.names(await t.home("plain"))).toEqual(OPEN(["In summer"]));
  });

  it("sends a package with how many pictures it shows and one of them to look at, and a picture with what a card needs", async () => {
    const t = await setup();
    const answer = await t.home();
    const summer = answer.entries.find((e) => e.tile?.id === t.ids.summer)!.tile!;
    expect(summer.pictureCount).toBe(1);
    expect(summer.coverIds).toEqual([t.pictures.inSummer.id]);
    const first = answer.entries.find((e) => e.picture)!.picture!;
    expect(first).toMatchObject({ id: expect.any(String), name: expect.any(String), width: 200, height: 150 });
  });
});

describe("each choice of the filter", () => {
  it("Picture: the pictures, also the ready jigsaw is not (it is the other kind), and no package tile", async () => {
    const t = await setup();
    const answer = await t.home("pub", "&kinds=picture");
    expect(t.names(answer)).toEqual(OPEN().filter((n) => n !== "Ready"));
    expect(t.tiles(answer)).toEqual([]);
    expect(t.tiles(answer, "info")).toEqual([t.ids.note]); // information and offers are not content: never filtered
  });

  it("Picture and Ready jigsaw together: all the pictures and no package; none or all three: everything", async () => {
    const t = await setup();
    const both = await t.home("pub", "&kinds=picture,jigsaw");
    expect(t.names(both)).toEqual(OPEN());
    expect(t.tiles(both)).toEqual([]);
    const all = await t.home("pub", "&kinds=picture,jigsaw,package");
    expect(t.names(all)).toEqual(OPEN());
    expect(t.tiles(all)).toEqual([t.ids.summer, t.ids.winter].sort());
    expect(t.names(await t.home("pub", "&kinds=jigsaw"))).toEqual(["Ready"]);
  });

  it("From my packages: the pictures of the packages the person has added, and no package tile, no picture of a package they made, none for who has added none", async () => {
    const t = await setup();
    t.bought.set("plain", [{ packageId: t.ids.summer, boughtAt: NOW, price: 0, paid: true }]);
    const mine = await t.home("plain", "&kinds=addedPackage");
    expect(t.names(mine)).toEqual(["In summer"]);
    expect(t.tiles(mine)).toEqual([]);
    expect(t.names(await t.home("plain", "&kinds=picture,addedPackage"))).toEqual(OPEN(["In summer"]).filter((n) => n !== "Ready")); // the ready cut is the other kind
    expect(t.names(await t.home("pub2", "&kinds=addedPackage"))).toEqual([]); // has added none
    expect(t.names(await t.home(undefined, "&kinds=addedPackage"))).toEqual([]); // a visitor
    t.bought.set("pub", [{ packageId: t.ids.summer, boughtAt: NOW, price: 0, paid: true }]);
    expect(t.names(await t.home("pub", "&kinds=addedPackage"))).toEqual([]); // a package they made stands as its tile, not as its pictures
    const counts = async (as?: string) => ((await t.call("get", "/jigsaw-search/facets", as)).body as { kinds: Record<string, number> }).kinds;
    expect((await counts("plain"))["addedPackage"]).toBe(1);
    expect((await counts("pub2"))["addedPackage"]).toBeUndefined(); // so it is not offered
    expect((await counts())["addedPackage"]).toBeUndefined();
  });

  it("there is no choice of public or private: the home page is public only, and a kind that is not one is refused", async () => {
    const t = await setup();
    for (const query of ["kinds=private", "kinds=public", "kinds=hidden"]) {
      expect((await t.call("get", `/jigsaw-search/home?${query}`, "pub")).status, query).toBe(400);
      expect((await t.call("get", `/jigsaw-search/facets?${query}`, "pub")).status, query).toBe(400);
    }
  });

  it("Package: the packages, all of them, and no picture", async () => {
    const t = await setup();
    for (const as of [undefined, "pub2"]) {
      const answer = await t.home(as, "&kinds=package");
      expect(t.names(answer)).toEqual([]);
      expect(answer.total).toBe(0);
      expect(t.tiles(answer), String(as)).toEqual([t.ids.summer, t.ids.winter].sort());
    }
  });

  it("a publisher: what they published, their packages too, and the counts say who has what", async () => {
    const t = await setup();
    const counts = async (query = "") => ((await t.call("get", `/jigsaw-search/facets?${query}`)).body as { owners: { id: string; count: number }[] }).owners;
    // pub has the two packages beside their public pictures; boss has pictures only
    const pubPictures = (await t.home(undefined, "&owners=pub")).total;
    const owners = await counts();
    const [pub, boss] = ["pub", "boss"];
    expect(owners.find((o) => o.id === pub)?.count).toBe(pubPictures + 2);
    expect(owners.find((o) => o.id === boss)?.count).toBe((await t.home(undefined, "&owners=boss")).total);
    expect((await t.home(undefined, `&owners=${pub}`)).total).toBe(pubPictures); // and what is told can be asked by
    expect(await counts("owners=boss")).toEqual(owners); // the choice of publisher does not take the others away
    expect((await counts("kinds=package")).map((o) => [o.id, o.count])).toEqual([[pub, 2]]);
  });

  it("a category: the pictures and the packages in it", async () => {
    const t = await setup();
    const answer = await t.home(undefined, "&categories=nature");
    expect(t.names(answer)).toEqual(["Open 0", "Open 1", "Open 2", "Open 3"]);
    expect(t.tiles(answer)).toEqual([t.ids.summer]);
  });

  it("words: the pictures and the packages that have them", async () => {
    const t = await setup();
    const answer = await t.home(undefined, "&text=winter");
    expect(t.names(answer)).toEqual([]);
    expect(t.tiles(answer)).toEqual([t.ids.winter]);
  });

  it("only ready jigsaws, or a size: no package", async () => {
    const t = await setup();
    const ready = await t.home(undefined, "&kinds=jigsaw");
    expect(t.names(ready)).toEqual(["Ready"]);
    expect(t.tiles(ready)).toEqual([]);
    expect(t.tiles(await t.home(undefined, "&sizes=small"))).toEqual([]);
  });

  it("my favorites: only them, and no package", async () => {
    const t = await setup();
    t.favorites.set("plain", [t.pictures.open[2].id]);
    const answer = await t.home("plain", "&favorites=true");
    expect(t.names(answer)).toEqual(["Open 2"]);
    expect(t.tiles(answer)).toEqual([]);
  });

  it("who made it: their pictures and their packages", async () => {
    const t = await setup();
    const boss = await t.home(undefined, "&owners=boss");
    expect(t.names(boss)).toEqual(["Open 0", "Open 3", "Open 6", "Open 9", "Ready"]);
    expect(t.tiles(boss)).toEqual([]);
    expect(t.tiles(await t.home(undefined, "&owners=pub"))).toEqual([t.ids.summer, t.ids.winter].sort());
  });

  it("agrees with the counts of the filter, whoever asks", async () => {
    const t = await setup();
    for (const as of [undefined, "pub", "plain"]) {
      for (const query of ["", "&kinds=picture", "&kinds=package", "&categories=nature", "&kinds=jigsaw", "&text=open"]) {
        const home = await t.home(as, query);
        const facets = (await t.call("get", `/jigsaw-search/facets?limit=100${query}`, as)).body as { total: number; packages: number };
        expect(home.total, `${as} ${query}`).toBe(t.names(home).length);
        expect(facets.total, `${as} ${query}`).toBe(home.total);
        expect(facets.packages, `${as} ${query}`).toBe(t.tiles(home).length);
      }
    }
  });
});

describe("reading the home page", () => {
  const read = async (t: Awaited<ReturnType<typeof setup>>, size: number, as?: string) => {
    const entries: Entry[] = [];
    for (let page = 1; ; page++) {
      const res = await t.call("get", `/jigsaw-search/home?limit=${size}&page=${page}`, as);
      expect(res.status, res.body.error).toBe(200);
      entries.push(...(res.body.entries as Entry[]));
      if (!res.body.hasMore) return entries;
    }
  };
  const line = (entries: Entry[]) => entries.map((e) => (e.picture ? e.picture.id : `${e.tile!.id}@${e.at}`)).join(" ");

  it("page by page is the same as all at once, so nothing moves or comes twice while one scrolls", async () => {
    const t = await setup();
    for (const as of [undefined, "pub"]) {
      const all = line(await read(t, 100, as));
      for (const size of [1, 3, 4, 5]) expect(line(await read(t, size, as)), `${as}, pages of ${size}`).toBe(all);
    }
  });

  it("has each package once, and never two after each other", async () => {
    const t = await setup();
    const entries = await read(t, 5);
    const packages = entries.filter((e) => e.tile?.kind === "package");
    expect(packages.map((e) => e.tile!.id).sort()).toEqual([t.ids.summer, t.ids.winter].sort());
    expect(entries.some((e, i) => i > 0 && e.tile?.kind === "package" && entries[i - 1].tile?.kind === "package")).toBe(false);
  });

  it("gives the newest picture first", async () => {
    const t = await setup();
    const pictures = (await t.home()).entries.flatMap((e) => (e.picture ? [e.picture.createdAt] : []));
    expect(pictures).toEqual([...pictures].sort((a, b) => b - a));
  });

  it("with a seed the order is shaken a little: the same pictures, the same order for the same seed, and page by page is still the same as all at once", async () => {
    const t = await setup();
    const readSeeded = async (size: number, seed: number, as?: string) => {
      const entries: Entry[] = [];
      for (let page = 1; ; page++) {
        const res = await t.call("get", `/jigsaw-search/home?limit=${size}&page=${page}&seed=${seed}`, as);
        expect(res.status, res.body.error).toBe(200);
        entries.push(...(res.body.entries as Entry[]));
        if (!res.body.hasMore) return entries;
      }
    };
    const pictures = (entries: Entry[]) => entries.flatMap((e) => (e.picture ? [e.picture.id] : []));
    const plain = await read(t, 100);
    for (const as of [undefined, "pub"]) {
      const all = line(await readSeeded(100, 7, as));
      for (const size of [1, 3, 4, 5]) expect(line(await readSeeded(size, 7, as)), `${as}, pages of ${size}`).toBe(all);
    }
    // all the pictures are made at the same time here, so the seed puts them in another order, and another seed in yet another
    const orders = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const seeded = await readSeeded(100, seed);
      expect(pictures(seeded).sort()).toEqual(pictures(plain).sort());
      orders.add(pictures(seeded).join(" "));
    }
    expect(orders.has(pictures(plain).join(" ")) ? orders.size - 1 : orders.size).toBeGreaterThanOrEqual(5);
    // two packages are still never together
    const seeded = await readSeeded(5, 3);
    expect(seeded.some((e, i) => i > 0 && e.tile?.kind === "package" && seeded[i - 1].tile?.kind === "package")).toBe(false);
  });

  it("refuses a question that is not one", async () => {
    const t = await setup();
    for (const query of ["limit=0", "limit=1000", "page=0", "kinds=hidden", "seed=0", "seed=abc", "seed=2147483648", "seed=1.5"]) {
      expect((await t.call("get", `/jigsaw-search/home?${query}`)).status, query).toBe(400);
    }
    expect((await t.call("get", "/jigsaw-search/home")).status).toBe(200);
  });
});

describe("a package and the places of its pictures", () => {
  it("is found, and counted, by where the pictures in it are from, also with no place of its own", async () => {
    const t = await setup();
    await t.make("pub", "In Pushkar", { packageId: t.ids.winter, visibility: undefined, location: "IN", place: "Pushkar" });
    expect(t.tiles(await t.home(undefined, "&locations=IN"))).toEqual([t.ids.winter]);
    expect(t.tiles(await t.home(undefined, "&locations=IN%2FPushkar"))).toEqual([t.ids.winter]);
    expect(t.tiles(await t.home(undefined, "&locations=FR"))).toEqual([]);
    const facets = (await t.call("get", "/jigsaw-search/facets")).body;
    expect(facets.locations).toMatchObject({ IN: 1, "IN/Pushkar": 1 });
    // the places of the pictures are only looked in, never sent
    expect(JSON.stringify((await t.home()).entries)).not.toContain("pictureLocations");
  });

  it("is on the map at those places, with the pictures everybody sees, whatever place is chosen", async () => {
    const t = await setup();
    const point = { lat: 26.5, lon: 74.6 };
    await t.make("pub", "In Pushkar", { packageId: t.ids.winter, visibility: undefined, location: "IN", place: "Pushkar", point });
    await t.make("pub", "Out in Pushkar", { visibility: "everyone", location: "IN", place: "Pushkar", point });
    await t.make("pub", "Mine in Pushkar", { visibility: "owner", location: "IN", place: "Pushkar", point });
    const pins = async (query = "") => (await t.call("get", `/jigsaw-search/facets?${query}`, "pub")).body.pins as unknown;
    const there = { countries: [{ key: "IN", pictures: 1, packages: 1, point }], places: [{ key: "IN/Pushkar", pictures: 1, packages: 1, point }] };
    expect(await pins()).toEqual(there);
    expect(await pins("locations=FR")).toEqual(there);
    // the rest of what is chosen narrows it
    expect(await pins("categories=nature")).toEqual({ countries: [], places: [] });
  });
});
