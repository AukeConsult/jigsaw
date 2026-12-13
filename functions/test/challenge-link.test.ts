import request from "supertest";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { JigsawCut, JigsawPieces, JigsawSpec, PlaySpec, Plays, SHARE_CARD, SharePage, UserLevel } from "../src/models";
import { memoryFollows, TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryChallenges, memoryPlays, memoryUsers, noTiles, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// Two rules that belong together.
// 1. **The link of a challenge is the right to it**: whoever holds the id of a round may look at the round and at its picture, and play it, also when both are private. No account and no key are needed.
// 2. **A round of a private (or hidden) picture is never public**: it is listed for its player only.
// The posted links are also followed exactly as they are sent: first as a social site reads them (no account, no header, no script), then as the person who presses them.

const SITE = "https://example.test";
const meta = (html: string, name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1].replaceAll("&#38;", "&");
/** what a site such as Facebook adds to an address it is given */
const added = (address: string) => `${address}${address.includes("?") ? "&" : "?"}fbclid=IwAR0-abc_123`;
const red = sharp({ create: { width: 200, height: 150, channels: 3, background: "#c00000" } }).jpeg().toBuffer();

function setup() {
  const levels: Record<string, UserLevel> = { anna: "publisher", boss: "admin" };
  const jigsaws = memoryJigsaws();
  const pieces = memoryPieces();
  const plays = memoryPlays();
  const images = memoryImages();
  const users = memoryUsers("anna", "bo", "cy", "boss");
  const app = createJigsawApp({ follows: memoryFollows(), challenges: memoryChallenges(),
    users,
    // no token is good, and no translation is made
    logons: { verifier: { verify: async () => { throw new Error("no sign-in"); } }, directory: { gone: async () => [] } },
    translator: { translate: async () => { throw new Error("not here"); } },
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: pieces,
    plays,
    jigsawImages: images,
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    site: SITE, // (the card of a preview is made as the app makes it: none is given)
    bought: { list: async () => [], add: async () => {}, remove: async () => {} },
    feedInfo: noTiles().feedInfo,
    feedOffers: noTiles().feedOffers,
    feedPackages: noTiles().feedPackages,
    jigsawSearch: { load: async () => jigsaws.list() as never, ofOwner: async (u) => (await jigsaws.list()).filter((j) => j.ownerUid === u) as never, forget() {} },
    favorites: { list: async () => [], add: async () => {}, remove: async () => {}, removeAllOf: async () => {} },
  });
  /** a call of the API; `as`: the account that asks, `round`: the id of the round of a challenge link the page holds */
  const call = (method: "get" | "post" | "put" | "patch" | "delete", path: string, as?: string, round?: string) => {
    const r = request(app)[method](`/jigsaw/api${path}`);
    if (as) r.set("X-Jigsaw-User", as);
    if (round) r.set("X-Jigsaw-Round", round);
    return r;
  };
  const picture = async (visibility: string, owner = "anna"): Promise<JigsawSpec> => {
    const made = await call("post", "/jigsaw", owner).send({ name: "Ours", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: owner, visibility });
    expect(made.status).toBe(201);
    await images.put(made.body.id, await red, "image/jpeg");
    return made.body;
  };
  /** a ready jigsaw: cut once */
  const ready = async (visibility: string): Promise<JigsawSpec> => {
    const cut = JigsawCut.cut(200, 150, 50, () => 0.3);
    if ("error" in cut) throw new Error(cut.error);
    const made = await call("post", "/jigsaw", "anna").send({ name: "Ready", width: 200, height: 150, gridSize: 50, gridVisible: false, placed: [], storeWidth: cut.storeWidth, snapPercent: 25, ownerUid: "anna", visibility });
    expect(made.status).toBe(201);
    await pieces.replaceAll(made.body.id, cut.placed.flatMap((p) => JigsawPieces.of(p, cut.columns) ?? []));
    await images.put(made.body.id, await red, "image/jpeg");
    return made.body;
  };
  const [size] = JigsawCut.pieceChoices(200, 150);
  const choice = { columns: size.columns, rows: size.rows, snapPercent: 25 };
  /** a round, started by `who` (a picture takes a choice, a ready jigsaw none) */
  const start = async (jigsaw: JigsawSpec, who = "anna", body: Record<string, unknown> = {}): Promise<PlaySpec> => {
    const made = await call("post", `/jigsaw/${jigsaw.id}/plays`, who).send({ userId: who, ...(jigsaw.kind === "picture" ? choice : {}), ...body });
    expect([200, 201]).toContain(made.status);
    return made.body;
  };
  /** one piece of the round is moved, so it is listed */
  const move = async (jigsawId: string, playId: string, as: string) => {
    const piece = (await call("get", `/jigsaw/${jigsawId}/plays/${playId}`, as)).body.pieces[0];
    expect((await call("patch", `/jigsaw/${jigsawId}/plays/${playId}/positions`, as).send({ moves: [{ id: piece.id, centerX: piece.centerX, centerY: piece.centerY, layer: 2 }] })).status).toBe(200);
  };
  const rounds = (jigsawId: string, as?: string, round?: string) => call("get", `/jigsaw/${jigsawId}/plays`, as, round);
  const imageOf = (id: string) => request(app).get(`/jigsaw/api/jigsaw-image/${id}`);
  /** a stranger: an account without a name, as the app makes one when something is played */
  const stranger = async () => (await call("post", "/jigsaw-users/anonymous").send({ language: "en" })).body.id as string;
  /** What a social site does with a link: it reads the page, reads it again at the address the page gives, and reads the picture the page names. It has nothing but the addresses. */
  const asSocialSite = async (link: string) => {
    const read = (address: string) => request(app).get(address.slice(SITE.length)).set("User-Agent", "facebookexternalhit/1.1");
    const page = await read(added(link));
    expect(page.status).toBe(200);
    const again = await read(meta(page.text, "og:url")!);
    expect(meta(again.text, "og:image")).toBe(meta(page.text, "og:image"));
    const card = await read(meta(page.text, "og:image")!);
    return { card, title: meta(page.text, "og:title"), go: /<a id="go" href="([^"]*)">/.exec(page.text)![1].replaceAll("&#38;", "&") };
  };
  /** the picture of the preview is the card made of the picture: its size, and the red of ours in the middle (not the card of the app) */
  const showsOurPicture = async (card: { status: number; body: Buffer }) => {
    expect(card.status).toBe(200);
    const { data, info } = await sharp(card.body).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([SHARE_CARD.width, SHARE_CARD.height]);
    const middle = (info.height / 2) * info.width * info.channels + (info.width / 2) * info.channels;
    expect(data[middle]).toBeGreaterThan(150);
    expect(data[middle + 1]).toBeLessThan(60);
  };
  return { app, call, picture, ready, start, move, rounds, imageOf, stranger, asSocialSite, showsOurPicture, choice, jigsaws, plays, users };
}

