# TODO

Things that are decided but not done yet. Each chapter says what is there now and what is left.

## Taking a challenge without an account: what is left

Built and described in `docs/guide/users-and-logon.md`, "Taking a challenge without an account: the steps". What is left (step numbers as there):

- [ ] **C.3** A line on the account page and the sign-in pages when `next` is a challenge: "Log in to take …'s challenge" (texts in every language).
- [ ] **C.4** Keep `next` in the link of the verification email (`registerWithEmail` in `auth.service.ts`).
- [ ] **D** Look again at a person who is logged on and takes a challenge (situation 1A).
- [ ] Look at the new question (`play-have-account`: the three ways and the name form), the sign-in page opened on creating one (`?signup=1`) and the account made from a login in a browser, once browser checks are on again (`scripts/visitor-routes.py`).
- [ ] A login that is only added to an account with a link code makes an extra account first (B.3): decide if the link-code way needs to skip it.

## The question every page asks: the dialogs D1 to D4

Decided 2026-12-02 and described in `docs/guide/users-and-logon.md`, "The question every page asks" (D1 to D4) and "Situation 3":

- [x] Built 2026-12-02: `play-have-account` is a stepped dialog (do you have an account / which account / which to make / your name); the account page of somebody not signed in is only it; the old two-part version and its texts are taken away (English).
- [x] Done 2026-12-02: the dialog texts, `play.account.noGuests`, `jigsawNew.guestOpen` and `help/account.md` are translated into the other eight languages (`npm run check:i18n` passes).
- [ ] Look at it in the browser once (browser checks are paused).
- [ ] Decide: the wording Logon / Log in / Who plays?; the account without a name made late.

## Many pictures: short delays at 20,000

The search reads every jigsaw from up to 128 summary documents, kept by a trigger, and keeps the list 10 seconds (`docs/guide/finding-and-lists.md`, "How the jigsaws are read"). Tried with 2000 fake pictures (`scripts/fake-pictures.mjs`); 20,000 has not been tried, and the function's 256 MB is expected to be too little for it.

- [ ] **Before the summaries are read on the live site:** `node scripts/sync-firestore.mjs --indexes --apply`, deploy, `node scripts/rebuild-summaries.mjs --key <file> --apply`.
- [ ] Never make a person wait for a new read: answer from the list held and read the new one beside it.
- [ ] More memory for the function (`functions/src/index.ts`), and perhaps one instance always running.
- [ ] The database is in the United States (`nam5`) and `jigsawApi` in Europe, so each of its round trips crosses the Atlantic: move the database to the EU (`docs/firestore-eu-migration.md`). Not the API to the US: the pictures are stored in the EU.
- [ ] The home page also reads every played round for the stars (`PlayStore.playedCounts`, kept 30 seconds): the same question for rounds.

## Take a photo (switched off)

Taking a photo to make a picture of is switched off for now: nothing in the app offers it. Choosing a picture file works as before.

- **The switch**: `cameraWay` (`frontend/src/app/core/platform.ts`) returns `null`; its earlier lines are there as comments. The menu entry, the camera button of the picture form and the camera window all ask it.
- **Kept for later**: `PhotoShot`, `app-camera-capture`, the entry `TAKE_PHOTO` of the menu and the texts in the languages.
- **The native apps ask for no camera** (commented out, each with a TODO): `NSCameraUsageDescription` in `Info.plist`, the camera app query in `AndroidManifest.xml`, and the camera in `PermissionRequested` of `MainWindow.xaml.cs`. They reach people with a new build.
- **The help** (`jigsaw-guide.md`) no longer says "or take a photo".

## Future account settings

The settings of how a round looks are not chosen in a round any more: they will be in the account settings (the preferences, `/play/account/preferences`, `frontend/src/play/pages/account-prefs/`), where the person chooses them once, for every round.

What was taken out of the page of a round (a row of three fields):

- **Line**: how thick the line round each piece and round the picture area is (none, hairline 1 px, thin 2, medium 3, thick 5: the file that listed them, `line-level.ts`, is gone and is in the history).
- **Colour**: the colour of that line.
- **Background**: the background colour of the picture area, inside the frame.

What is still in the code, kept on purpose for the account settings (they have no screen now):

