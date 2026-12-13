import express from "express";
import type { UserStore } from "../jigsaw/jigsaw-users";
import { JigsawUserSpec, JigsawUsers, LICENSE_PRODUCT, LicenseCheckout, LicenseOffer, Licenses, Payments, Prices, Transactions } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";
import { mayCharge } from "./settings";
import { complete } from "./settle";
import { WebhookDeps } from "./webhook";
import { REASONS } from "../models/shared/reasons";

/** How far back a payment that is still pending is asked about at Stripe (milliseconds; a bank payment can be processed for weeks), and the most that are. */
const PENDING_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_MAX = 5;

/**
 * The full license of the account that asks (`X-Jigsaw-User`; the gate has seen that the login may act as it): GET `/license` the prices and where the account stands (`LicenseOffer`), POST
 * `/license/intent` {currency} starts a payment (`LicenseCheckout`). **The page chooses only the currency: the amount is the price.** Nothing here says that anything is paid: the webhook does,
 * and, in case it did not arrive, Stripe is asked about the recent payments that are still pending, or were declined, when the license is looked at. **While one of them is being processed no
 * other is started**, so nobody pays twice.
 */
export function licenseRouter(deps: WebhookDeps & { users: UserStore }): express.Router {
  const router = apiRouter();

  const accountOf = async (me: string | undefined): Promise<JigsawUserSpec | null> => (me && !JigsawUsers.idError(me) ? deps.users.get(me) : null);

  /**
   * Asks Stripe about the recent payments of an account that are still pending, or were declined (another card may be tried on the same payment): one that has succeeded is recorded.
   * Says whether one of them is being processed: the money may still come, as from a bank.
   */
  const checkPending = async (account: string): Promise<boolean> => {
    if (!deps.settings().secretKey) return false;
    const since = deps.now() - PENDING_MS;
    const pending = (await deps.store.ofAccount(account))
      .filter((p) => p.type === "payment" && (p.status === "pending" || p.status === "failed") && p.createdAt > since)
      .sort((a, b) => b.createdAt - a.createdAt);
    let processing = false;
    for (const payment of pending.slice(0, PENDING_MAX)) {
      try {
        const intent = await deps.gateway.intent(payment.id);
        await complete(intent, deps.store, deps.now());
        processing ||= intent.status === "processing";
      } catch (err) {
        console.error("Could not ask about a pending payment:", (err as Error).message);
      }
    }
    return processing;
  };

  /** The account that asks as it stands once Stripe has been asked about its payments, and whether one is being processed. */
  const standing = async (me: string | undefined): Promise<{ account: JigsawUserSpec | null; processing: boolean }> => {
    const account = await accountOf(me);
    if (!account || Licenses.state(account) !== "buy") return { account, processing: false };
    const processing = await checkPending(account.id);
    return { account: await accountOf(account.id), processing };
  };

  router.get("/license", async (req, res) => {
    const { account, processing } = await standing(askerOf(req));
    const settings = deps.settings();
    const license = Licenses.has(account) ? account!.license : undefined;
    const offer: LicenseOffer = { enabled: mayCharge(settings), prices: settings.prices, state: Licenses.state(account), ...(processing ? { processing } : {}), ...(license ? { boughtAt: license.boughtAt } : {}) };
    res.json(offer);
  });

  router.post("/license/intent", async (req, res) => {
    const settings = deps.settings();
    if (!mayCharge(settings)) return bad(res, REASONS.payingOff, 503);
    const { account, processing } = await standing(askerOf(req));
    const refused = Licenses.refusal(Licenses.state(account));
    if (!account || refused) return bad(res, refused, 403);
    if (processing) return bad(res, REASONS.paymentProcessing, 409);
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
