import express from "express";
import type { UserStore } from "../jigsaw/jigsaw-users";
import { licenseRouter } from "./license";
import { PaymentSettings, paymentSettings } from "./settings";
import { PaymentGateway, stripeGateway } from "./stripe";
import { TransactionStore, firestoreTransactionStore } from "./store";
import { webhookRouter } from "./webhook";

// **Everything that has to do with money lives in this folder** (and, on the page, in `frontend/src/app/payments/`): the settings (`settings.ts`), what is asked of Stripe (`stripe.ts`), the transactions
// (`store.ts`: a payment is a plus, what it is spent on a minus), the license an account pays for (`license.ts`) and the webhook (`webhook.ts`, `settle.ts`). The rules are the model's (`models/shared/payment.ts`). `docs/guide/payments.md`.

/** What the payments need from outside (the app gives Stripe and Firestore, the tests give memory and a fake). */
export interface PaymentDeps {
  store?: TransactionStore;
  gateway?: PaymentGateway;
  settings?: () => PaymentSettings;
  now?: () => number;
}

/** The parts of the payments that `createJigsawApp` puts in the API, each in its place. */
export interface PaymentParts {
  /** `/payments`, behind the gate */
  router: express.Router;
  /** `/payments/webhook`: **before the JSON parser** and not behind the gate (Stripe is nobody) */
  webhook: express.Router;
}

export function createPayments(users: UserStore, deps: PaymentDeps = {}): PaymentParts {
  const settings = deps.settings ?? (() => paymentSettings());
  const parts = { store: deps.store ?? firestoreTransactionStore(), gateway: deps.gateway ?? stripeGateway(settings), settings, now: deps.now ?? Date.now };
  return { router: licenseRouter({ ...parts, users }), webhook: webhookRouter(parts) };
}
