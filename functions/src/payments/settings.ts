import { Price, Prices } from "../models";

// The settings of paying, read from the environment. They are in the top-level `/.env` and are copied to the functions by `scripts/sync-env.mjs`: the switch, the prices and the publishable key in
// `functions/.env`, the two keys of Stripe in `functions/.secret.local` (a deployed function gets them as the Firebase secrets JIGSAW_STRIPE_SECRET_KEY and JIGSAW_STRIPE_WEBHOOK_SECRET).

export interface PaymentSettings {
  /** `PAYMENT=on` */
  on: boolean;
  /** `LICENSE_PRICES`, for example `EUR:1000,NOK:10000` */
  prices: Price[];
  publishableKey?: string;
  secretKey?: string;
  webhookSecret?: string;
}

/** A key of Stripe by what it begins with: anything else (nothing, or the "not-set" a secret holds before there is a key) is no key. */
const key = (value: string | undefined, ...prefixes: string[]): string | undefined => {
  const found = value?.trim();
  return found && prefixes.some((p) => found.startsWith(p)) ? found : undefined;
};

export function paymentSettings(env: Record<string, string | undefined> = process.env): PaymentSettings {
  return {
    on: ["on", "true", "1", "yes"].includes((env.PAYMENT ?? "").trim().toLowerCase()),
    prices: Prices.parse(env.LICENSE_PRICES),
    publishableKey: key(env.STRIPE_PUBLISHABLE_KEY, "pk_"),
    secretKey: key(env.JIGSAW_STRIPE_SECRET_KEY, "sk_", "rk_"),
    webhookSecret: key(env.JIGSAW_STRIPE_WEBHOOK_SECRET, "whsec_"),
  };
}

/** Whether a new payment can be started: switched on, with a price and every key. */
export const mayCharge = (s: PaymentSettings): boolean => s.on && s.prices.length > 0 && !!s.publishableKey && !!s.secretKey && !!s.webhookSecret;
