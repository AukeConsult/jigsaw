import { onRequest } from "firebase-functions/v2/https";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { createJigsawApp } from "./jigsaw/app";
import { firestoreSummaries, summaryTrigger } from "./jigsaw/summaries";
import { JIGSAW } from "./models";

initializeApp();

/**
 * The OpenAI key of the AI classification, a Firebase secret (never in a file that is deployed). Its name starts with JIGSAW_ because the project is shared with Seven Friends: a plain
 * name could be theirs. `npm run deploy` sets it from the top-level /.env first (`scripts/deploy-secrets.mjs`); the emulator reads it from `functions/.secret.local`.
 */
const openAiKey = defineSecret("JIGSAW_OPENAI_API_KEY");

/** The two keys of Stripe (`payments/settings.ts`): secrets for the same reasons, set the same way. Before there are keys they hold "not-set", which is no key. */
const stripeKey = defineSecret("JIGSAW_STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("JIGSAW_STRIPE_WEBHOOK_SECRET");

/**
 * **The summary of a jigsaw is put right whenever its document is written**, however it was written (`jigsaw/summaries.ts`). It is run again when it fails, which does no harm: it writes the
 * jigsaw as it is then. It runs in Belgium, as the rest of the program does (the privacy statement says so), though the database is still in the United States: nobody waits for it.
 */
export const jigsawSummary = onDocumentWritten({ document: `${JIGSAW}/{id}`, region: "europe-west1", memory: "256MiB", maxInstances: 10, retry: true }, summaryTrigger(firestoreSummaries()));

/** The API of the app is one Cloud Function: Hosting sends `/jigsaw/api/**` to it. */
export const jigsawApi = onRequest(
  { region: "europe-west1", invoker: "public", secrets: [openAiKey, stripeKey, stripeWebhookSecret], memory: "256MiB", timeoutSeconds: 60, maxInstances: 10, concurrency: 80, cpu: 1 },
  createJigsawApp(),
);
