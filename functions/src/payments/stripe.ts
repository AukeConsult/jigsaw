import Stripe from "stripe";
import { Price } from "../models";
import { PaymentSettings } from "./settings";

// What the payments ask of Stripe, in one place (the tests give a fake). The Stripe account is shared with Seven Friends: what tells the payments apart is their metadata (`Payments.metadata`).

/** What the card statement says after the name of the Stripe account, so a buyer knows what it was for. */
const STATEMENT_SUFFIX = "JIGSAW";

/** A payment as Stripe has it (a PaymentIntent). */
export interface Intent {
  id: string;
  status: string;
  /** what was received, in the smallest unit */
  amount: number;
  currency: string;
  metadata: Record<string, string>;
}

/** One thing Stripe tells the webhook. */
export interface StripeEvent {
  type: string;
  object: Record<string, unknown>;
}

export interface PaymentGateway {
  /** starts a payment: its id, and the secret the page shows Stripe's form with */
  create(order: Price & { description: string; metadata: Record<string, string> }): Promise<{ id: string; clientSecret: string }>;
  intent(id: string): Promise<Intent>;
  /** what a call of the webhook says; throws when it is not signed with the secret of our address */
  event(body: Buffer, signature: string, secret: string): StripeEvent;
}

export function stripeGateway(settings: () => PaymentSettings): PaymentGateway {
  let client: Stripe | undefined;
  /** made when first needed: the keys are secrets of the function, there only while it answers */
  const stripe = (): Stripe => {
    const secretKey = settings().secretKey;
    if (!secretKey) throw new Error("The secret key of Stripe is not set");
    return (client ??= new Stripe(secretKey));
  };
  return {
    async create({ amount, currency, description, metadata }) {
      const made = await stripe().paymentIntents.create({ amount, currency: currency.toLowerCase(), description, metadata, statement_descriptor_suffix: STATEMENT_SUFFIX, automatic_payment_methods: { enabled: true } });
      if (!made.client_secret) throw new Error("Stripe gave no client secret");
      return { id: made.id, clientSecret: made.client_secret };
    },
    async intent(id) {
      const found = await stripe().paymentIntents.retrieve(id);
      return { id: found.id, status: found.status, amount: found.amount_received, currency: found.currency, metadata: found.metadata ?? {} };
    },
    event(body, signature, secret) {
      const event = Stripe.webhooks.constructEvent(body, signature, secret);
      return { type: event.type, object: event.data.object as unknown as Record<string, unknown> };
    },
  };
}
