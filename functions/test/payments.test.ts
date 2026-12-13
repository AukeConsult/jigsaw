import express from "express";
import Stripe from "stripe";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { mayCharge, paymentSettings, PaymentSettings } from "../src/payments/settings";
import { Intent, PaymentGateway, stripeGateway } from "../src/payments/stripe";
import type { TransactionStore } from "../src/payments/store";
import { AccountTransaction, JigsawUserSpec, JigsawUsers, LICENSE_PRODUCT, Licenses, PaymentEvent, Prices, Transactions } from "../src/models";
import { memoryUsers } from "./memory-plays";

// Paying for the full license: the transactions (a payment is a plus, the license a minus), the two routes and the webhook. No test calls Stripe: only the check of a signature is Stripe's own.

const WEBHOOK_SECRET = "whsec_test_secret";
const SETTINGS: PaymentSettings = { on: true, prices: Prices.parse("EUR:1000,NOK:10000"), publishableKey: "pk_test_1", secretKey: "sk_test_1", webhookSecret: WEBHOOK_SECRET };

/** a transaction store in memory that does what the Firestore one does: the rules are the model's, the account gets its balance and license */
function memoryTransactions(users: ReturnType<typeof memoryUsers>) {
  const all = new Map<string, AccountTransaction>();
  const ofAccount = async (account: string) => [...all.values()].filter((t) => t.account === account);
  const store: TransactionStore = {
    async get(id) {
      return all.get(id) ?? null;
    },
    async add(transaction) {
      all.set(transaction.id, transaction);
    },
    ofAccount,
    async apply(paymentId, event, now) {
      const payment = all.get(paymentId);
      if (!payment) return;
      const user = (await users.get(payment.account)) as (JigsawUserSpec & { balance?: unknown }) | null;
      const written = Transactions.after(await ofAccount(payment.account), paymentId, event, now, !!user);
      for (const transaction of written) all.set(transaction.id, transaction);
      if (!user || !written.length) return;
      const next = await ofAccount(payment.account);
      const license = Licenses.from(next);
      user.balance = Transactions.balance(next);
      if (license) user.license = license;
      else delete user.license;
    },
  };
  return { all, store };
}

/** Stripe as the tests have it: the payments it has, and its own check of a signature */
function fakeStripe(settings: () => PaymentSettings) {
  const intents = new Map<string, Intent>();
  let n = 0;
  const gateway: PaymentGateway = {
    async create({ amount, currency, metadata }) {
      const id = `pi_${++n}`;
      intents.set(id, { id, status: "requires_payment_method", amount, currency: currency.toLowerCase(), metadata });
      return { id, clientSecret: `${id}_secret` };
    },
    async intent(id) {
      const found = intents.get(id);
      if (!found) throw new Error("No such payment");
      return found;
    },
    event: stripeGateway(settings).event,
  };
  return { intents, gateway };
}

/** `karin` has a login (the token "karin"), `open` has none, `pub` is a publisher with a login */
async function setup(settings: PaymentSettings = SETTINGS) {
  const users = memoryUsers("karin", "open", "pub");
  for (const id of ["karin", "pub"]) (await users.get(id))!.firebaseUids = [`login-${id}`];
  (await users.get("pub"))!.level = "publisher";
  const transactions = memoryTransactions(users);
  const stripe = fakeStripe(() => settings);
  let now = 1_000;
  const later = (ms: number) => void (now += ms);
  const app = createJigsawApp({
    users,
    now: () => ++now,
    logons: { verifier: { verify: async (token) => ({ uid: `login-${token}` }) }, directory: { gone: async () => [] } },
    payments: { store: transactions.store, gateway: stripe.gateway, settings: () => settings },
  });
  const as = (id: string, req: request.Test) => req.set("X-Jigsaw-User", id).set("Authorization", `Bearer ${id}`);
  const offer = (id: string) => as(id, request(app).get("/jigsaw/api/payments/license"));
  const start = (id: string, currency: string) => as(id, request(app).post("/jigsaw/api/payments/license/intent")).send({ currency });
  /** Stripe tells the webhook something, signed as Stripe signs it */
  const tell = (type: string, object: object, secret = WEBHOOK_SECRET) => {
    const payload = JSON.stringify({ id: "evt_1", object: "event", type, data: { object } });
    return request(app).post("/jigsaw/api/payments/webhook").set("Content-Type", "application/json").set("stripe-signature", Stripe.webhooks.generateTestHeaderString({ payload, secret })).send(payload);
  };
  const succeed = (id: string) => {
    const intent = stripe.intents.get(id)!;
    intent.status = "succeeded";
    return tell("payment_intent.succeeded", intent);
  };
  const refund = (id: string) => tell("charge.refunded", { payment_intent: id, refunded: true });
  const account = async (id: string) => (await users.get(id)) as JigsawUserSpec & { balance?: Record<string, number> };
  const rows = () => [...transactions.all.values()].map((t) => [t.type, t.amount, t.status]);
  return { app, users, transactions, stripe, as, offer, start, tell, succeed, refund, account, rows, later };
}

