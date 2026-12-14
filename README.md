# Karin's jigsaw

<p align="center">
  <img src="frontend/public/logo.svg" alt="Karin's jigsaw" width="120">
</p>

**Make a jigsaw puzzle from any picture and put it together on the screen, alone or with others.**

Pick a picture, choose how many pieces and how hard it should be, and play. Everything saves by itself, so you can pick up a game where you left it, and you can challenge friends to put the same cut together faster than you did.

**Try it:** <https://karins-jigsaw.web.app/>

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-blue)](LICENSE)
![Angular 20](https://img.shields.io/badge/Angular-20-dd0031)
![Node 22](https://img.shields.io/badge/Node-22-339933)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)

## The source is open to read and learn from

This repository is **source-available, free to study**. You may read it, run it, learn from it, change it for yourself and use it for any **noncommercial** purpose (hobby, research, teaching, study, charity). Using it to run a business or to sell something needs a separate agreement with Blueboot R&D AS. The exact terms are in [LICENSE](LICENSE); a short version is [below](#license).

The name and logo are a trademark and are not part of the license: see [Trademarks](#trademarks-and-brand).

## What it does

**Play**

- **Any picture becomes a jigsaw.** Upload a picture file, crop and turn it, choose the number of pieces and the difficulty. Five tab shapes: classic, round, pointed, square, wave.
- **A picture or a ready cut.** A picture is cut fresh for each game (the player chooses pieces, difficulty and shape); a ready jigsaw has one fixed cut.
- **Real puzzle play.** Pieces click together and into place, stick in groups, and none is ever lost off the board. A store of waiting pieces, a picture to look at, edge pieces only, tables, effects and sounds to choose from, full screen.
- **Challenges.** A game can be timed. Send a challenge for a timed game and a friend plays the exact same cut; the finished public games are ranked by time.
- **Short tips on every page**, until you tick them off.

**Find and share**

- **Front page, Public or Private** (and Hidden). Others can find and play a public picture; the editors choose what is on the front page.
- **A page for each account** (`/play/<alias>`) with its pictures, packages and games, and **Follow** to get an account or a picture on your own home page.
- **Packages** of pictures, made by publishers.
- **Blog posts and offers** between the pictures on the home page, written by admins.
- **AI helps, never decides alone.** The service suggests categories and a name for a new picture, and translates names, descriptions and posts. All AI is done on the server; no key ever reaches a client.

**For everybody**

- **13 languages** for the app and the user guide: English, Norwegian, Swedish, Danish, Finnish, German, French, Spanish, Italian, Dutch, Polish, Portuguese and Japanese.
- **Everywhere.** The web app, plus Android, iPhone/iPad and Windows apps that wrap the live site.
- **Accounts that stay out of the way.** You can play without giving a name; a guest account is just a name; a login with email or Google (Firebase) verifies an account and lifts the guest limits.
- **A full license for an account** (room for more pictures that are not on the front page), paid through Stripe, is coming soon. It is something else than the [license of the source code](#license).

> **Karin's jigsaw is not a safe for pictures.** "Private" and "hidden" decide who finds a picture in the lists and who may change it. They do not lock it: anybody who has a direct link to a picture or a game can see it, and the file of a private picture is read by its address like any other. Do not upload anything you would not want others to see. The terms, the privacy statement and the guide say the same.

## How it is built

| Part | Folder | Technology |
|---|---|---|
| Web app | [`frontend/`](frontend) | Angular 20 (standalone components, signals), Bootstrap 5 + SCSS, Transloco for texts |
| Backend | [`functions/`](functions) | Node 22, TypeScript, Express, as one Firebase Cloud Function (`jigsawApi`, served at `/jigsaw/api`) |
| The model | [`functions/src/models/shared/`](functions/src/models/shared) | Plain TypeScript classes shared by the app and the service: the cut, the pieces, the rules of a game. Copied into the frontend by `scripts/sync-models.mjs` |
| Data | | Firestore and Cloud Storage (Firebase project `sevenfriends`, collections and paths of its own) |
| Native apps | [`client-wrappers/`](client-wrappers/README.md) | Capacitor (Android, iOS) and .NET WPF + WebView2 (Windows), app id `io.karinsjigsaw.app` |
| AI | [`functions/src/common/openai-chat.ts`](functions/src/common/openai-chat.ts) | OpenAI, from the service only |
| Payments | [`functions/src/payments/`](functions/src/payments), [`frontend/src/app/payments/`](frontend/src/app/payments) | Stripe: the form in the app, the webhook in the service |
| Tests | [`functions/test/`](functions/test) | Vitest on the model classes and the routes, plus a Firestore emulator suite |

The ideas the code is built on: classes work on their own object, model objects never change (a move gives a new object), components are thin, one validation is used by the forms, the page and the API alike, and positions are stored in pixels and drawn at a scale. They are written out in [CLAUDE.md](CLAUDE.md).

## Run it yourself

You need Node 22, Java (for the Firebase emulators) and the [Firebase CLI](https://firebase.google.com/docs/cli).

```
npm run install:all       # frontend and functions dependencies
npm run dev               # everything: functions watch + emulators + frontend (Ctrl+C stops all)
npm run dev:emulators     # backend alone: Auth, Functions, Firestore, Storage
npm run dev:frontend      # the app alone, http://localhost:4210
npm test                  # backend tests (Vitest)
npm run test:emulator     # the real stores against a Firestore emulator
npm run check:i18n        # every language is complete
npm run build             # builds both
```

The app runs against local emulators (ports are offset so it can run next to Seven Friends). The AI features and payments need your own OpenAI and Stripe (test) keys in `/.env` (copy `.env.example`, then `npm run sync:env`). **Do not deploy** from a clone: the Firebase project is shared with Seven Friends and only the maintainers deploy.

With the app running, `python scripts/self-play.py` (Python with Playwright) opens a browser that plays a game by itself from start to solved, which is a quick way to see the board work.

## Documentation

Start at [docs/guide](docs/guide/README.md). In the code and these guides a game is called a *round*.

| Read | What is in it |
|---|---|
| [The user guide](frontend/public/i18n/en/jigsaw-guide.md) | How to use the app (one file per language in `frontend/public/i18n/<language>/`) |
| [The app, page by page](docs/guide/play-app.md) | The home page, the menus and every page |
| [The rules of a round](docs/guide/rules-of-a-round.md) | The board, the pieces and the page round them, on one page |
| [Board layout](docs/guide/board-layout.md) · [Pieces and play](docs/guide/pieces-and-play.md) | How the board and the pieces work |
| [Rounds and challenges](docs/guide/rounds-and-plays.md) | Games, the clock, challenges and who sees them |
| [The model](docs/guide/model.md) · [API and code](docs/guide/api-and-code.md) | Classes, stored fields, the API and the code layout |
| [Jigsaws and sharing](docs/guide/jigsaws-and-sharing.md) | Who sees a picture, and why this is not a safe |
| [Finding and lists](docs/guide/finding-and-lists.md) | Search, filters, favorites and following |
| [Users and logon](docs/guide/users-and-logon.md) | Accounts, levels and signing in with Firebase |
| [Blog posts](docs/guide/blog-posts.md) | Writing, translating and showing them |
| [Payments](docs/guide/payments.md) | The full license and how money is kept |
| [AI classification](docs/guide/ai-classification.md) | What the AI does, and what it costs |
| [Files and storage](docs/guide/files-and-storage.md) | Where jigsaws, pieces and pictures are kept |
| [Privacy statement](docs/privacy-statement.md) | What is kept, who sees it and for how long |
| [Native apps](client-wrappers/README.md) | Android, iPhone and Windows wrappers |
| [TODO](TODO.md) | What is decided but not built yet |

## Built with, and thanks to

Karin's jigsaw stands on the work of others. Each keeps its own license, and none of them are relicensed by this project.

- [Angular](https://angular.dev) (MIT), [RxJS](https://rxjs.dev) (Apache-2.0)
- [Bootstrap](https://getbootstrap.com) and [Bootstrap Icons](https://icons.getbootstrap.com) (MIT)
- [Transloco](https://jsverse.gitbook.io/transloco) (MIT)
- [Firebase](https://firebase.google.com): Hosting, Cloud Functions, Firestore, Storage and Authentication (client SDKs Apache-2.0; the services are Google's and have their own terms)
- [Express](https://expressjs.com) (MIT), [cors](https://github.com/expressjs/cors) (MIT), [sharp](https://sharp.pixelplumbing.com) (Apache-2.0)
- [Stripe](https://stripe.com) libraries for payments (MIT; the service is under Stripe's terms)
- [Capacitor](https://capacitorjs.com) (MIT) and [Capacitor Firebase Authentication](https://github.com/capawesome-team/capacitor-firebase) (Apache-2.0) for the Android and iPhone apps; [.NET](https://dotnet.microsoft.com) and [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) for Windows
- [OpenAI](https://openai.com) for classification and translation (a service, under OpenAI's terms)
- [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev) for tests and the self-playing script (MIT / Apache-2.0)
- [TypeScript](https://www.typescriptlang.org) (Apache-2.0)

The full list of packages and their versions is in `frontend/package.json`, `functions/package.json` and the lock files.

## License

The code is licensed under the **[PolyForm Noncommercial License 1.0.0](LICENSE)** (<https://polyformproject.org/licenses/noncommercial/1.0.0>).

In short:

- You **may** read, run, study, change and share the code for any noncommercial purpose, including personal use, hobby projects, research, education and use by charities and public institutions. Keep the copyright notice and a copy of the license with anything you share.
- You **may not** use it commercially: no selling it, no running it as a paid or ad-funded service, no using it inside a commercial product, without a separate license.
- For a commercial license, ask Blueboot R&D AS.

This summary is not the license: if they differ, the text in [LICENSE](LICENSE) is what counts. Versions published before this license was adopted were released under the GNU General Public License v3.0 and stay available under it for those who received them.

Pictures uploaded by users belong to their owners and are not covered by this license.

## Trademarks and brand

**Karin's jigsaw** (written `KarinsJigsaw` or `karins-jigsaw` in identifiers and addresses), the logo and the brand of the app are trademarks of **Blueboot R&D AS**. The names Seven Friends, Seven Buddies, Seven Work and Seven Family, sevenfriends.io and their logos are trademarks of Blueboot R&D AS too.

The license above covers the code only. It gives no right to the names, logos or brand. In particular, if you make your own version or run your own copy:

- call it something else and use another logo and app id;
- do not suggest that it is made, approved or supported by Blueboot R&D AS or Karin's jigsaw;
- honest references are fine, such as "based on the source code of Karin's jigsaw" or "a fork of Karin's jigsaw".

Questions about the brand or a commercial license go to the contact below.

## Contact

Blueboot R&D AS, org. no. NO 929 934 512 MVA, Drammen, Norway. <https://blueboot.ai> · <https://sevenfriends.io>

Copyright © 2025–2026 Blueboot R&D AS. All rights reserved except as granted in [LICENSE](LICENSE).
