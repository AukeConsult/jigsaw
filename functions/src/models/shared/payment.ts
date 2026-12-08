// Paying. **What is paid for is the full license of an account**, paid once. Money is kept as **transactions** (the collection `jigsaw-transactions`), each with a plus or a minus:
//   - a `payment` is money in (plus), a `license` is what it is spent on (minus): **the balance of an account is the sum of its completed transactions**, 0 when all that was paid has been spent;
//   - a refund adds the two the other way round (a `payment` with a minus, a `license` with a plus): what has happened is never taken out again.
// Only Stripe's webhook, or the service asking Stripe itself, says that something is paid: never the page. See `docs/guide/payments.md`.

import { AccountLimits, Verifiable } from './account-limits';
import { CURRENCIES } from './locale';
import { Levelled, UserLevels } from './user-level';

/** The collection of the transactions. Not under the account: they stay when the account is deleted. */
export const JIGSAW_TRANSACTIONS = 'jigsaw-transactions';
/** The mark of this app on a payment: the Stripe account is shared with Seven Friends, and nothing without the mark is ours. */
export const PAYMENT_APP = 'jigsaw';
/** The product id of the full license: on the payment at Stripe (metadata and description) and on its transactions. */
export const LICENSE_PRODUCT = 'jigsaw-license';

