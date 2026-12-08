import { Payments } from "../models";
import { Intent } from "./stripe";
import { TransactionStore } from "./store";

/**
 * A payment that **Stripe itself** says something about (the webhook, or the service asking): when it has succeeded it is completed. Nothing is done for a payment that is not this app's (the
 * Stripe account is shared with Seven Friends), and one that is not what was recorded is not honoured. Safe to run twice.
 */
export async function complete(intent: Intent, store: TransactionStore, now: number): Promise<void> {
  if (!Payments.ours(intent.metadata) || intent.status !== "succeeded") return;
  const record = await store.get(intent.id);
  if (!record || !Payments.matches(record, intent)) {
    console.error("A payment does not match its record:", intent.id);
    return;
  }
  await store.apply(intent.id, "paid", now);
}
