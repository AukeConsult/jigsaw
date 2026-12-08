#!/usr/bin/env node
/**
 * Puts the secret keys of the top-level `/.env` (OpenAI, Stripe) in the Firebase secrets of the project, so the deployed function has them (`npm run deploy` and `npm run deploy:functions` run it
 * first, after `sync-env`). A key goes to `firebase` on its standard input, never on the command line, and is never printed. It only adds new versions of these secrets (their names are the
 * jigsaw's own, the project is shared with Seven Friends); it deploys nothing.
 *
 * The OpenAI key has to be there. Stripe's two keys have to be there when `PAYMENT=on`. With no key of Stripe, a secret that does not exist yet is made holding "not-set" (a function cannot be
 * deployed without the secrets it declares), and one that exists is left as it is.
 *
 *   --check   say whether the keys are there, change nothing
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { NOT_SET, SECRETS, parseEnv } from "./sync-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = path.join(root, ".env");
const env = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {};
const paying = ["on", "true", "1", "yes"].includes((env.PAYMENT ?? "").toLowerCase());
const missing = Object.keys(SECRETS).filter((key) => (key === "OPENAI_API_KEY" || paying) && !env[key]);
if (missing.length) {
  console.error(`deploy-secrets: ${missing.join(", ")} missing in /.env: the deployed function could not ${missing.includes("OPENAI_API_KEY") ? "classify" : "take payments"}. Fill it in and run the deploy again.`);
  process.exit(1);
}
if (process.argv.includes("--check")) {
  console.log("deploy-secrets: the keys are in /.env");
  process.exit(0);
}
const project = env.FIREBASE_PROJECT_ID || "sevenfriends";
const shell = process.platform === "win32";

/** Whether the secret is there. Anything but "there" or "not found" stops here, so a real key is never written over by "not-set". */
function exists(name) {
  const run = spawnSync("firebase", ["functions:secrets:get", name, "--project", project], { encoding: "utf8", shell });
  if (run.status === 0) return true;
  if (/not found|404/i.test(`${run.stdout}${run.stderr}`)) return false;
  console.error(`deploy-secrets: could not tell whether the secret ${name} is in ${project}.\n${run.stderr ?? ""}`);
  process.exit(run.status ?? 1);
}

for (const [key, name] of Object.entries(SECRETS)) {
  if (!env[key] && exists(name)) continue;
  const run = spawnSync("firebase", ["functions:secrets:set", name, "--data-file", "-", "--force", "--project", project], { input: env[key] || NOT_SET, stdio: ["pipe", "inherit", "inherit"], shell });
  if (run.status !== 0) {
    console.error(`deploy-secrets: the secret ${name} could not be set in ${project}.`);
    process.exit(run.status ?? 1);
  }
  console.log(`deploy-secrets: ${name} is set in ${project}${env[key] ? "" : " (no key yet)"}`);
}