describe("the link of a challenge, on a private picture", () => {
  for (const kind of ["picture", "ready jigsaw"] as const) {
    it(`gives whoever holds it the picture and the round, and a round with the same pieces (a ${kind})`, async () => {
      const { call, picture, ready, start, rounds, imageOf } = setup();
      const p = kind === "picture" ? await picture("owner") : await ready("owner");
      const theirs = await start(p);
      expect(theirs.private).toBe(true);
      for (const who of ["bo", undefined]) {
        const seen = await call("get", `/jigsaw/${p.id}`, who, theirs.id);
        expect(seen.status).toBe(200);
        expect((await imageOf(p.id)).status).toBe(200); // the file of a picture is read by its address: this is not a safe
        const round = await call("get", `/jigsaw/${p.id}/plays/${theirs.id}`, who, theirs.id);
        expect(round.status).toBe(200);
        expect(round.body.pieces.length).toBeGreaterThan(0);
        expect((await rounds(p.id, who, theirs.id)).body).toEqual([]); // looked at by its address, never listed for another
      }
      const taken = await call("post", `/jigsaw/${p.id}/plays`, "bo", theirs.id).send({ userId: "bo", challengeOf: theirs.id, private: false });
      expect(taken.status).toBe(201);
      expect(taken.body.private).toBe(true);
      // from then on a player of it, with or without the link: the same pieces
      expect((await call("get", `/jigsaw/${p.id}`, "bo")).status).toBe(200);
      const mine = await call("get", `/jigsaw/${p.id}/plays/${taken.body.id}`, "bo");
      const first = await call("get", `/jigsaw/${p.id}/plays/${theirs.id}`, "anna");
      const edges = (list: { id: string; top: unknown; left: unknown }[]) => list.map((x) => [x.id, x.top, x.left]).sort();
      expect(edges(mine.body.pieces)).toEqual(edges(first.body.pieces));
    });
  }

  it("is shown where it is posted, and whoever presses it can take it, also an unknown visitor; a friend with a name passes it on", async () => {
    const { call, picture, start, stranger, asSocialSite, showsOurPicture } = setup();
    const p = await picture("owner");
    const mine = await start(p);
    const site = await asSocialSite(SharePage.challengeLink(SITE, p.id, mine.id));
    expect(site.title).toBe("Puzzle challenge – Ours");
    await showsOurPicture(site.card);
    expect(site.go).toBe(`/play/challengeview/${p.id}/${mine.id}`);
    // the account without a name is made as Take the challenge is pressed
    const unknown = await stranger();
    const theirs = await call("post", `/jigsaw/${p.id}/plays`, unknown, mine.id).send({ userId: unknown, challengeOf: mine.id });
    expect(theirs.status).toBe(201);
    expect((await call("get", `/jigsaw/${p.id}`, unknown)).status).toBe(200); // a player of it from now on
    // a friend with a name, who does not own the picture, passes it on
    const bos = (await call("post", `/jigsaw/${p.id}/plays`, "bo", mine.id).send({ userId: "bo", challengeOf: mine.id })).body as PlaySpec;
    await showsOurPicture((await asSocialSite(SharePage.challengeLink(SITE, p.id, bos.id))).card);
    expect((await call("post", `/jigsaw/${p.id}/plays`, "cy", bos.id).send({ userId: "cy", challengeOf: bos.id })).status).toBe(201);
    // a friend without a name shares nothing (and has no Challenge): the address of their round opens nothing
    expect((await call("get", `/jigsaw/${p.id}`, undefined, theirs.body.id)).status).toBe(404);
  });

  it("is like the link to the picture: that one too is shown where it is posted, and lets whoever presses it play", async () => {
    const { call, picture, stranger, asSocialSite, showsOurPicture, imageOf, choice } = setup();
    const p = await picture("owner");
    const key = (await call("get", `/jigsaw/${p.id}/share`, "anna")).body.key as string;
    const site = await asSocialSite(SharePage.link(SITE, p.id, key));
    await showsOurPicture(site.card);
    expect(site.go).toBe(`/play/pictureview/${p.id}#k=${key}`); // the app keeps what follows `#` and sends it with what it asks about the picture
    const seen = await call("get", `/jigsaw/${p.id}`).set("X-Jigsaw-Share", key);
    expect(seen.status).toBe(200);
    expect((await imageOf(p.id)).status).toBe(200);
    const who = await stranger();
    expect((await call("post", `/jigsaw/${p.id}/plays`, who).set("X-Jigsaw-Share", key).send({ userId: who, ...choice })).status).toBe(201);
    expect((await call("get", `/jigsaw/${p.id}`)).status).toBe(404); // without the link there is nothing
  });

  it("is needed: without the round id, or with one that is not a round of this picture, nothing is there", async () => {
    const { call, picture, start } = setup();
    const p = await picture("owner");
    const other = await picture("owner");
    const theirs = await start(p);
    const elsewhere = await start(other);
    for (const round of [undefined, "nothing", elsewhere.id, "a/b", "x".repeat(60)]) {
      expect((await call("get", `/jigsaw/${p.id}`, "bo", round)).status).toBe(404);
      expect((await call("post", `/jigsaw/${p.id}/plays`, "bo", round).send({ userId: "bo", challengeOf: theirs.id })).status).toBe(404);
    }
  });

  it("stops when the round is deleted", async () => {
    const { call, picture, start } = setup();
    const p = await picture("owner");
    const theirs = await start(p);
    expect((await call("delete", `/jigsaw/${p.id}/plays/${theirs.id}`, "anna")).status).toBe(204);
    expect((await call("get", `/jigsaw/${p.id}`, "bo", theirs.id)).status).toBe(404);
  });

  it("gives no right to change or delete anything", async () => {
    const { call, picture, start } = setup();
    const p = await picture("owner");
    const theirs = await start(p);
    const one = `/jigsaw/${p.id}/plays/${theirs.id}`;
    expect((await call("patch", `${one}/positions`, "bo", theirs.id).send({ moves: [] })).status).toBe(403);
    expect((await call("patch", `${one}/privacy`, "bo", theirs.id).send({ private: false })).status).toBe(403);
    expect((await call("patch", `${one}/look`, "bo", theirs.id).send({ look: null })).status).toBe(403);
    expect((await call("post", `${one}/restart`, "bo", theirs.id)).status).toBe(403);
    expect((await call("delete", one, "bo", theirs.id)).status).toBe(403);
    expect((await call("delete", `/jigsaw/${p.id}/plays`, "bo", theirs.id)).status).toBe(403);
    expect((await call("put", `/jigsaw/${p.id}`, "bo", theirs.id).send({ ...p, name: "Mine now" })).status).toBe(404);
    expect((await call("delete", `/jigsaw/${p.id}`, "bo", theirs.id)).status).toBe(403);
    expect((await call("get", `/jigsaw/${p.id}/share`, "bo", theirs.id)).status).toBe(404);
    expect((await call("get", "/jigsaw-search/facets", "bo", theirs.id)).body.total).toBe(0);
  });

  it("opens nothing hidden and nothing of an account without a name; a picture of a package is shown like any other", async () => {
    const { call, picture, start, jigsaws, users } = setup();
    const p = await picture("owner");
    const theirs = await start(p);
    await jigsaws.update(p.id, { ...p, visibility: "hidden" });
    expect((await call("get", `/jigsaw/${p.id}`, "bo", theirs.id)).status).toBe(404);
    await jigsaws.update(p.id, { ...p, visibility: "owner", packageId: "pack-1" });
    expect((await call("get", `/jigsaw/${p.id}`, "bo", theirs.id)).status).toBe(200); // the package is only needed to play it
    // an account without a name shares nothing: neither its own picture, nor a round of its own on another's
    const nameless = (await users.createAnonymous!({ language: "en", createdAt: 1 })).id;
    const own = await picture("owner", nameless);
    const ownRound = await start(own, nameless);
    expect((await call("get", `/jigsaw/${own.id}`, "bo", ownRound.id)).status).toBe(404);
    const open = await picture("everyone");
    const secret = await start(open, nameless);
    expect((await call("get", `/jigsaw/${open.id}/plays/${secret.id}`, "bo", secret.id)).status).toBe(404);
  });

  it("opens a private round of a public picture too", async () => {
    const { call, picture, start } = setup();
    const p = await picture("everyone");
    const theirs = await start(p, "anna", { private: true });
    expect((await call("get", `/jigsaw/${p.id}/plays/${theirs.id}`, "bo")).status).toBe(200);
    expect((await call("post", `/jigsaw/${p.id}/plays`, "bo").send({ userId: "bo", challengeOf: theirs.id })).status).toBe(201);
  });
});

