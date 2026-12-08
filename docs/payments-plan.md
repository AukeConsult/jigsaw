# Plan: the full license

**Step 1 (paying) and step 2 (what the license gives) are built: how they work is in `docs/guide/payments.md`.** What is under Later is not. There are **no donations** here.

## Left to do before it is sold

- Try a real payment with Stripe's test keys, also a bank's approval step, in a browser and in the Android and Windows apps.
- Look at the pages of the license and of the limits in a browser.
- Then set `PAYMENT=on`.

## Later: news and offers for accounts with a license

Not part of the steps above. The license on the account (`license`) is what says who gets them.

- The app already has **information** and **offer** tiles on the home page (`jigsaw-info`, `jigsaw-offers`). Proposed: use them, with a choice on a tile of who it is for (everybody, or accounts with a license), checked by the service (`GET /jigsaw-feed`, the `Viewer`). `TODO.md`, "The home page: tiles", already has "say who a tile is for".
- If they are also to be sent outside the app (email), that is a thing of its own: the person has to say yes to it and be able to stop it, and the privacy statement changes.

## Later: paying for a package

What is there now: a package has a price and a currency; **Buy** writes `bought-packages` with `paid: false` and gives the pictures.

- `functions/src/payments/purchases.ts`, product id `jigsaw-package`; **the price is read from the package, never from the page**.
- `jigsaw-bought.ts` and `bought.service.ts` move into the payments folders. A priced package can then not be added with `PUT` (402); only the webhook writes it, with `paid: true`.
- To settle then: the terms promise money back when a bought package or a picture in it is removed; paying the publishers (Stripe Connect); **Leave package** after paying; the `paid: false` records from before.

## To settle

| question | proposed |
|---|---|
| is VAT inside the price? | yes; check with the accountant |

Also:

- **Consumer rules**: the terms must say what the right to cancel is for a license that is used at once.
- **Home page**: nothing looks at a license holder's picture before it is there. An admin can hide or delete it afterwards.
- **App stores**: Apple and Google Play have their own rules for buying digital things. The iPhone app has no Buy; look at the others before they go in a store.
- **Wording**: the license page and the terms say one picture "a day"; the help of the license says that it is 24 hours.
