#!/usr/bin/env node
/**
 * Fills the emulator of `npm run dev` with fake pictures, to see how searching and filtering behave with many of them.
 *
 *   node scripts/fake-pictures.mjs            makes 2000 pictures of 20 fake accounts
 *   node scripts/fake-pictures.mjs 5000       another number of them
 *   node scripts/fake-pictures.mjs --remove   takes every fake picture and account away again
 *
 * Only the emulator, never the live project. Everything it makes has an id that starts with `fake-`, which is what --remove takes away.
 * Run `npm --prefix functions run build` first when the functions have not been built.
 */
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8090";
process.env.FIREBASE_STORAGE_EMULATOR_HOST = "127.0.0.1:9209";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "functions", "package.json"));
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldPath } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const sharp = require("sharp");
const { JigsawCategories, JigsawMotives, JIGSAW } = require("./lib/models");

initializeApp({ projectId: "demo-canvas", storageBucket: "demo-canvas.appspot.com" });
const db = getFirestore();
const bucket = getStorage().bucket();
const USERS = "jigsaw-users";
const ACCOUNTS = 20;

/** Runs `work` over the items, a few at a time: the emulator does not like thousands at once. */
async function some(items, work, atOnce = 25) {
  for (let i = 0; i < items.length; i += atOnce) await Promise.all(items.slice(i, i + atOnce).map(work));
}

/** Every document of a collection whose id starts with `fake-`. */
const fakes = async (collection) => (await db.collection(collection).where(FieldPath.documentId(), ">=", "fake-").where(FieldPath.documentId(), "<", "fake.").select().get()).docs;

async function remove() {
  const pictures = await fakes(JIGSAW);
  await some(pictures, async (d) => {
    await bucket.deleteFiles({ prefix: `jigsaw/${d.id}/` });
    await db.recursiveDelete(d.ref); // its pieces and rounds too
  });
  const accounts = await fakes(USERS);
  await some(accounts, (d) => db.recursiveDelete(d.ref));
  console.log(`Removed ${pictures.length} pictures and ${accounts.length} accounts.`);
}

// the same pictures every time: a seeded random
let seed = 12345;
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const whole = (from, to) => from + Math.floor(random() * (to - from + 1));
const pick = (list) => list[whole(0, list.length - 1)];

const WORDS = "lake mountain forest summer winter harbour boat cabin garden flower dog cat horse bridge church street market beach island sunset river snow autumn family wedding party castle tower train bird meadow orchard glacier fjord village city lantern window".split(" ");
const PLACES = [
  ["NO", "Oslo", 59.91, 10.75],
  ["NO", "Bergen", 60.39, 5.32],
  ["NO", "Lofoten", 68.15, 13.6],
  ["SE", "Stockholm", 59.33, 18.07],
  ["DK", "Copenhagen", 55.68, 12.57],
  ["FR", "Paris", 48.86, 2.35],
  ["IT", "Rome", 41.9, 12.5],
  ["ES", "Barcelona", 41.39, 2.17],
  ["GB", "London", 51.5, -0.12],
  ["US", "New York", 40.71, -74.0],
  ["JP", "Kyoto", 35.01, 135.77],
  ["DE", "Berlin", 52.52, 13.4],
];
const SPOTS = ["Main Street", "Old Harbour", "Central Park", "The Castle"];
/** the sizes the pictures are stored in, with the file every one of that shape gets */
const SHAPES = [
  [600, 450],
  [450, 600],
  [600, 400],
  [500, 500],
  [640, 360],
];