- `PuzzelRound` (`app/jigsaw/puzzel/puzzel-round.ts`): the signals `lineWidth`, `lineColor` and `backColor` (the board is drawn with them; they are read from what the round is played with, `detail.settings`, and nothing on the page changes them).
- The texts in the languages: `jigsawPlay.line`, `lineTitle`, `colour`, `colourTitle`, `back`, `backTitle`, and `jigsawLevels.line.*`.
- The model: `lineWidth`, `lineColor` and `backColor` on the jigsaw, and a round's `overrides` of them (`PlayOverrides`, read by `Plays.effective`; nothing writes them).

What was taken out because it had no way in from the screen: the choices `chooseLine`, `chooseLineColor` and `chooseBackColor`, the autosave of a round's choice, `PlaysService.saveSettings`, the route `PATCH /:playId/settings` and `Plays.overridesError` / `Plays.changed` (with the banner and texts `notSaved` and `couldNotSave`). Write them again for the account if a round-level choice is wanted.

To do:

- [ ] Add the three fields to the account settings, with the same texts, kept per account.
- [ ] Decide what an account's choice means for a round that has chosen for itself (the round's own choice, the account's, or the jigsaw's), and write it in `docs/guide/rounds-and-plays.md`.
- [ ] Use the account's choice when a round is drawn (`puzzel-round.ts`), and remove what is left of the round-level choice (`overrides`, `PlayOverrides`, `Plays.effective`) if it is not needed.
- [ ] Remember the choice on the device too (`readPreference`/`writePreference`, rule 12 in `CLAUDE.md`), so it is there before the account is read.

## The central account: mark which apps use it, then delete

Deleting an account here removes everything made in this app, but not the sign-in and `user-account/<uid>`: they are shared by several apps (decided 2026-12-01: not deleted from here for now). The privacy statement (`jigsaw-privacy.md`) says so.

To do:

- [ ] Mark on the central account which apps use it (agree it with Seven Friends; the jigsaw writes only the sign-in fields of `user-account` now).
- [ ] Let a person delete the central account when no other app uses it, and until then decide how a request to delete it is handled by hand.

## Style sheets

The app will get style sheets (a way to choose how it looks: colours, fonts, shapes), set per account (see "Future account settings"). Everything that is a format is already a class or a token in `styles.scss`, so a style sheet only has to set the tokens and the classes; the formats named here are part of it.

What is ready for it:

