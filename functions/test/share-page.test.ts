import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { shareCard } from "../src/jigsaw/share-card";
import type { ShareStore } from "../src/jigsaw/share-link";
import { JigsawCut, JigsawSpec, SHARE_CARD, SHARE_TEXT_MAX, SharePage, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers } from "./memory-plays";

// The page behind a link that is posted on social media: it tells the social site the picture, its name and a few words, only for a picture the link may open, and takes a person to the welcome page of the picture.

const SITE = "https://example.test";
/** what a tag of the head says, as a site reads it (the page writes an apostrophe as an entity) */
const meta = (html: string, name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1].replaceAll("&#39;", "'");

function setup() {
  const versions = new Map<string, number>();
  const shares: ShareStore = { version: async (id) => versions.get(id) ?? 0, renew: async (id) => void versions.set(id, (versions.get(id) ?? 0) + 1) };
  const levels: Record<string, UserLevel> = { anna: "publisher" };
  const jigsaws = memoryJigsaws();
  const images = memoryImages();
  let translated = 0;
  const app = createJigsawApp({
    users: memoryUsers("anna", "bo"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawImages: images,
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    viewKeySecret: TEST_KEY_SECRET,
    shares,
    site: SITE,
    shareCard: async (data) => Buffer.concat([Buffer.from("card:"), data]),
    translator: { translate: async () => { translated++; throw new Error("not for a preview"); } },
  });
  const picture = async (visibility: string, extra: Record<string, unknown> = {}): Promise<JigsawSpec> => {
    const made = await request(app).post("/jigsaw/api/jigsaw").set("X-Jigsaw-User", "anna").send({ name: "Our cat", description: "On the stairs.", kind: "picture", width: 200, height: 150, gridSize: 0, gridVisible: false, placed: [], ownerUid: "anna", visibility, ...extra });
    expect(made.status).toBe(201);
    await images.put(made.body.id, Buffer.from(`picture of ${made.body.id}`), "image/jpeg");
    return made.body;
  };
  const keyOf = async (id: string) => (await request(app).get(`/jigsaw/api/jigsaw/${id}/share`).set("X-Jigsaw-User", "anna")).body.key as string;
  const renew = (id: string) => request(app).post(`/jigsaw/api/jigsaw/${id}/share`).set("X-Jigsaw-User", "anna");
  const page = (path: string) => request(app).get(path);
  return { app, page, picture, keyOf, renew, jigsaws, translated: () => translated };
}

const image = (id: string, query = "") => `${SITE}/s/${id}/image.jpg${query}`;

/** a round of the owner's, of a picture of 200 x 150 */
async function started(app: Parameters<typeof request>[0], jigsawId: string): Promise<string> {
  const [cut] = JigsawCut.pieceChoices(200, 150);
  const body = { userId: "anna", columns: cut.columns, rows: cut.rows, snapPercent: 25 };
  const path = `/jigsaw/api/jigsaw/${jigsawId}/plays`;
  const made = await request(app).post(path).set("X-Jigsaw-User", "anna").send(body);
  expect(made.status).toBe(201);
  return made.body.id;
}

describe("the page of a posted link", () => {
  it("tells the picture, its name and the invitation of a public picture", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone");
    const got = await page(`/s/${p.id}?l=nb`);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("text/html");
    expect(meta(got.text, "og:title")).toBe("Our cat");
    expect(meta(got.text, "og:description")).toBe(`${SharePage.words("nb").invite} On the stairs.`);
    expect(meta(got.text, "og:image")).toBe(image(p.id));
    expect(meta(got.text, "og:url")).toBe(`${SITE}/s/${p.id}?l=nb`);
    expect(meta(got.text, "og:locale")).toBe("nb_NO");
    expect(meta(got.text, "twitter:card")).toBe("summary_large_image");
    expect(got.text).toContain(`href="/play/pictureview/${p.id}"`);
  });

  it("shows the picture of a public one in an invitation to a challenge, and takes a person to the round", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone");
    const got = await page(`/s/${p.id}/challenge/play1?l=nb`);
    expect(got.status).toBe(200);
    expect(meta(got.text, "og:title")).toBe("Puslespillutfordring – Our cat"); // the card alone says it is a challenge
    expect(meta(got.text, "og:description")).toBe(SharePage.words("nb").challenge);
    expect(meta(got.text, "og:image")).toBe(image(p.id));
    expect(meta(got.text, "og:url")).toBe(SharePage.challengeLink(SITE, p.id, "play1", "nb"));
    expect(got.text).toContain(`href="/play/challenge/${p.id}/play1"`);
  });

  it("shows a private picture in an invitation to a challenge that carries its key, and hands the key on", async () => {
    const { page, picture, keyOf, renew } = setup();
    const p = await picture("owner");
    const key = await keyOf(p.id);
    const got = await page(`/s/${p.id}/challenge/play1?l=nb&k=${key}`);
    expect(meta(got.text, "og:title")).toBe("Puslespillutfordring – Our cat");
    expect(meta(got.text, "og:image")).toBe(image(p.id, `?k=${key}`));
    expect(got.text).toContain(`href="/play/challenge/${p.id}/play1#k=${key}"`);
    expect(got.headers["cache-control"]).toBe("private, no-store");
    await renew(p.id); // a new link stops the ones sent before, invitations too
    expect(meta((await page(`/s/${p.id}/challenge/play1?k=${key}`)).text, "og:title")).toBe("Puzzle challenge");
  });

  it("opens a public round of a private picture to who has the key, and never a private round", async () => {
    const { app, picture, keyOf } = setup();
    const p = await picture("owner");
    const key = await keyOf(p.id);
    const play = await started(app, p.id);
    const look = (play: string, k?: string) => request(app).get(`/jigsaw/api/jigsaw/${p.id}/plays/${play}`).set("X-Jigsaw-User", "bo").set(k ? { "X-Jigsaw-Share": k } : {});
    expect((await look(play)).status).toBe(404);
    expect((await look(play, key)).status).toBe(200);
    await request(app).patch(`/jigsaw/api/jigsaw/${p.id}/plays/${play}/privacy`).set("X-Jigsaw-User", "anna").send({ private: true });
    expect((await look(play, key)).status).toBe(404);
  });

  it("shows nothing of a private picture in an invitation to a challenge without its key, but still takes a person to the round", async () => {
    const { page, picture } = setup();
    const p = await picture("owner");
    const got = await page(`/s/${p.id}/challenge/play1`);
    expect(meta(got.text, "og:title")).toBe("Puzzle challenge"); // nothing of the picture
    expect(meta(got.text, "og:image")).toBe(`${SITE}/images/share-card.png`);
    expect(got.text).not.toContain("Our cat");
    expect(got.text).toContain(`href="/play/challenge/${p.id}/play1"`);
  });

  it("sends nobody to a round that is no id", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone");
    const got = await page(`/s/${p.id}/challenge/%22%3E%3Cscript%3E`);
    expect(got.text).toContain('href="/play/list"');
    expect(got.text).not.toContain('"><script>%');
    expect(meta(got.text, "og:image")).toBe(`${SITE}/images/share-card.png`);
  });

  it("gives the picture of the card to anybody for a public picture", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone");
    const got = await page(`/s/${p.id}/image.jpg`);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toBe("image/jpeg");
    expect(got.headers["cache-control"]).toContain("public");
    expect(Buffer.from(got.body).toString()).toBe(`card:picture of ${p.id}`);
  });

  it("shows a private picture only with the key of its link, and takes the key on to the app", async () => {
    const { page, picture, keyOf } = setup();
    const p = await picture("owner");
    const key = await keyOf(p.id);
    const got = await page(`/s/${p.id}?l=en&k=${key}`);
    expect(meta(got.text, "og:title")).toBe("Our cat");
    expect(meta(got.text, "og:image")).toBe(image(p.id, `?k=${key}`));
    expect(got.text).toContain(`href="/play/pictureview/${p.id}#k=${key}"`);
    expect(got.headers["cache-control"]).toBe("private, no-store");
    expect((await page(`/s/${p.id}/image.jpg?k=${key}`)).status).toBe(200);
    expect((await page(`/s/${p.id}/image.jpg`)).status).toBe(404);
    expect((await page(`/s/${p.id}/image.jpg?k=${"x".repeat(32)}`)).status).toBe(404);
  });

  it("stops showing it when the owner makes a new link", async () => {
    const { page, picture, keyOf, renew } = setup();
    const p = await picture("owner");
    const old = await keyOf(p.id);
    expect((await page(`/s/${p.id}/image.jpg?k=${old}`)).status).toBe(200);
    await renew(p.id);
    expect((await page(`/s/${p.id}/image.jpg?k=${old}`)).status).toBe(404); // also when the card was made a moment ago
    expect(meta((await page(`/s/${p.id}?k=${old}`)).text, "og:title")).toBe("Karin's jigsaw");
  });

  it("says the same plain thing about every picture it may not show", async () => {
    const { page, picture, jigsaws } = setup();
    const own = await picture("owner");
    const hidden = await picture("hidden");
    const packaged = await picture("everyone");
    await jigsaws.update(packaged.id, { ...packaged, packageId: "pack-1" });
    for (const id of [own.id, hidden.id, packaged.id, "jigsaw-99999"]) {
      const got = await page(`/s/${id}?l=en&k=${"x".repeat(32)}`);
      expect(got.status).toBe(200);
      expect(got.text.replaceAll(id, "ID")).toBe((await page("/s/jigsaw-99999?l=en")).text.replaceAll("jigsaw-99999", "ID"));
      expect(meta(got.text, "og:title")).toBe("Karin's jigsaw");
      expect(meta(got.text, "og:image")).toBe(`${SITE}/images/share-card.png`);
      expect(got.text).not.toContain("Our cat");
      expect((await page(`/s/${id}/image.jpg`)).status).toBe(404);
    }
  });

  it("escapes what people wrote, and lets only its own script run", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone", { name: `"><script>alert(1)</script>`, description: "a & b <img src=x onerror=alert(1)> '" });
    const got = await page(`/s/${p.id}?l=en"><script>`);
    expect(got.text.match(/<script/g)).toHaveLength(1);
    expect(got.text).not.toContain("<img");
    expect(got.text).toContain("&#38; b &#60;img");
    expect(got.headers["content-security-policy"]).toMatch(/^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]{44}';/);
    expect(got.headers["referrer-policy"]).toBe("no-referrer");
  });

  it("does not take a strange id into the page, and goes to the list", async () => {
    const { page } = setup();
    const got = await page(`/s/${encodeURIComponent('"><script>alert(1)</script>')}`);
    expect(got.text).toContain('href="/play/list"');
    expect(got.text).not.toContain("alert(1)");
  });

  it("is in the language of the link, with the translation of the words, and never asks the AI", async () => {
    const { page, picture, jigsaws, translated } = setup();
    const p = await picture("everyone", { language: "en" });
    await jigsaws.update(p.id, { ...p, translations: { de: { name: "Unsere Katze", description: "Auf der Treppe." } } });
    expect(meta((await page(`/s/${p.id}?l=de`)).text, "og:title")).toBe("Unsere Katze");
    const french = await page(`/s/${p.id}?l=fr`);
    expect(meta(french.text, "og:title")).toBe("Our cat"); // not translated: as written
    expect(french.text).toContain('<html lang="fr">');
    expect(meta((await page(`/s/${p.id}`)).text, "og:locale")).toBe("en_GB"); // no language said: the picture's
    expect(translated()).toBe(0);
  });

  it("keeps the text short", () => {
    const { text } = SharePage.of({ name: "n", description: "word ".repeat(100) }, "en");
    expect(text.length).toBeLessThanOrEqual(SHARE_TEXT_MAX);
    expect(text.endsWith("…")).toBe(true);
  });

  it("is linked to with the language, and the key of a private picture", () => {
    expect(SharePage.link("https://a.b", "abcd1234", "sv")).toBe("https://a.b/s/abcd1234?l=sv");
    expect(SharePage.link("https://a.b", "abcd1234", "sv", "KEY")).toBe("https://a.b/s/abcd1234?l=sv&k=KEY");
  });
});