const bought = async () => {
  const s = await setup();
  const checkout = (await s.start("karin", "NOK").expect(201)).body;
  await s.succeed("pi_1").expect(200);
  return { ...s, checkout };
};

describe("the settings of paying", () => {
  it("reads the prices: only currencies the app knows and whole amounts above 0, each once", () => {
    expect(Prices.parse("EUR:1000, nok:10000")).toEqual([{ currency: "EUR", amount: 1000 }, { currency: "NOK", amount: 10000 }]);
    expect(Prices.parse("JPY:1000,EUR:10.5,EUR:0,EUR:-1,EUR,:5")).toEqual([]);
    expect(Prices.parse("EUR:1000,EUR:2000")).toEqual([{ currency: "EUR", amount: 1000 }]);
    expect(Prices.parse(undefined)).toEqual([]);
    expect(Prices.first(SETTINGS.prices, "NOK")?.amount).toBe(10000);
    expect(Prices.first(SETTINGS.prices, "SEK")?.currency).toBe("EUR");
  });

  it("charges only when switched on, with a price and real keys: a secret that holds not-set is no key", () => {
    const env = { PAYMENT: "on", LICENSE_PRICES: "EUR:1000", STRIPE_PUBLISHABLE_KEY: "pk_test_1", JIGSAW_STRIPE_SECRET_KEY: "sk_test_1", JIGSAW_STRIPE_WEBHOOK_SECRET: "whsec_1" };
    expect(mayCharge(paymentSettings(env))).toBe(true);
    for (const without of Object.keys(env)) expect(mayCharge(paymentSettings({ ...env, [without]: "" }))).toBe(false);
    expect(mayCharge(paymentSettings({ ...env, JIGSAW_STRIPE_SECRET_KEY: "not-set" }))).toBe(false);
    expect(mayCharge(paymentSettings({ ...env, PAYMENT: "off" }))).toBe(false);
    expect(mayCharge(paymentSettings({}))).toBe(false);
  });
});

describe("the transactions", () => {
  const price = { currency: "EUR", amount: 1000 };
  const started = (id: string) => Transactions.start(id, "karin", LICENSE_PRODUCT, price, 1);
  const apply = (all: AccountTransaction[], id: string, event: PaymentEvent, mayBuy = true) => {
    const written = Transactions.after(all, id, event, 5, mayBuy);
    return [...all.filter((t) => !written.some((w) => w.id === t.id)), ...written];
  };
  const brief = (all: AccountTransaction[]) => all.map((t) => `${t.id} ${t.type} ${t.amount}`).sort();

  it("a payment is a plus and the license a minus: the balance is 0 when what was paid is spent", () => {
    const all = apply([started("a")], "a", "paid");
    expect(brief(all)).toEqual(["a payment 1000", "a-license license -1000"]);
    expect(Transactions.balance(all)).toEqual({ EUR: 0 });
    expect(Licenses.from(all)).toEqual({ paymentId: "a", boughtAt: 5 });
    expect(Transactions.after(all, "a", "paid", 9, true)).toEqual([]); // told twice
  });

  it("counts nothing before it is paid, and a failed try can be paid afterwards", () => {
    expect(Transactions.balance([started("a")])).toEqual({});
    const failed = apply([started("a")], "a", "failed");
    expect(failed[0].status).toBe("failed");
    expect(Licenses.from(apply(failed, "a", "paid"))?.paymentId).toBe("a");
    expect(Transactions.after([], "a", "paid", 5, true)).toEqual([]); // a payment we have not started
  });

  it("a refund adds the two the other way round and takes nothing out", () => {
    const all = apply(apply([started("a")], "a", "paid"), "a", "refunded");
    expect(brief(all)).toEqual(["a payment 1000", "a-license license -1000", "a-license-refund license 1000", "a-refund payment -1000"]);
    expect(Transactions.balance(all)).toEqual({ EUR: 0 });
    expect(Licenses.from(all)).toBeNull();
    expect(Transactions.after(all, "a", "refunded", 9, true)).toEqual([]);
    expect(Transactions.after(all, "a", "paid", 9, true)).toEqual([]); // told late: a refund is final
  });

  it("copes with a refund that is told before the payment", () => {
    const all = apply([started("a")], "a", "refunded");
    expect(brief(all)).toEqual(["a payment 1000", "a-refund payment -1000"]);
    expect(Transactions.balance(all)).toEqual({ EUR: 0 });
    expect(Licenses.from(all)).toBeNull();
  });

  it("keeps a second payment as balance, and spends it when the first is refunded", () => {
    const two = apply(apply([started("a"), started("b")], "a", "paid"), "b", "paid");
    expect(Transactions.balance(two)).toEqual({ EUR: 1000 });
    expect(Licenses.from(apply(two, "b", "refunded"))?.paymentId).toBe("a");
    const moved = apply(two, "a", "refunded");
    expect(Licenses.from(moved)?.paymentId).toBe("b");
    expect(Transactions.balance(moved)).toEqual({ EUR: 0 });
  });

  it("spends nothing for an account that is gone", () => {
    const all = apply([started("a")], "a", "paid", false);
    expect(brief(all)).toEqual(["a payment 1000"]);
    expect(Transactions.balance(all)).toEqual({ EUR: 1000 });
  });
});