/** A handful of different small pictures, shared by the fake ones: coloured shapes, so that the tiles can be told apart. */
async function files() {
  const made = [];
  for (let i = 0; i < 40; i++) {
    const [width, height] = SHAPES[i % SHAPES.length];
    const circles = Array.from({ length: 30 }, () => `<circle cx="${whole(0, width)}" cy="${whole(0, height)}" r="${whole(20, 120)}" fill="hsl(${(i * 37 + whole(0, 60)) % 360} 65% ${whole(30, 75)}%)" opacity="0.8"/>`).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="hsl(${i * 9} 50% 60%)"/>${circles}</svg>`;
    made.push({ width, height, data: await sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer() });
  }
  return made;
}

async function add(count) {
  const now = Date.now();
  const images = await files();
  const keys = JigsawCategories.all().flatMap((c) => [c.key, ...c.subs.map((s) => s.key)]);

  const accounts = Array.from({ length: ACCOUNTS }, (_, i) => ({ id: `fake-account-${String(i + 1).padStart(2, "0")}`, name: `Fake ${String(i + 1).padStart(2, "0")}`, username: `fake-${String(i + 1).padStart(2, "0")}` }));
  // locked with a login that does not exist, so they are not among the open accounts of the account page
  await some(accounts, ({ id, ...account }) => db.collection(USERS).doc(id).set({ ...account, language: "en", createdAt: now, lastUsedAt: now, firebaseUids: [`${id}-login`] }));

  const pictures = Array.from({ length: count }, (_, i) => {
    const id = `fake-pic-${String(i + 1).padStart(5, "0")}`;
    const image = pick(images);
    const account = pick(accounts);
    const seen = random();
    const ready = random() < 0.15;
    const words = [pick(WORDS), pick(WORDS), pick(WORDS)];
    const name = `${words[0][0].toUpperCase()}${words[0].slice(1)} by the ${words[1]} ${i + 1}`;
    const description = `A fake picture of a ${words[0]} and a ${words[1]} near a ${words[2]}, made to try out searching with many pictures.`;
    const [location, place, lat, lon] = pick(PLACES);
    const located = random() < 0.7;
    const doc = {
      name,
      description,
      author: account.name,
      ownerUid: account.id,
      kind: ready ? "jigsaw" : "picture",
      visibility: seen < 0.75 ? "everyone" : seen < 0.87 ? "shared" : seen < 0.96 ? "owner" : "hidden",
      language: "en",
      translations: { nb: { name: `${name} (nb)`, description: `Et falskt bilde av ${words[0]} og ${words[1]} nær ${words[2]}.` } },
      categories: [...new Set(Array.from({ length: whole(0, 3) }, () => pick(keys)))],
      motive: pick(JigsawMotives.keys()),
      width: image.width,
      height: image.height,
      gridSize: ready ? pick([40, 50, 75, 100]) : 0,
      gridVisible: false,
      ...(ready ? { snapPercent: pick([10, 25, 40]), timed: random() < 0.5 } : {}),
      placed: [],
      lineWidth: 1,
      lineColor: "#212529",
      backColor: "#ffffff",
      createdAt: now - whole(0, 365 * 24 * 60) * 60_000,
      pictureAt: now,
      ...(random() < 0.1 ? { grade: pick(["A", "B"]) } : {}),
      ...(located
        ? { location, place, point: { lat: Number((lat + (random() - 0.5) / 10).toFixed(4)), lon: Number((lon + (random() - 0.5) / 10).toFixed(4)) }, ...(random() < 0.3 ? { spot: pick(SPOTS) } : {}) }
        : {}),
    };
    return { id, doc, image };
  });

  let done = 0;
  await some(pictures, async ({ id, doc, image }) => {
    await bucket.file(`jigsaw/${id}/picture`).save(image.data, { contentType: "image/jpeg", resumable: false, metadata: { cacheControl: "private, no-cache" } });
    await db.collection(JIGSAW).doc(id).set(doc);
    if (++done % 500 === 0) console.log(`${done} of ${count}`);
  });
  console.log(`Added ${count} pictures of ${ACCOUNTS} accounts.`);
}

const [arg] = process.argv.slice(2);
if (arg === "--remove") await remove();
else {
  const count = arg === undefined ? 2000 : Number(arg);
  if (!Number.isInteger(count) || count < 1 || count > 50_000) {
    console.error("Say a number of pictures from 1 to 50000, or --remove.");
    process.exit(1);
  }
  await add(count);
}
