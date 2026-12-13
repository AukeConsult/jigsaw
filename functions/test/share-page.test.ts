import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { shareCard } from "../src/jigsaw/share-card";
import { JigsawCut, JigsawSpec, SHARE_CARD, SHARE_TEXT_MAX, SharePage, UserLevel } from "../src/models";
import { TEST_KEY_SECRET, memoryImages, memoryJigsaws, memoryPieces, memoryPlays, memoryUsers, noTiles, anyoneMayPublish } from "./memory-plays";

anyoneMayPublish(); // (these tests are about something else than who may make things public)

// The page behind a link that is posted on social media: it tells the social site the picture, its name and a few words, only for a picture the link may open, and takes a person to the welcome page of the picture.

const SITE = "https://example.test";
/** what a tag of the head says, as a site reads it (the page writes an apostrophe as an entity) */
const meta = (html: string, name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1].replaceAll("&#39;", "'");

function setup() {
  const levels: Record<string, UserLevel> = { anna: "publisher" };
  const jigsaws = memoryJigsaws();
  const images = memoryImages();
  let translated = 0;
  /** the packages the app knows of (a hidden one is never shown; one that is not here is not hidden) */
  const packages: object[] = [];
  const app = createJigsawApp({
    users: memoryUsers("anna", "bo"),
    levels: { of: async (id) => levels[id ?? ""] ?? "user", forget() {} },
    jigsaw: jigsaws,
    jigsawPieces: memoryPieces(),
    plays: memoryPlays(),
    jigsawImages: images,
    jigsawExists: async (id) => (await jigsaws.list()).some((j) => j.id === id),
    shareSecret: TEST_KEY_SECRET,
    feedPackages: { ...noTiles().feedPackages, list: async () => packages as never },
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
  const page = (path: string) => request(app).get(path);
  return { app, page, picture, keyOf, jigsaws, packages, translated: () => translated };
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
    const got = await page(`/s/${p.id}`);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toContain("text/html");
    expect(meta(got.text, "og:title")).toBe("Our cat");
    expect(meta(got.text, "og:description")).toBe(`${SharePage.words("en").invite} On the stairs.`);
    expect(meta(got.text, "og:image")).toBe(image(p.id));
    expect(meta(got.text, "og:url")).toBe(`${SITE}/s/${p.id}`);
    expect(meta(got.text, "og:locale")).toBe("en_GB");
    expect(meta(got.text, "twitter:card")).toBe("summary_large_image");
    expect(got.text).toContain(`href="/play/pictureview/${p.id}"`);
  });

  it("shows the picture of a public one in an invitation to a challenge, and takes a person to the round", async () => {
    const { page, picture } = setup();
    const p = await picture("everyone");
    const got = await page(`/s/${p.id}/challenge/play1`);
    expect(got.status).toBe(200);
    expect(meta(got.text, "og:title")).toBe("Puzzle challenge – Our cat"); // the card alone says it is a challenge
    expect(meta(got.text, "og:description")).toBe(SharePage.words("en").challenge);
    expect(meta(got.text, "og:image")).toBe(image(p.id));
    expect(meta(got.text, "og:url")).toBe(SharePage.challengeLink(SITE, p.id, "play1"));
    expect(got.text).toContain(`href="/play/challengeview/${p.id}/play1"`);
  });

  it("shows a private picture in an invitation to a challenge: the picture is shown where it is posted, without a key or a round to match", async () => {
    const { app, page, picture } = setup();
    const p = await picture("owner");
    const play = await started(app, p.id);
    const got = await page(`/s/${p.id}/challenge/${play}`);
    expect(meta(got.text, "og:title")).toBe("Puzzle challenge – Our cat");
    expect(meta(got.text, "og:image")).toBe(image(p.id)); // the address of the card says nothing of the round
    expect(got.text).toContain(`href="/play/challengeview/${p.id}/${play}"`);
    expect(got.headers["cache-control"]).toBe("private, no-store");
    expect((await page(`/s/${p.id}/image.jpg`)).status).toBe(200);
  });

  it("shows the picture in an invitation also when the round is gone or is not one of its: a preview that waited for it would show the logo", async () => {
    const { app, page, picture } = setup();
    const p = await picture("owner");
    const elsewhere = await started(app, (await picture("owner")).id);
    const deleted = await started(app, p.id);
    await request(app).delete(`/jigsaw/api/jigsaw/${p.id}/plays/${deleted}`).set("X-Jigsaw-User", "anna");
    for (const play of ["play999", elsewhere, deleted]) {
      const got = await page(`/s/${p.id}/challenge/${play}`);
      expect(meta(got.text, "og:title"), play).toBe("Puzzle challenge – Our cat");
      expect(meta(got.text, "og:image"), play).toBe(image(p.id));
      expect(got.text).toContain(`href="/play/challengeview/${p.id}/${play}"`);
    }
  });

  it("shows nothing of a hidden picture in an invitation, also with its round", async () => {
    const { app, page, picture, jigsaws } = setup();
    const p = await picture("owner");
    const play = await started(app, p.id);
    await jigsaws.update(p.id, { ...p, visibility: "hidden" });
    expect(meta((await page(`/s/${p.id}/challenge/${play}`)).text, "og:title")).toBe("Puzzle challenge");
    expect((await page(`/s/${p.id}/image.jpg?r=${play}`)).status).toBe(404);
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

  it("shows a private picture, and takes the key of its link on to the app only when the key is a good one", async () => {
    const { page, picture, keyOf } = setup();
    const p = await picture("owner");
    const key = await keyOf(p.id);
    const got = await page(`/s/${p.id}?k=${key}`);
    expect(meta(got.text, "og:title")).toBe("Our cat");
    expect(meta(got.text, "og:image")).toBe(image(p.id));
    expect(meta(got.text, "og:url")).toBe(`${SITE}/s/${p.id}?k=${key}`);
    expect(got.text).toContain(`href="/play/pictureview/${p.id}#k=${key}"`);
    expect(got.headers["cache-control"]).toBe("private, no-store");
    expect((await page(`/s/${p.id}/image.jpg`)).status).toBe(200); // the file of a picture is read by its address: this is not a safe
    // no key, or a wrong one: the same preview, and nothing to take on
    for (const query of ["", `?k=${"x".repeat(32)}`]) {
      const plain = await page(`/s/${p.id}${query}`);
      expect(meta(plain.text, "og:title")).toBe("Our cat");
      expect(plain.text).toContain(`href="/play/pictureview/${p.id}"`);
    }
  });

  it("says the same plain thing about every picture it may not show", async () => {
    const { page, picture, jigsaws, packages } = setup();
    packages.push({ id: "pack-hidden", kind: "package", visibility: "hidden" });
    const hidden = await picture("hidden");
    const packaged = await picture("everyone");
    await jigsaws.update(packaged.id, { ...packaged, packageId: "pack-hidden" });
    for (const id of [hidden.id, packaged.id, "jigsaw-99999"]) {
      const got = await page(`/s/${id}?l=en&k=${"x".repeat(32)}`);
      expect(got.status).toBe(200);
      expect(got.text.replaceAll(id, "ID")).toBe((await page("/s/jigsaw-99999?l=en")).text.replaceAll("jigsaw-99999", "ID"));
      expect(meta(got.text, "og:title")).toBe("Karin's jigsaw");
      expect(meta(got.text, "og:image")).toBe(`${SITE}/images/share-card.png`);
      expect(got.text).not.toContain("Our cat");
      expect((await page(`/s/${id}/image.jpg`)).status).toBe(404);
    }
  });

  it("shows a picture of a package too, in a picture link and in an invitation (one of a hidden package is in the test above)", async () => {
    const { page, picture, jigsaws } = setup();
    const p = await picture("everyone");
    await jigsaws.update(p.id, { ...p, packageId: "pack-1" });
    for (const path of [`/s/${p.id}`, `/s/${p.id}/challenge/play1`]) {
      const got = await page(path);
      expect(meta(got.text, "og:title"), path).toContain("Our cat");
      expect(meta(got.text, "og:image"), path).toBe(image(p.id));
    }
    expect((await page(`/s/${p.id}/image.jpg`)).status).toBe(200);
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

  it("is in the language the picture is written in, with the translation of the words, and never asks the AI", async () => {
    const { page, picture, jigsaws, translated } = setup();
    const p = await picture("everyone", { language: "de", name: "Unsere Katze" });
    await jigsaws.update(p.id, { ...p, translations: { en: { name: "Our cat in English", description: "" } } });
    const got = await page(`/s/${p.id}`);
    expect(meta(got.text, "og:title")).toBe("Unsere Katze");
    expect(meta(got.text, "og:locale")).toBe("de_DE");
    expect(translated()).toBe(0);
  });

  it("keeps the text short", () => {
    const { text } = SharePage.of({ name: "n", description: "word ".repeat(100) }, "en");
    expect(text.length).toBeLessThanOrEqual(SHARE_TEXT_MAX);
    expect(text.endsWith("…")).toBe(true);
  });

  it("is linked to with what is shared and nothing else, and the key of a private picture", () => {
    expect(SharePage.link("https://a.b", "abcd1234")).toBe("https://a.b/s/abcd1234");
    expect(SharePage.link("https://a.b", "abcd1234", "KEY")).toBe("https://a.b/s/abcd1234?k=KEY");
    expect(SharePage.challengeLink("https://a.b", "abcd1234", "play1")).toBe("https://a.b/s/abcd1234/challenge/play1");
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