describe("paying for the license", () => {
  it("tells an account where it stands and what it costs", async () => {
    const { app, offer } = await setup();
    expect((await offer("karin").expect(200)).body).toEqual({ enabled: true, prices: SETTINGS.prices, state: "buy" });
    expect((await offer("pub")).body.state).toBe("unlimited");
    expect((await offer("open")).body.state).toBe("login");
    expect((await request(app).get("/jigsaw/api/payments/license")).body.state).toBe("login");
    expect((await request(app).get("/jigsaw/api/payments/license").set("X-Jigsaw-User", "karin")).status).toBe(401); // its own: the login is asked for
  });

  it("takes the amount from the price, never from the page, and marks the payment as this app's without a uid", async () => {
    const { as, app, stripe, rows } = await setup();
    const res = await as("karin", request(app).post("/jigsaw/api/payments/license/intent")).send({ currency: "NOK", amount: 1 }).expect(201);
    expect(res.body).toEqual({ currency: "NOK", amount: 10000, clientSecret: "pi_1_secret", publishableKey: "pk_test_1" });
    expect(stripe.intents.get("pi_1")!.metadata).toEqual({ app: "jigsaw", product: "jigsaw-license", account: "karin" });
    expect(rows()).toEqual([["payment", 10000, "pending"]]);
  });

  it("starts no payment that should not be: no login, no need, an unknown currency, or switched off", async () => {
    const { start, rows } = await setup();
    expect((await start("open", "EUR")).status).toBe(403);
    expect((await start("pub", "EUR")).status).toBe(403);
    expect((await start("karin", "USD")).status).toBe(400);
    expect(rows()).toEqual([]);
    const off = await setup({ ...SETTINGS, on: false });
    expect((await off.start("karin", "EUR")).status).toBe(503);
    expect((await off.offer("karin")).body.enabled).toBe(false);
  });

  it("gives the license when Stripe says it is paid, and tells it to nobody else", async () => {
    const { offer, start, rows, account } = await bought();
    expect(rows()).toEqual([["payment", 10000, "completed"], ["license", -10000, "completed"]]);
    expect((await account("karin")).balance).toEqual({ NOK: 0 });
    expect((await account("karin")).license?.paymentId).toBe("pi_1");
    expect((await offer("karin")).body).toMatchObject({ state: "licensed", boughtAt: expect.any(Number) });
    expect((await start("karin", "EUR")).status).toBe(403); // once
    expect(JigsawUsers.publicOf(await account("karin"), "karin")).not.toHaveProperty("license");
  });

  it("asks Stripe about a pending payment when the webhook has not arrived", async () => {
    const { offer, start, stripe } = await setup();
    await start("karin", "EUR");
    expect((await offer("karin")).body.state).toBe("buy");
    stripe.intents.get("pi_1")!.status = "succeeded";
    expect((await offer("karin")).body.state).toBe("licensed");
  });

  it("starts no second payment while one is being processed, also days later", async () => {
    const { offer, start, stripe, rows, later } = await setup();
    await start("karin", "EUR");
    stripe.intents.get("pi_1")!.status = "processing";
    later(5 * 24 * 60 * 60 * 1000);
    expect((await offer("karin")).body).toMatchObject({ state: "buy", processing: true });
    expect((await start("karin", "EUR").expect(409)).body.error).toBe("A payment is being processed: wait until it is through.");
    expect(rows()).toHaveLength(1);
    stripe.intents.get("pi_1")!.status = "requires_payment_method"; // it did not go through
    expect((await offer("karin")).body).not.toHaveProperty("processing");
    await start("karin", "EUR").expect(201);
  });

  it("asks about the newest payments first, however many were started and left", async () => {
    const { start, stripe } = await setup();
    for (let i = 0; i < 6; i++) await start("karin", "EUR").expect(201);
    stripe.intents.get("pi_6")!.status = "processing";
    await start("karin", "EUR").expect(409);
  });

  it("takes the license away when all of it is refunded, and not for a part", async () => {
    const { tell, refund, account, rows } = await bought();
    await tell("charge.refunded", { payment_intent: "pi_1", refunded: false }).expect(200);
    expect((await account("karin")).license).toBeDefined();
    await refund("pi_1").expect(200);
    expect((await account("karin")).license).toBeUndefined();
    expect((await account("karin")).balance).toEqual({ NOK: 0 });
    expect(rows()).toHaveLength(4);
  });

  it("does not honour a payment that is not what was recorded", async () => {
    const { start, succeed, stripe, rows } = await setup();
    await start("karin", "EUR");
    stripe.intents.get("pi_1")!.amount = 1;
    await succeed("pi_1").expect(200);
    expect(rows()).toEqual([["payment", 1000, "pending"]]);
  });
});