describe("the picture of a preview", () => {
  /** the green of a card made from a red picture, at the middle of its left side and of its top: low where the picture is, high where the background is */
  const edges = async (width: number, height: number, orientation?: number) => {
    const { default: sharp } = await import("sharp");
    const red = sharp({ create: { width, height, channels: 3, background: "#c00000" } }).jpeg();
    const card = await shareCard(await (orientation ? red.withMetadata({ orientation }) : red).toBuffer());
    const { data, info } = await sharp(card).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => (data[(y * info.width + x) * info.channels + 1] < 40 ? "picture" : "background");
    return { side: at(2, info.height / 2), top: at(info.width / 2, 2) };
  };

  it("is filled by a wide picture, so it is as wide as the words under it", async () => {
    expect(await edges(1200, 900)).toEqual({ side: "picture", top: "picture" });
    expect(await edges(900, 1200, 6)).toEqual({ side: "picture", top: "picture" }); // a wide photo stored on its side
  });

  it("shows a tall or square picture whole, and one wider than the card too", async () => {
    expect(await edges(900, 900)).toEqual({ side: "background", top: "picture" });
    expect(await edges(1200, 900, 6)).toEqual({ side: "background", top: "picture" }); // a tall photo stored on its side
    expect(await edges(3000, 1000)).toEqual({ side: "picture", top: "background" });
  });

  it("is a small card of the shape the sites show", async () => {
    const { default: sharp } = await import("sharp");
    const tall = await sharp({ create: { width: 900, height: 1800, channels: 3, background: "#c00000" } }).png().toBuffer();
    const card = await shareCard(tall);
    const { width, height, format } = await sharp(card).metadata();
    expect({ width, height, format }).toEqual({ width: SHARE_CARD.width, height: SHARE_CARD.height, format: "jpeg" });
    expect(card.length).toBeLessThan(300_000);
    const { data, info } = await sharp(card).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => data[(y * info.width + x) * info.channels + 1]; // the green of a spot
    expect(at(info.width / 2, 2)).toBeLessThan(40); // the picture reaches the top: nothing of it is cut off
    expect(at(2, info.height / 2)).toBeGreaterThan(200); // beside a tall picture is the background
  });
});