- **The choices** (`.choice-group`, `.choice-block`, `.choice-count`, the colours `--app-choice-1` … `--app-choice-6`): the row of small buttons of the filter of pictures (what it is, category, language, size, difficulty, motive difficulty, made by) and of the forms (the categories, the motive difficulty, who sees it). Each choice has the next colour of six in its row: a soft tint when it is not chosen, the full colour when it is. One format for every page that has choices.
- **The menu** (`.menu-font` for the app's menu, `.menu-style` for the bars of the admin and of signing in): the text size of what is written in them.
- **The layers** (`--app-z-*`, rule 13), **the sizes of the text** (`--app-fs-*`) and **the colours** (`--app-primary` and the others in `:root`).

To do:

- [ ] Decide what a style sheet is (a name and a set of tokens and class settings, stored per account) and where it is chosen (the account settings).
- [ ] Move the colours and shapes that are still written in `styles.scss` outside `:root` (a few gradients, the shadows, the outlines of the Cheat lines) into tokens, so a style sheet can set them.
- [ ] Give a style sheet a preview in the account settings, and a plain default that is what the app looks like now.
- [ ] Check every page with each style sheet in a light and a dark look (`prefers-color-scheme`).

## The home page: tiles

Built: the home page is a list of **tiles** (`FeedItem`, `PictureItem`, `KeptItem` with `InfoItem`, `OfferItem` and `PackageItem` in `functions/src/models/shared/feed-item.ts`; placed by `HomeFeed`, `FeedEngine`). **Information, offers and packages have their own collections (`jigsaw-info`, `jigsaw-offers`, `jigsaw-packages`), routes and pages** (`/play/mine/info`, `/play/mine/offers`, `/play/mine/packages`: a publisher or an admin adds, changes and deletes their own, an admin any; a search, a status filter, a date it is shown from and a date it expires). **The words are in every language: the author writes the master language and the AI makes the other eight when the tile is saved.** **Every tile is public, private or hidden, and a new one is private to begin with; only public ones are on the home page** (see "Home page: public only" below). **A package has a price or is free and holds ordinary pictures** (the collection `jigsaw`, linked by `packageId`, not in the general list), uploaded many at once on the detail page of the package; its tile shows a random picture of the collection and opens the page of the package (`/play/package/:id`). `GET /jigsaw-feed` reads the collections and gives the active tiles to the app's list.

To do:

- [ ] **Home page: public only** (decided 2026-12-06; built, with tests). What is left of it: (2) `GET /jigsaw-feed` (All packages, My packages) still gives an owner their private package: decide whether All packages is public only too. (3) A filter kept with Private before this (on a device or with the user) is not valid any more and is dropped whole, once. (4) Check in the browser that a private picture is found in My pictures and a played one in My rounds, and that the filter has the row Type (Picture, Ready cut, Package) and no choice of public or private (done 2026-12-06: see "Filter: Type and AI generated" below).
- [ ] **Payment for a package**: a priced package can be bought, but nothing is charged (`paid: false` is kept with the price in `bought-packages`); decide how it is paid and build it.
- [ ] The **picture files** of a package are readable by anybody who has their address (the tile and the package page show them as a preview): the search, opening and playing are kept for those who have the package, the image itself is not. Give them a key, or a smaller preview, if that matters.
- [ ] What happens to a package someone has added when its owner deletes its pictures (taking a package out of one's own pictures again, Leave package, is built).
- [ ] **The details switch on the lists of packages** (Packages and My packages, beside the tile size; `app-tile-details-switch` is on the home page, the page of a package and the page of its pictures, not here yet): the tiles of a package (`FeedTile`) have no levels, so the switch would do nothing. Give them: **none** only the picture (the cover; the title as its tooltip), **details** the title, the price, the number of pictures and the package's words. Hide with the same class (`tile-text`; `play-main[data-tile-details]` in `styles.scss`), keep what information and offer tiles show as it is, and write it in `docs/guide/play-app.md`. Decide what a package with no cover shows at none.
- [ ] A package as a choice in the filter (only the pictures of the chosen packages, `JigsawFilters`; **From my packages**, all the added ones together, is built: the choice of single packages is not), and how many pictures a package shows in the list of packages (`pictureCount`).
- [ ] Say who a tile is for (language, level, signed in or not) and use it in `GET /jigsaw-feed` (the `Viewer`), and a limit on how many offers are shown.
- [ ] Let an author correct a translation by hand in the form (the entry then counts as `by: 'author'` and is not overwritten). **Built for the text of a blog post; not for the words of a tile (title and short text), nor for offers and packages.**
- [ ] Tiles made in the frontend (`source: 'local'`, for example "add your first picture") added to `FeedService.others`.
- [ ] Let a person close an information or an offer (kept on the device, then with the user).
- [ ] `firestore.rules` for the emulator and `npm run sync:firestore` for the live project: the collections `jigsaw-info`, `jigsaw-offers` and `jigsaw-packages` are only read and written by the function (the admin SDK), so no rule is needed unless a client reads them; the picture query by `packageId` is one equality on one field (no composite index). Check before the first deploy.
- [ ] Texts of the pages (`play.feed.*`) are translated by the assistant and not read by native speakers.

## Blog posts: what is left
Built (`docs/guide/blog-posts.md`). Left:
- [ ] **Try on a real phone:** the image button of the editor (a phone offers its camera for it), and a post in more languages than German and English (only those two were looked at in a browser).
- [ ] **Look at the Storage bucket itself** (`jigsaw/posts/<post>/<image>/picture` and `thumb`): placement was confirmed through the API only.
- [ ] A mark on the list of blog posts that says which have a text, and a plain information turned into a blog post by editing (it still shows its old short text until it is saved with a text).
- [ ] The icon is only on the tile; decide if the page of the post (and a social preview link, `/s/post/<id>`) should show it. Comments, likes and a cap on the number of posts per account were left out on purpose.
- [ ] The texts of the editor and the help are translated by the assistant and not read by native speakers (`play.post.*`, `help/mine/info*.md`, `help/post.md`).
- [ ] The privacy statement says offers and blog posts are kept; if images of a post (kept in Google Storage, read by anybody with the address) need a sentence of their own, add it in every language with its date.

## Limits for an account that is not verified

Built (the rule is the table "What needs a verified login", L1 to L10, in `docs/guide/users-and-logon.md`). What is left:

- [x] Done 2026-12-20: the texts changed on this day (Add a password in place of lock, My page, the package tabs and button, the first screen of the dialogs, the new notes and buttons) are translated into the other 12 languages. Not read by native speakers.
- [ ] **The limits are a brake, not a lock**: anybody can make a new account (`POST /jigsaw-users`) and, for one with no verified login, act as it by its id.
- [ ] A jigsaw can be given to another account (`ownerUid`) by whoever may write it, also a new one: it then counts against that account's limit, not the maker's.

## Levels (user, publisher, admin)

Built: the level on the account, who may make a jigsaw public, what an admin may do with jigsaws and rounds, the admin page `/jigsaw` and `PUT /jigsaw-levels/:id` (see `docs/guide/users-and-logon.md`).

To do:

- [ ] While there is no admin, any account that exists can make itself (or another account that has a verified login) the first admin: decide if that is safe enough, or if the first admin should be started another way (a one-time key, or an environment setting).
- [ ] Say in the guide (`jigsaw-guide.md`, every language) what a publisher and an admin may do.
- [ ] Restrict the AI use route (`/jigsaw-users/:id/token-usage`) to the account itself and to admins: only the page (`/jigsaw/ai-use`) is kept from others now.
- [ ] **A second mark for an admin, on the user (the login) itself** (decided: later, not now; decided where: a field owned by the jigsaw in `user-account/<uid>`, e.g. `jigsawAdmin: true`; Seven Friends' own fields are not used and not changed). An admin is then on two places: the **account** (the level here, set on the admin page `/jigsaw`) and the **user itself** (the login's record), and a login is an admin only when **both** say so; one without the other is refused (never let through). **The mark on the user is added by hand, directly in the document, for now** (Seven Friends has no user admin page yet; when it gets one, that page sets it). So the jigsaw only **reads** it and never writes it. Design notes, so it is not worked out twice:
  - `isAdminLogin` (`functions/src/logons/gate.ts`) keeps asking the database fresh at every call (never kept, see `users-and-logon.md`, "Why it cannot leak"): it asks `linkedTo(uid)` for a real admin account, **and** reads `user-account/<uid>`; the mark counts only when it is exactly `true`, and a login with no document, or a database that cannot answer, is refused (503 for the latter). The mark is read only when the first answer is yes.
  - A small read-only store of its own (`AdminMarks.has(uid)`), injected like the other stores so tests give memory. Nothing is written to `user-account` for this, so the rule in `CLAUDE.md` (the jigsaw writes only the sign-in fields of `user-account`) stays as it is, and there is nothing to keep in sync when a level or a login changes.
  - **The first admin changes**: while no admin exists any account may make itself one (`GET /jigsaw-levels/open`), but with the mark required that is not enough: the level is given on the page, and the mark is added by hand, so the open rule and the page text "There is no admin yet" must say so (or the open rule is dropped); until the mark is there the login is refused.
  - Tests (`user-levels.test.ts` and the real Firestore in `test-emulator/`): level without mark is refused; mark without level is refused; both is accepted; a mark that is not exactly `true` (`"true"`, `1`) is refused; a login with no `user-account` document is refused and none is made; a mark taken away by hand is refused at the next call (nothing is kept).


## Scores

Playing a round will later give a **score**. Now a round has only the pieces matched and, for a timed jigsaw, the time played (`play.ts`: `Plays`, `PlaySpec`). What is left: decide how a score is worked out (the number of pieces, the snap level, the time), keep it with the round, and show it in the lists of rounds. The help says "Scores will come later" in the section about playing (`frontend/public/i18n/<language>/jigsaw-guide.md`): change it when scores are built.

## Challenges

Only the way in is there: every round of one's own that is shown has **Challenge** (`app-challenge-button`), which shares a preview link (`/s/<jigsaw id>/challenge/<play id>`) leading to `/play/challenge/<jigsaw id>/<play id>`, a page with the picture, who challenges, their result and Take the challenge (a round with the exact cut of theirs). To do: plan what a challenge is (a friend plays the same jigsaw, timed; see "Not done yet: invites" in `docs/guide/rounds-and-plays.md`, which says to read first how Seven Friends does its invites), and build the comparing of the two results (then change its help, `help/challenge.md`).

**Challenge documents** (built 2026-12-06, `docs/guide/rounds-and-plays.md`, "Challenge documents"): every challenge id has a document under the account that made it, `jigsaw-users/<account>/challenges/<id>`, made the first time a challenge is accepted; a challenge is always rounds with the same cut and difficulty; the lists read the documents, which are worked out again from the rounds when one is finished, deleted or made private or public. What is left:

- [ ] **Deploy and run `scripts/backfill-challenges.mjs` against production** (order: `node scripts/sync-firestore.mjs --indexes --apply` for the field override of `challenges.listedAt`, deploy `functions:jigsaw`, the script as a dry run and shown, then `--apply` when asked). Until it has run the Challenges tabs are short of the challenges made before. It also gives each challenge its public or private mode and gives its rounds the same, so a round can become public by it: read the dry run first; the script must run after the deploy (the old function drops `challengeOwner` when it saves a round).
- [ ] **A picture that changes who sees it** (public to private or back) does not work its challenges out again by itself: they are worked out at the next change of one of their rounds (the public list checks the picture every time it is read, so nothing private is shown). Work them out when the visibility is saved if it is wanted.
- [ ] **Old automatic challenges** (rounds of one picture with the same size and difficulty and no `challengeId`) are gone from the Challenges tabs on purpose: they have no account that made them.

## Rounds: two scopes

Built 2026-12-06 (`docs/guide/rounds-and-plays.md`, "Two lists of rounds"): the Rounds page and My rounds are one component, `play-rounds`, with a scope (`public` or `mine`) on one reader (`GET /jigsaw-rounds?scope=`, `GET /jigsaw-challenges?scope=`); challenges are read from their documents (`jigsaw-users/<account>/challenges/<id>`). What is left:

- [ ] **The challenge page of a friend's private round** (`/play/challenge/:jigsawId/:playId`) shows its whole circle to whoever holds the id: check the wording of its help (`help/challenge.md`) says private rounds in the challenge are shown to those who have its link.
- [ ] **Tips** of the two pages (`tips.ts`): the Rounds page and My rounds have the same tabs now; check the tours say so.

## Filter: Type and AI generated

Built 2026-12-06 (`docs/guide/finding-and-lists.md`, `ai-classification.md`): the filter has the row What it is (Picture, Ready cut, Package; `kinds`) in place of the choice of public or package, and AI generated is a category like the others (`ai`, second after Recommended, one of the three; the AI classification never sets it). What is left:

- [ ] **The notice at the foot of the home page** (`play.originalNotice`) still only says an AI-made picture is allowed "when clearly stated"; the terms of use now say how (the category AI generated, section 3 and section 5, every language, 6 December 2026). Decide whether the short notice should say it too.
- [ ] **Many pictures at once** (`app-jigsaw-batch`) has no choice of categories for the pictures it uploads (the AI sets them), so a publisher cannot mark a whole upload AI generated: add it (one mark for the upload, set by the person) if wanted.
- [ ] **No way to hide AI generated pictures**: categories mean "any of these", so ticking AI generated shows them, and there is no "not". Add an exclusion (for example a preference "Show AI generated pictures") if people ask.
- [ ] **A picture with three topics cannot also be marked**: the mark is one of the three categories. Raise the limit for this mark only if it is a problem.

## Translate the texts of the new app (`play`)

Done: `play.json` is made in all nine languages (en, nb, sv, da, fi, de, fr, es, nl; the words are the same as in the older scopes: round, account, sign-in, locked), `npm run check:i18n` says "Translations are in order.", and the dev build is no longer forced to English (`forcedLanguage()` is gone). The translations of the new app were written by the assistant and have not been read by native speakers.

To do:

- [ ] Let native speakers read the eight new `play.json` files (and `jigsawPage.startTitle`, which was changed in all languages).
- [ ] The titles of the pages (the browser tab: `title:` of the routes in `play.routes.ts`) are English; give the app a title strategy that translates them (`titles.*` keys are already left out of `check:i18n`).
- [ ] The texts of the tiles of the home page come from the backend and are English (`TODO.md`, "The home page: tiles").
