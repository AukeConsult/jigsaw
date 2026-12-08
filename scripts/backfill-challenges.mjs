#!/usr/bin/env node
/**
 * One-time: gives the challenges that were made before challenge documents their documents, and those that do not say whether they are public or private their mode.
 *
 * Before, a challenge was only rounds that carry the same `challengeId`. Now **every challenge id has a document**, `jigsaw-users/<challengeOwner>/challenges/<challengeId>`, and every round of a challenge carries
 * `challengeOwner` too (`docs/guide/rounds-and-plays.md`, "Challenge documents"). For each challenge id found on the rounds of a picture this script
 *   1. finds who made the challenge: the player of the round whose id is the challenge id; if that round is gone, the player of the round started first;
 *   2. makes the document from the round it was made from (the cut, the difficulty and the clock), if it is not there;
 *   3. puts `challengeOwner` on every round of the challenge that lacks it (or has another);
 *   4. works the document out from the rounds, as the service does it (`ChallengeBook.refresh`), using the BUILT code in `functions/lib` (run `npm --prefix functions run build` first);
 *   5. when the document does not say whether the challenge is public or private: takes the mode of the round it was made from and **gives every round of it the same** (`ChallengeBook.choose`), so a round can become public by this. A
 *      document that says it already is left as it is.
 * A round of the challenge that does not fit it (another cut or difficulty) is reported and counted as it is: nothing is taken away from a round.
 *
 * **It writes to the database that the service account belongs to. Without --apply nothing is written: it only reads and says what it would do.** It is safe to run again: it only makes what is missing and works the rest out anew.
 * Run it AFTER `functions:jigsaw` is deployed: the old function drops `challengeOwner` when it saves a round.
 *
 * Usage (node scripts/backfill-challenges.mjs <options>):
 *   (no option)     read the production project with the service account and say what would change; change nothing
 *   --apply         write it
 *   --key <file>    a service account key file (instead of GOOGLE_APPLICATION_CREDENTIALS)
 *   --project <id>  the Firebase project (default: sevenfriends)
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8090 reads and writes the emulator instead (no key needed)
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
};
const apply = args.includes("--apply");
const project = option("--project", "sevenfriends");
const key = option("--key", process.env.GOOGLE_APPLICATION_CREDENTIALS);
const emulator = process.env.FIRESTORE_EMULATOR_HOST;

const require = createRequire(path.join(root, "functions", "package.json"));
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
for (const built of ["lib/jigsaw/challenge-book.js", "lib/jigsaw/challenge-store.js", "lib/jigsaw/plays.js", "lib/models/index.js"]) {
  if (!fs.existsSync(path.join(root, "functions", built))) throw new Error(`functions/${built} is missing: run npm --prefix functions run build first`);
}
const { ChallengeBook } = require(path.join(root, "functions", "lib", "jigsaw", "challenge-book.js"));
const { firestoreChallengeStore } = require(path.join(root, "functions", "lib", "jigsaw", "challenge-store.js"));
const { firestorePlayStore } = require(path.join(root, "functions", "lib", "jigsaw", "plays.js"));
const { Challenges, JIGSAW } = require(path.join(root, "functions", "lib", "models", "index.js"));

if (emulator) initializeApp({ projectId: project });
else {
  if (!key) throw new Error("production needs a service account: set GOOGLE_APPLICATION_CREDENTIALS or pass --key <file> (or set FIRESTORE_EMULATOR_HOST for the emulator)");
  initializeApp({ credential: cert(JSON.parse(fs.readFileSync(key, "utf8"))), projectId: project });
}
const db = getFirestore();

console.log(emulator ? `Target: the EMULATOR at ${emulator}` : `Target: PRODUCTION, the project ${project}`);
console.log(apply ? "Mode: --apply: this WRITES." : "Mode: dry run: nothing is written (add --apply to write).");

const plays = firestorePlayStore();
const store = firestoreChallengeStore();
const jigsawOf = async (id) => {
  const doc = await db.collection(JIGSAW).doc(id).get();
  return doc.exists ? { id, ...doc.data() } : null;
};
const book = new ChallengeBook(plays, store, jigsawOf);

const found = { jigsaws: 0, challenges: 0, made: 0, kept: 0, stamped: 0, moded: 0, changed: 0, odd: 0, failed: 0 };
const jigsawIds = (await db.collection(JIGSAW).select().get()).docs.map((d) => d.id);
for (const jigsawId of jigsawIds) {
  found.jigsaws++;
  const jigsaw = await jigsawOf(jigsawId);
  if (!jigsaw) continue;
  for (const { challengeId } of await plays.challenged(jigsawId)) {
    try {
      const rounds = await plays.ofChallenge(jigsawId, challengeId);
      if (!rounds.length) continue;
      found.challenges++;
      const lead = rounds.find((p) => p.id === challengeId) ?? [...rounds].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))[0];
      const owner = lead.userId;
      const existing = await store.get(owner, challengeId);
      if (existing) found.kept++;
      else {
        found.made++;
        console.log(`  ${jigsawId}: the challenge ${challengeId} gets its document under ${owner} (${rounds.length} rounds)`);
      }
      const identity = existing ?? Challenges.made(challengeId, owner, jigsaw, lead, Date.now());
      for (const round of rounds) {
        if (!Challenges.fits(identity, jigsaw, round)) {
          found.odd++;
          console.log(`  ${jigsawId}: the round ${round.id} does not fit the challenge ${challengeId} (another cut or difficulty): counted as it is`);
        }
        if (round.challengeOwner !== owner) {
          found.stamped++;
          if (apply) await db.collection(JIGSAW).doc(jigsawId).collection("plays").doc(round.id).update({ challengeOwner: owner });
        }
      }
      // the mode of the challenge, when the document does not say it yet: that of the round it was made from, for all its rounds
      const mode = existing?.private === undefined ? Challenges.modeOf(challengeId, rounds, jigsaw) : undefined;
      if (mode !== undefined) {
        found.moded++;
        const differ = rounds.filter((r) => !!r.private !== (mode || r.userName === ""));
        found.changed += differ.length;
        for (const r of differ) console.log(`  ${jigsawId}: the round ${r.id} becomes ${mode ? "private" : "public"}, as the challenge ${challengeId}`);
      }
      if (apply) {
        if (!existing) await store.create(identity);
        if (mode === undefined) await book.refresh({ challengeId, challengeOwner: owner });
        else await book.choose(jigsawId, { challengeId, challengeOwner: owner }, mode);
      }
    } catch (err) {
      found.failed++;
      console.error(`  ${jigsawId}: the challenge ${challengeId} could not be done:`, err);
    }
  }
}

console.log(
  `${apply ? "Done" : "Would do"}: ${found.jigsaws} pictures read, ${found.challenges} challenges found, ${found.made} documents ${apply ? "made" : "to make"}, ${found.kept} there already, ` +
    `${found.stamped} rounds ${apply ? "given" : "to give"} their challengeOwner, ${found.moded} challenges ${apply ? "given" : "to give"} their mode, ${found.changed} rounds ${apply ? "made" : "to make"} public or private with it, ${found.odd} rounds that do not fit, ${found.failed} failed.`,
);
if (!apply) console.log("Nothing was written. Run it again with --apply to write.");
process.exitCode = found.failed ? 1 : 0;