describe("our webhook on a Stripe account that Seven Friends uses too", () => {
  it("does nothing with a donation of Seven Friends: paid, failed or refunded", async () => {
    const { stripe, tell, rows } = await setup();
    const donation: Intent = { id: "pi_sf", status: "succeeded", amount: 500, currency: "eur", metadata: { uid: "someone", product: "donation" } };
    stripe.intents.set(donation.id, donation);
    for (const [type, object] of [["payment_intent.succeeded", donation], ["payment_intent.payment_failed", donation], ["charge.refunded", { payment_intent: donation.id, refunded: true }]] as const) {
      await tell(type, object).expect(200); // answered, so Stripe does not send it again
    }
    expect(rows()).toEqual([]);
  });

  it("never writes the uid by which Seven Friends knows its payments", async () => {
    const { start, stripe } = await setup();
    await start("karin", "EUR");
    expect(stripe.intents.get("pi_1")!.metadata).not.toHaveProperty("uid");
  });

  it("checks the signature on the raw JSON as sent, also where Cloud Functions has parsed it first and keeps the bytes in rawBody", async () => {
    const { app, start, stripe, rows } = await setup();
    await start("karin", "EUR");
    const paid = stripe.intents.get("pi_1")!;
    paid.status = "succeeded";
    // what the deployed function gets: the body is read and parsed before our app sees the request
    const deployed = express().use(express.json({ verify: (req, _res, bytes) => void ((req as { rawBody?: Buffer }).rawBody = bytes) })).use(app);
    // laid out as Stripe lays it out: written again from the parsed object it would be other bytes
    const payload = JSON.stringify({ id: "evt_1", object: "event", type: "payment_intent.succeeded", data: { object: paid } }, null, 2);
    await request(deployed).post("/jigsaw/api/payments/webhook").set("Content-Type", "application/json").set("stripe-signature", Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET })).send(payload).expect(200);
    expect(rows()).toEqual([["payment", 1000, "completed"], ["license", -1000, "completed"]]);
  });

  it("refuses a call that is not signed with the secret of our own address", async () => {
    const { app, tell, start, stripe, rows } = await setup();
    await start("karin", "EUR");
    stripe.intents.get("pi_1")!.status = "succeeded";
    await tell("payment_intent.succeeded", stripe.intents.get("pi_1")!, "whsec_of_seven_friends").expect(400);
    await request(app).post("/jigsaw/api/payments/webhook").set("Content-Type", "application/json").send("{}").expect(400);
    expect(rows()).toEqual([["payment", 1000, "pending"]]);
  });
});
