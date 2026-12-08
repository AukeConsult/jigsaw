import express from "express";
import { Payments } from "../models";
import { apiRouter, bad } from "../common/http";
import { PaymentSettings } from "./settings";
import { Intent, PaymentGateway, StripeEvent } from "./stripe";
import { TransactionStore } from "./store";
import { complete } from "./settle";

export interface WebhookDeps {
  store: TransactionStore;
  gateway: PaymentGateway;
  settings: () => PaymentSettings;
  now: () => number;
}

/**
 * **Our webhook**, `POST /jigsaw/api/payments/webhook`: an address of its own at Stripe, with its own signing secret. Stripe sends every address the events of the kinds it has chosen, so Seven
 * Friends' payments (the same Stripe account) come here too: **they are answered 200 and nothing is done**, so they are not sent again. It works also while paying is switched off, since a
 * payment made before must still be recorded or refunded. What fails is answered with an error, and Stripe tries again. It is mounted before the JSON parser: the signature is of the exact bytes.
 */
export function webhookRouter(deps: WebhookDeps): express.Router {
  const router = apiRouter();
  router.post("/", express.raw({ type: "application/json", limit: "600kb" }), async (req, res) => {
    const secret = deps.settings().webhookSecret;
    const signature = req.header("stripe-signature");
    if (!secret || !signature) return bad(res, "Not a Stripe call.");
    let event: StripeEvent;
    try {
      // Cloud Functions has read the body already and keeps the exact bytes in rawBody (express.raw covers a plain Express, as in the tests)
      event = deps.gateway.event((req as { rawBody?: Buffer }).rawBody ?? (req.body as Buffer), signature, secret);
    } catch (err) {
      console.error("A webhook call was refused:", (err as Error).message); // never the body or the secret
      return bad(res, "Bad signature.");
    }
    await handleEvent(event, deps);
    res.json({ received: true });
  });
  return router;
}

/** The mark of a payment as an event carries it. */
const metadataOf = (object: Record<string, unknown>) => (object["metadata"] ?? {}) as Record<string, string>;

/** One event of Stripe. Safe to run twice: Stripe repeats itself. */
export async function handleEvent(event: StripeEvent, deps: WebhookDeps): Promise<void> {
  const { object } = event;
  if (event.type === "payment_intent.succeeded") {
    if (!Payments.ours(metadataOf(object))) return;
    // as Stripe itself has it now, not as the event tells it
    await complete(await deps.gateway.intent(String(object["id"])), deps.store, deps.now());
  } else if (event.type === "payment_intent.payment_failed") {
    if (Payments.ours(metadataOf(object))) await deps.store.apply(String(object["id"]), "failed", deps.now());
  } else if (event.type === "charge.refunded") {
    // only a refund of all of it takes away what was paid for; a refund names no app by itself, so the payment is asked for and its mark read
    const paid = object["payment_intent"];
    const id = typeof paid === "string" ? paid : (paid as Intent | null | undefined)?.id;
    if (!id || object["refunded"] !== true) return;
    if (Payments.ours((await deps.gateway.intent(id)).metadata)) await deps.store.apply(id, "refunded", deps.now());
  }
}
