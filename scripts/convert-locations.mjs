#!/usr/bin/env node
/**
 * Makes the places of pictures and packages that were kept rough accurate: a point that was cut to about 10 km (or is missing) gets the place's own, and a name kept before the three levels (country, region or
 * town, spot) its level: "Karl Johans gate" becomes a spot in Oslo.
 *
 * 1. `node scripts/convert-locations.mjs` looks every such place up on OpenStreetMap (one a second) and writes scripts/location-proposal.json. **Nothing is changed.** Read it, and correct any `to`
 *    (null leaves it as it is); what is marked CHECK is left as it is unless you write a `to`.
 * 2. `node scripts/convert-locations.mjs --apply` writes what the file says, after saving the old values in scripts/location-backup-<time>.json. Only location, place, spot and point are written.
 *    To undo: `node scripts/convert-locations.mjs --apply --file scripts/location-backup-<time>.json`.
 *
 *   --key <file>   a service account key file (instead of GOOGLE_APPLICATION_CREDENTIALS), needed for the live project
 *   --local        the emulator of `npm run dev` instead of the live project
 *   --file <file>  another proposal file
 *
 * Run `npm run deploy` first: the app that is live would cut the points again when a picture is saved. Run `npm --prefix functions run build` first when the functions have not been built.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "functions", "package.json"));
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { Locations, JIGSAW, JIGSAW_PACKAGES } = require("./lib/models");
const { nominatimGeocoder, nextTurn } = require("./lib/jigsaw/geocoder");
const { proposal } = require("./lib/jigsaw/location-conversion");

const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const option = (name, otherwise) => (has(name) ? args[args.indexOf(name) + 1] : otherwise);
const local = has("--local");
const apply = has("--apply");
const file = path.resolve(option("--file", path.join(root, "scripts", "location-proposal.json")));
const key = option("--key", process.env.GOOGLE_APPLICATION_CREDENTIALS);

if (local) process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8090";
else if (!key || !fs.existsSync(key)) {
  console.error(key ? `There is no key file at ${key}.` : "The live project needs a service account key file.");
  console.error("Download one: Firebase console -> project sevenfriends -> Project settings -> Service accounts -> Generate new private key.");
  console.error("Then give its own path with --key <file> (or GOOGLE_APPLICATION_CREDENTIALS). --local is the emulator and needs none.");
  process.exit(1);
}
initializeApp(local ? { projectId: "demo-canvas" } : { credential: cert(JSON.parse(fs.readFileSync(key, "utf8"))), projectId: "sevenfriends" });
const db = getFirestore();

const FIELDS = ["location", "place", "spot", "point"];
const located = (doc) => Object.fromEntries(FIELDS.filter((field) => doc[field] !== undefined).map((field) => [field, doc[field]]));
const sameAs = (a, b) => FIELDS.every((field) => JSON.stringify(a[field] ?? null) === JSON.stringify(b[field] ?? null));
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** Every picture and package with a place or a spot and a rough point or none, those that say the same together. */
async function kept() {
  const groups = new Map();
  for (const collection of [JIGSAW, JIGSAW_PACKAGES]) {
    for (const snapshot of (await db.collection(collection).get()).docs) {
      const doc = snapshot.data();
      if (!doc.location || (!doc.place && !doc.spot) || !Locations.isRough(doc.point)) continue;
      const from = located(doc);
      const group = groups.get(JSON.stringify(from)) ?? { from, things: [] };
      group.things.push({ collection, id: snapshot.id, name: doc.name ?? doc.texts?.[0]?.title ?? "" });
      groups.set(JSON.stringify(from), group);
    }
  }
  return [...groups.values()];
}

async function propose() {
  let free = 0;
  const geocoder = nominatimGeocoder({
    turns: async () => {
      const turn = nextTurn(free, Date.now());
      free = turn.free;
      return turn.wait;
    },
    url: process.env.GEOCODER_URL,
    agent: process.env.GEOCODER_AGENT,
  });
  const countries = new Intl.DisplayNames(["en"], { type: "region" });
  const changes = [];
  for (const { from, things } of await kept()) {
    const found = await geocoder.search([from.spot, from.place, countries.of(from.location)].filter(Boolean).join(", "));
    const { to, note, options } = proposal(from, found);
    changes.push({ from, to, note, ...(options ? { options } : {}), things });
    console.log(`${[from.spot, from.place].filter(Boolean).join(", ")}, ${from.location} (${things.length}) -> ${to ? [to.spot, to.place].filter(Boolean).join(", ") : "unchanged"}: ${note}`);
  }
  fs.writeFileSync(file, json({ changes }));
  console.log(`\n${changes.length} places, ${changes.filter((c) => c.to).length} to change. Nothing is changed yet. Read ${file}, then run again with --apply.`);
}

async function write() {
  const { changes } = JSON.parse(fs.readFileSync(file, "utf8"));
  const todo = [];
  for (const { from, to, things } of changes) {
    if (!to || sameAs(from, to)) continue;
    const wrong = Locations.error(to);
    if (wrong) throw new Error(`${from.spot ?? from.place}: ${wrong} (nothing is written)`);
    for (const thing of things) {
      const ref = db.collection(thing.collection).doc(thing.id);
      const now = (await ref.get()).data();
      if (!now) console.log(`gone: ${thing.collection}/${thing.id} ${thing.name}`);
      else if (!sameAs(located(now), from)) console.log(`changed since the proposal, left as it is: ${thing.collection}/${thing.id} ${thing.name}`);
      else todo.push({ ref, thing, from: located(now), to: Locations.kept(to) });
    }
  }
  if (!todo.length) return console.log("Nothing to change.");
  const backup = path.join(root, "scripts", `location-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(backup, json({ changes: todo.map(({ thing, from, to }) => ({ from: to, to: from, things: [thing] })) }));
  console.log(`The old values are saved in ${backup}`);
  for (const { ref, to } of todo) await ref.update(Object.fromEntries(FIELDS.map((field) => [field, to[field] ?? FieldValue.delete()])));
  console.log(`${todo.length} changed.`);
}

await (apply ? write() : propose());
process.exit(0);
