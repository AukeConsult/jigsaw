# Paying (the full license)

Part of the project guide. Read this before changing anything that has to do with money. What is decided but not built is in `docs/payments-plan.md`.

## Where it is

**Everything that has to do with money is in one folder on each side** (said by the user: keep it so):

| what | where |
|---|---|
| the API: routes, the webhook, Stripe, the store, the settings | `functions/src/payments/` |
| the pages: the license page, the card on the account page, Stripe's form, the service, the price text | `frontend/src/app/payments/` |
| the rules, shared by both | `functions/src/models/shared/payment.ts` |
| the words | `public/i18n/<language>/payments.json`, `help/license.md` |
| tests | `functions/test/payments.test.ts`, `functions/test-emulator/payments.emulator.test.ts` |

The rest of the app only plugs it in: `createJigsawApp` mounts `createPayments(...)`, `/play/license` loads the page, and the account page frames `app-license-card`. Stripe.js is loaded only when a payment is started.

## What is paid for

The **full license** of an account: paid once, product id `jigsaw-license`. It gives two things (below, "What the license gives").

- It is on the account (`jigsaw-users/<id>.license`: `{paymentId, boughtAt}`), written by the service only, and told to nobody else (`JigsawUsers.publicOf`, `ownerView`).
- It counts only while the account needs a login (`Licenses.has`).
- Where an account stands (`LicenseState`): `buy`, `licensed`, `unlimited` (publisher, admin: no need), `login` (no account, or an open one).
- It is not a level.

## What the license gives

| | without | with the license |
|---|---|---|
| pictures that are not public (private and hidden together) | 20 (`PRIVATE_PICTURES_MAX`; an account with no login: 5 uploaded) | 250 (`LICENSE_PRIVATE_PICTURES`) |
| making a picture public (it is then on the home page) | publishers and admins only | one a day |

- The rules are `AccountLimits` (`privateMax`, `privateError`, `publishAgainAt`); the API applies them (`app.ts`: `pictureLimit`, `publishRefusal`).
- **A day is 24 hours from the last one** (decided 2026-12-07, not a calendar day), kept on the account (`publishedAt`, never told to anybody; the page is told only when the next one is, `LicenseOffer.publishAgainAt`). Hiding or deleting the picture gives no new turn.
- One exception to that: a new picture that is taken away before its file was ever stored (the page does so when the upload fails) gives the turn back.
- Making public counts by every way: a new picture, a save, a change of who sees it. Saving one that is public already does not.
- The turn is taken before the save, as one step (`UserStore.setPublishedAt`), and given back when the save is refused or fails.
- **A license gives no packages**: it makes no picture of a package public.
- Refunded: the license goes. The pictures stay as they are; only new ones are stopped.
- Nothing looks at a license holder's picture before it is on the home page; an admin can hide or delete it.
- **The pages**: the choice of who sees a picture offers View public while the turn is free (also the row in My pictures, not the change of many at once), and says from when the next one is; **where a limit stops somebody there is a way to the license** (`app-license-hint`: under that choice, and when the private pictures are full), only while it can be bought (`mayOffer`). The pages read the license with `AccountLicense`.

## Money is transactions

The collection `jigsaw-transactions`: **a `payment` is a plus, a `license` is a minus, and the balance of an account is the sum of its completed transactions.**

| what happens | what is written | balance |
|---|---|---|
| a payment is started | `payment` +10000, `pending` (its id is the PaymentIntent's) | counts nothing |
| it is paid | that one `completed`, and `license` −10000 (`<id>-license`) | 0 |
| it is refunded in full | `payment` −10000 (`<id>-refund`) and `license` +10000 (`<id>-license-refund`) | 0, no license |

- **Nothing is ever taken out or turned round**: a refund adds the opposite entries.
- A second payment for the same account stays as a positive balance. If the first is then refunded, the license moves to the other payment.
- A part refund changes nothing.
- They are not under the account, so they **stay when the account is deleted** (bookkeeping).
- The balance and the license are written on the account in the same Firestore transaction as the entries (`store.ts`, `apply`). The rules are `Transactions.after` and `Licenses.from`.

## The way a payment goes

1. `GET /jigsaw/api/payments/license`: the prices and where the account stands (`LicenseOffer`).
2. `POST /jigsaw/api/payments/license/intent {currency}`: **the amount is the price, never what the page says.** The PaymentIntent is made and written as `pending`.
3. The page shows Stripe's Payment Element (`app-stripe-element`).
4. **Only Stripe says it is paid**: the webhook, or the service asking Stripe about a pending payment (the last 24 hours) when the license is looked at.
5. The page asks until the account has the license.

While a payment is under way the app is not loaded again by a new version (`AppUpdate.hold`).

## One Stripe account, two apps

The Stripe account is Seven Friends' too, and Stripe sends every webhook address all events of the kinds it chose. So **ours acts only on its own**:

1. its own address and signing secret (a call that is not signed for it: 400);
2. the mark `metadata.app: "jigsaw"` (anything else is answered 200 and nothing is done);
3. a record of ours, with the same amount and currency.

**Never put `uid` in the metadata of a payment**: that is how Seven Friends knows its own.

The webhook is `POST /jigsaw/api/payments/webhook`, **before the JSON parser** and not behind the gate. Stripe signs the raw JSON: a deployed function has parsed the body already and keeps the bytes in `rawBody` (as Seven Friends does); a plain Express gets them by `express.raw`. It works also while paying is switched off.

## Settings and keys

In the top-level `/.env` (template: `.env.example`), copied by `npm run sync:env`:

| name | what |
|---|---|
| `PAYMENT` | `on` or `off` (default) |
| `LICENSE_PRICES` | `EUR:1000,NOK:10000` (smallest unit). A currency is offered when it has a price |
| `STRIPE_PUBLISHABLE_KEY` | `pk_...` |
| `STRIPE_SECRET_KEY` | `sk_...`; deployed: the secret `JIGSAW_STRIPE_SECRET_KEY` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` of **our** address; deployed: `JIGSAW_STRIPE_WEBHOOK_SECRET` |

A price can be in any currency the app knows (`CURRENCIES`, all with two decimals; one without, such as JPY, needs code). The page starts on the currency of the account's country, and nothing is converted.

`deploy-secrets.mjs` puts the keys in the secrets (and stops when `PAYMENT=on` and one is missing; a secret with no key yet holds `not-set`).

**While `PAYMENT` is off the help says the full license is coming soon** (written text, it does not follow the setting): in every language, `help/license.md`, the sentence about the license in `jigsaw-guide.md` and in `help/mine/pictures.md`. Take it away when paying is switched on.

**In Stripe, by hand:** a webhook address `https://karins-jigsaw.web.app/jigsaw/api/payments/webhook` for `payment_intent.succeeded`, `payment_intent.payment_failed` and `charge.refunded`.

**On this computer**, with test keys and `npm run dev`:

```
stripe listen --events "payment_intent.succeeded,payment_intent.payment_failed,charge.refunded" --forward-to http://localhost:5011/demo-canvas/europe-west1/jigsawApi/jigsaw/api/payments/webhook
```

## The iPhone app

No Buy there (`mayBuyHere`): Apple does not let an app sell what is used in it with another payment.