describe("a round of a private or hidden picture", () => {
  for (const visibility of ["owner", "hidden"]) {
    it(`is private whatever is asked, and cannot be made public (${visibility})`, async () => {
      const { call, picture, ready, start } = setup();
      for (const p of [await picture(visibility), await ready(visibility)]) {
        const round = await start(p, "anna", { private: false });
        expect(round.private).toBe(true);
        const answer = await call("patch", `/jigsaw/${p.id}/plays/${round.id}/privacy`, "anna").send({ private: false });
        expect(answer.status).toBe(409);
        expect((await call("get", `/jigsaw/${p.id}/plays/${round.id}`, "anna")).body.play.private).toBe(true);
      }
    });
  }

  it("is private also when it was public before its picture was made private: listed to its player only", async () => {
    const { call, picture, start, move, rounds, jigsaws, plays } = setup();
    const p = await picture("everyone");
    const theirs = await start(p, "anna");
    const friend = await start(p, "bo");
    await move(p.id, theirs.id, "anna");
    await move(p.id, friend.id, "bo");
    for (const id of [theirs.id, friend.id]) await plays.update(p.id, id, (cur) => ({ ...cur, play: { ...cur.play, status: "solved" } })); // another's game is listed when it is finished
    expect((await rounds(p.id, "bo")).body).toHaveLength(2);
    await jigsaws.update(p.id, { ...p, visibility: "owner" });
    // each is listed their own; an admin, as before, all
    for (const [who, own] of [["anna", theirs.id], ["bo", friend.id]]) {
      const listed = (await rounds(p.id, who)).body as PlaySpec[];
      expect(listed.map((r) => r.id)).toEqual([own]);
      expect(listed[0].private).toBe(true);
    }
    expect((await rounds(p.id, "boss")).body).toHaveLength(2);
    // the rounds of another account, and everybody's rounds: nothing of it
    expect((await call("get", "/jigsaw-users/anna/plays", "cy")).body).toEqual([]);
    expect((await call("get", "/jigsaw-users/anna/plays")).body).toEqual([]);
    expect(((await call("get", "/jigsaw-rounds", "cy")).body as { games: unknown[] }).games).toEqual([]);
    // their own, told as private, with a word that there is no choice
    expect(((await call("get", "/jigsaw-rounds", "anna")).body as { games: unknown[] }).games).toEqual([]); // not in the public list, their own not either
    for (const games of [(await call("get", "/jigsaw-users/anna/plays", "anna")).body, (await call("get", "/jigsaw-rounds?scope=mine", "anna")).body.games]) {
      expect(games).toHaveLength(1);
      expect(games[0].play.private).toBe(true);
      expect(games[0].jigsaw.onlyPrivate).toBe(true);
    }
    // public again: the round that was public is that again
    await jigsaws.update(p.id, { ...p, visibility: "everyone" });
    expect((await rounds(p.id, "cy")).body).toHaveLength(2);
  });

  it("is said by the model", () => {
    expect(Plays.onlyPrivate({ visibility: "owner" })).toBe(true);
    expect(Plays.onlyPrivate({ visibility: "hidden" })).toBe(true);
    expect(Plays.onlyPrivate({})).toBe(false);
    expect(Plays.isPrivate({ userName: "A" }, { visibility: "owner" })).toBe(true);
    expect(Plays.mayList({ userId: "u", userName: "A" }, "v", false, { visibility: "owner" })).toBe(false);
    expect(Plays.mayList({ userId: "u", userName: "A" }, "u", false, { visibility: "owner" })).toBe(true);
    expect(Plays.publicOf({ id: "r", userName: "A" } as PlaySpec, { visibility: "hidden" }).private).toBe(true);
  });
});

