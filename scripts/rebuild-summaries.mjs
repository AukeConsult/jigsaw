#!/usr/bin/env node
/**
 * Makes the summary documents of the jigsaws (`jigsaw-summaries`, `functions/src/jigsaw/summaries.ts`) from the jigsaws themselves. The service keeps them right by itself at every write of a
 * jigsaw; this is for the first time, after a change to what a summary holds, and for a repair. The app can be used while it runs.
 *
 * 1. `node scripts/rebuild-summaries.mjs` says how the summaries differ from the jigsaws. **Nothing is changed.**
 * 2. `node scripts/rebuild-summaries.mjs --apply` makes them anew. Until this has been done once, the search reads the jigsaws themselves.
 *
 *   --key <file>   a service account key file (instead of GOOGLE_APPLICATION_CREDENTIALS), needed for the live project
 *   --local        the emulator of `npm run dev` instead of the live project
 *
 * The first time for the live project: apply the index exemption (`node scripts/sync-firestore.mjs --indexes --apply`), then `npm run deploy` (so that writes keep the summaries right), then this.
 * Run `npm --prefix functions run build` first when the functions have not been built.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "functions", "package.json"));
const { initializeApp, cert } = require("firebase-admin/app");
const { firestoreSummaries } = require("./lib/jigsaw/summaries");

const args = process.argv.slice(2);
const local = args.includes("--local");
const key = args.includes("--key") ? args[args.indexOf("--key") + 1] : process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (local) process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8090";
else if (!key || !fs.existsSync(key)) {
  console.error(key ? `There is no key file at ${key}.` : "The live project needs a service account key file.");
  console.error("Download one: Firebase console -> project sevenfriends -> Project settings -> Service accounts -> Generate new private key.");
  console.error("Then give its own path with --key <file> (or GOOGLE_APPLICATION_CREDENTIALS). --local is the emulator and needs none.");
  process.exit(1);
}
initializeApp(local ? { projectId: "demo-canvas" } : { credential: cert(JSON.parse(fs.readFileSync(key, "utf8"))), projectId: "sevenfriends" });

const summaries = firestoreSummaries();
const say = async () => {
  const d = await summaries.compare();
  console.log(`${d.jigsaws} jigsaws. Summaries: ${d.missing} missing, ${d.different} different, ${d.extra} of jigsaws that are not there. The search reads ${d.inUse ? "the summaries" : "the jigsaws themselves"}.`);
};

await say();
if (!args.includes("--apply")) {
  console.log("Nothing is changed. --apply makes the summaries anew.");
} else {
  const started = Date.now();
  const made = await summaries.rebuild();
  console.log(`Made ${made.parts} summary documents of ${made.jigsaws} jigsaws in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  await say();
}
process.exit(0);