export const TRANSACTION_TYPES = ['payment', 'license'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
/** Only a payment that is started waits (`pending`) or has failed: what counts in the balance is `completed`. */
export type TransactionStatus = 'pending' | 'completed' | 'failed';
/** What Stripe says has happened to a payment. */
export type PaymentEvent = 'paid' | 'failed' | 'refunded';

/** What something costs in one currency: the amount is in the smallest unit (1000 is 10.00). */
export interface Price {
  currency: string;
  amount: number;
}

export interface AccountTransaction {
  /** the payment's is the id of the Stripe PaymentIntent; the others are made from it, so each is there once */
  id: string;
  type: TransactionType;
  /** the account it is of (`jigsaw-users/<id>`) */
  account: string;
  /** the id of the Stripe PaymentIntent the money came by */
  paymentId: string;
  product: string;
  /** with its sign, in the smallest unit */
  amount: number;
  currency: string;
  status: TransactionStatus;
  /** milliseconds since 1970 */
  createdAt: number;
  completedAt?: number;
}

/** What an account has that has paid: kept on the account (`license`), written by the service only. */
export interface License {
  paymentId: string;
  boughtAt: number;
}

/** Where an account stands: `buy` it can buy the license; `licensed` it has it; `unlimited` it needs none (publisher, admin); `login` it needs a login first. */
export type LicenseState = 'buy' | 'licensed' | 'unlimited' | 'login';

/** What the page of the license is told. */
export interface LicenseOffer {
  /** whether it can be paid for now */
  enabled: boolean;
  prices: Price[];
  state: LicenseState;
  boughtAt?: number;
  /** a license that has made its picture of the day public: when it may make the next one (`AccountLimits.publishAgainAt`) */
  publishAgainAt?: number;
}

/** What the page needs to show Stripe's form for one payment. */
export interface LicenseCheckout extends Price {
  clientSecret: string;
  publishableKey: string;
}

export class Prices {
  /** The prices of a setting written as `EUR:1000,NOK:10000`: only currencies the app knows (`CURRENCIES`, all with two decimals) and whole numbers above 0, each currency once. */
  static parse(setting: unknown): Price[] {
    const found: Price[] = [];
    for (const part of typeof setting === 'string' ? setting.split(',') : []) {
      const [code, value] = part.split(':').map((s) => s.trim());
      const currency = code?.toUpperCase();
      const amount = Number(value);
      if ((CURRENCIES as readonly string[]).includes(currency) && Number.isInteger(amount) && amount > 0 && !Prices.in(found, currency)) found.push({ currency, amount });
    }
    return found;
  }

  /** The price in this currency, or nothing. */
  static in(prices: readonly Price[], currency: unknown): Price | undefined {
    return typeof currency === 'string' ? prices.find((p) => p.currency === currency.toUpperCase()) : undefined;
  }

  /** The price that is chosen to begin with: in the currency that is preferred when it has one, else the first. */
  static first(prices: readonly Price[], preferred: string): Price | undefined {
    return Prices.in(prices, preferred) ?? prices[0];
  }
}

export class Licenses {
  /** The license as it is kept on an account; anything else is none. */
  static stored(raw: unknown): License | null {
    const l = raw as Partial<License> | null | undefined;
    return l && typeof l.paymentId === 'string' && l.paymentId && typeof l.boughtAt === 'number' ? { paymentId: l.paymentId, boughtAt: l.boughtAt } : null;
  }

  /** Whether the account has the license now. It counts only while the account needs a login (as a level does): an open one is used by anybody who knows its id. */
  static has(account: (Verifiable & { license?: unknown }) | null | undefined): boolean {
    return AccountLimits.verified(account) && !!Licenses.stored(account?.license);
  }

  static state(account: (Verifiable & Levelled & { license?: unknown }) | null | undefined): LicenseState {
    if (!AccountLimits.verified(account)) return 'login';
    if (Licenses.has(account)) return 'licensed';
    return UserLevels.mayPublish(UserLevels.of(account)) ? 'unlimited' : 'buy';
  }

  /** Why an account that stands like this cannot pay for the license, or ''. */
  static refusal(state: LicenseState): string {
    if (state === 'login') return 'Only an account with a login can buy the license: log on first.';
    if (state === 'licensed') return 'This account has the license already.';
    return state === 'unlimited' ? 'This account has no limits: it needs no license.' : '';
  }

  /** The license the transactions of an account give it: one that was taken and not given back (the first, should there be more). */
  static from(all: readonly AccountTransaction[]): License | null {
    const held = all
      .filter((t) => t.type === 'license' && t.amount < 0 && !all.some((u) => u.id === Transactions.backId(t.id)))
      .sort((a, b) => a.createdAt - b.createdAt)[0];
    return held ? { paymentId: held.paymentId, boughtAt: held.createdAt } : null;
  }
}

export class Transactions {
  /** The transaction of a payment that is started now: it counts when it is completed. */
  static start(paymentId: string, account: string, product: string, price: Price, now: number): AccountTransaction {
    return { id: paymentId, type: 'payment', account, paymentId, product, amount: price.amount, currency: price.currency, status: 'pending', createdAt: now };
  }

  /** The id of the license a payment was spent on. */
  static licenseId(paymentId: string): string {
    return `${paymentId}-license`;
  }

  /** The id of the transaction that takes this one back (a refund). */
  static backId(id: string): string {
    return `${id}-refund`;
  }

  /** The balance of each currency: the sum of the completed transactions. */
  static balance(all: readonly AccountTransaction[]): Record<string, number> {
    const sums: Record<string, number> = {};
    for (const t of all) if (t.status === 'completed') sums[t.currency] = (sums[t.currency] ?? 0) + t.amount;
    return sums;
  }

  /**
   * What is to be written when this happens to a payment, given all the transactions of its account: the new and the changed ones, none when it changes nothing (Stripe repeats what it says,
   * and not always in order: a refund is final).
   *
   * A refund gives back the money, and the license it was spent on. Money that is in and not spent buys the license when the account has none (`mayBuy`: an account that is there); a payment
   * for an account that has it already stays as balance, to be refunded.
   */
  static after(all: readonly AccountTransaction[], paymentId: string, event: PaymentEvent, now: number, mayBuy: boolean): AccountTransaction[] {
    const payment = all.find((t) => t.id === paymentId && t.type === 'payment');
    if (!payment || all.some((t) => t.id === Transactions.backId(paymentId))) return [];
    if (event === 'failed') return payment.status === 'pending' ? [{ ...payment, status: 'failed' }] : [];
    if (event === 'paid' && payment.status === 'completed') return [];
    const written = new Map<string, AccountTransaction>();
    const now_ = () => [...all.filter((t) => !written.has(t.id)), ...written.values()];
    const write = (t: AccountTransaction) => written.set(t.id, t);
    const back = (t: AccountTransaction): AccountTransaction => ({ ...t, id: Transactions.backId(t.id), amount: -t.amount, status: 'completed', createdAt: now, completedAt: now });
    // the money is in (also after a failed try: the person can try another card; and a refund that is told first means it was in)
    if (payment.status !== 'completed') write({ ...payment, status: 'completed', completedAt: now });
    if (event === 'refunded') {
      write(back(payment));
      const spent = all.find((t) => t.id === Transactions.licenseId(paymentId));
      if (spent) write(back(spent));
    }
    if (mayBuy && !Licenses.from(now_())) {
      const unused = now_().find((t) => t.type === 'payment' && t.amount > 0 && t.status === 'completed' && t.product === LICENSE_PRODUCT
        && !now_().some((u) => u.id === Transactions.backId(t.id) || u.id === Transactions.licenseId(t.id)));
      if (unused) write({ ...unused, id: Transactions.licenseId(unused.id), type: 'license', amount: -unused.amount, createdAt: now, completedAt: now });
    }
    return [...written.values()];
  }

  /** A transaction as it comes out of the database: only the known fields; one that lacks what it needs is nothing. */
  static stored(id: string, raw: unknown): AccountTransaction | null {
    const r = raw as Partial<AccountTransaction> | null | undefined;
    const type = TRANSACTION_TYPES.find((t) => t === r?.type);
    const status = (['pending', 'completed', 'failed'] as const).find((s) => s === r?.status);
    if (!r || !type || !status || typeof r.account !== 'string' || typeof r.paymentId !== 'string' || typeof r.product !== 'string' || typeof r.amount !== 'number' || typeof r.currency !== 'string') return null;
    return {
      id, type, account: r.account, paymentId: r.paymentId, product: r.product, amount: r.amount, currency: r.currency, status, createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
      ...(typeof r.completedAt === 'number' ? { completedAt: r.completedAt } : {}),
    };
  }
}

/** What this app writes on a payment at Stripe, and reads back. */
export class Payments {
  /** Never a `uid`: that is how Seven Friends, on the same Stripe account, knows its own. */
  static metadata(payment: { product: string; account: string }): Record<string, string> {
    return { app: PAYMENT_APP, product: payment.product, account: payment.account };
  }

  /** Whether a payment at Stripe is one of this app's. */
  static ours(metadata: Record<string, string> | null | undefined): boolean {
    return metadata?.['app'] === PAYMENT_APP;
  }

  /** Whether what Stripe says was paid is what was recorded: a payment that does not match is not honoured. */
  static matches(recorded: AccountTransaction, paid: { amount: number; currency: string; metadata: Record<string, string> }): boolean {
    return Payments.ours(paid.metadata) && recorded.type === 'payment' && paid.amount === recorded.amount && paid.currency.toUpperCase() === recorded.currency
      && paid.metadata['product'] === recorded.product && paid.metadata['account'] === recorded.account;
  }
}