describe("a linked round, for somebody whose browser holds a locked account nobody is signed in with", () => {
  it("is looked at like anybody does; playing it needs the sign-in", async () => {
    const { call, picture, start, users } = setup();
    const p = await picture("owner");
    const theirs = await start(p);
    await users.changeLogons("cy", () => ["a-sign-in"]);
    expect((await call("get", `/jigsaw/${p.id}`, "cy", theirs.id)).status).toBe(200);
    expect((await call("get", `/jigsaw/${p.id}/plays`, "cy", theirs.id)).status).toBe(200);
    expect((await call("get", `/jigsaw/${p.id}/plays/${theirs.id}`, "cy", theirs.id)).status).toBe(200);
    expect((await call("post", `/jigsaw/${p.id}/translate`, "cy", theirs.id).send({ language: "nb" })).status).not.toBe(401); // asking for its words does not send anybody to sign in
    expect((await call("post", `/jigsaw/${p.id}/plays`, "cy", theirs.id).send({ userId: "cy", challengeOf: theirs.id })).status).toBe(401);
    // without the link of that very round, entering a round asks for the sign-in as before
    for (const round of [undefined, "another"]) expect((await call("get", `/jigsaw/${p.id}/plays/${theirs.id}`, "cy", round)).status).toBe(401);
  });
});
