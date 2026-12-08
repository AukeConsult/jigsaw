import express from "express";
import type { UserStore } from "../jigsaw/jigsaw-users";
import { AccountLimits, JigsawUserSpec, JigsawUsers, LICENSE_PRODUCT, LicenseCheckout, LicenseOffer, Licenses, Payments, Prices, Transactions } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import { mayCharge } from "./settings";
import { complete } from "./settle";
import { WebhookDeps } from "./webhook";
import { REASONS } from "../models/shared/reasons";

/** How far back a payment that is still pending is asked about at Stripe (milliseconds), and the most that are. */
const PENDING_MS = 24 * 60 * 60 * 1000;
const PENDING_MAX = 5;

/**
 * The full license of the account that asks (`X-Jigsaw-User`; the gate has seen that the login may act as it): GET `/license` the prices and where the account stands (`LicenseOffer`), POST
 * `/license/intent` {currency} starts a payment (`LicenseCheckout`). **The page chooses only the currency: the amount is the price.** Nothing here says that anything is paid: the webhook does,
 * and, in case it did not arrive, Stripe is asked about the recent payments that are still pending when the license is looked at.
 */
export function licenseRouter(deps: WebhookDeps & { users: UserStore }): express.Router {
  const router = apiRouter();

  const accountOf = async (me: string | undefined): Promise<JigsawUserSpec | null> => (me && !JigsawUsers.idError(me) ? deps.users.get(me) : null);

  const checkPending = async (account: string): Promise<void> => {
    if (!deps.settings().secretKey) return;
    const since = deps.now() - PENDING_MS;
    const pending = (await deps.store.ofAccount(account)).filter((p) => p.type === "payment" && p.status === "pending" && p.createdAt > since).sort((a, b) => b.createdAt - a.createdAt);
    for (const payment of pending.slice(0, PENDING_MAX)) {
      try {
        await complete(await deps.gateway.intent(payment.id), deps.store, deps.now());
      } catch (err) {
        console.error("Could not ask about a pending payment:", (err as Error).message);
      }
    }
  };

  router.get("/license", async (req, res) => {
    let account = await accountOf(askerOf(req));
    if (account && Licenses.state(account) === "buy") {
      await checkPending(account.id);
      account = await accountOf(account.id);
    }
    const settings = deps.settings();
    const license = Licenses.has(account) ? account!.license : undefined;
    const again = license ? AccountLimits.publishAgainAt(account!.publishedAt, deps.now()) : null;
    const offer: LicenseOffer = { enabled: mayCharge(settings), prices: settings.prices, state: Licenses.state(account), ...(license ? { boughtAt: license.boughtAt } : {}), ...(again ? { publishAgainAt: again } : {}) };
    res.json(offer);
  });

  router.post("/license/intent", async (req, res) => {
    const settings = deps.settings();
    if (!mayCharge(settings)) return bad(res, REASONS.payingOff, 503);
    const account = await accountOf(askerOf(req));
    const refused = Licenses.refusal(Licenses.state(account));
    if (!account || refused) return bad(res, refused, 403);
    const price = Prices.in(settings.prices, (req.body as { currency?: unknown } | undefined)?.currency);
    if (!price) return bad(res, "Choose a currency from the list.");
    const order = { product: LICENSE_PRODUCT, account: account.id };
    const made = await deps.gateway.create({ ...price, description: LICENSE_PRODUCT, metadata: Payments.metadata(order) });
    // recorded before the page can pay it: a payment with no record is not honoured
    await deps.store.add(Transactions.start(made.id, order.account, order.product, price, deps.now()));
    const checkout: LicenseCheckout = { ...price, clientSecret: made.clientSecret, publishableKey: settings.publishableKey! };
    res.status(201).json(checkout);
  });

  return router;
}
