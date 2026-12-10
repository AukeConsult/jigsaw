# Plan: info posts (a blog in the feed)

Status: **all 7 steps are built (step 7 on 2026-12-10): the rules are in `docs/guide/blog-posts.md` and this file only keeps the history; delete it when you have read it** (R1 to R11 below) (written 2026-12-10, see "Built so far"). Not part of the guide in `docs/guide/` until it is built; then its rules move into `play-app.md` and the other guides, and this file goes away.

## Built so far: step 1 (2026-12-10)
Model and storage of the body. Nothing a person sees has changed: no page, no menu and no tile looks or acts differently, and an information with no body goes through none of the new code (tested: the store of the bodies is never asked).
- **Model:** `post-body.ts` (`PostBody`, `PostBodies`: the limit `POST_BODY_MAX` of 20,000 characters, `error`, `read`, `pick`, `outOfDate`, `references`, `hashOf`) and `fingerprint.ts` (the FNV hash that `FeedTexts.hashOf` used, now shared; the hash it gives is the same, tested against the old loop). `FeedItemData.hasBody` marks a tile as a post: only an information can have it, only the service sets it (what an author sends in `hasBody` is ignored), and `FeedItems.publicOf` sends it so a tile can know. One new reason, `postBodyLong`, in every language.
- **Storage:** `jigsaw-info/<tile id>/bodies/<language>` (`functions/src/jigsaw/post-bodies.ts`, `PostBodyStore`; Admin SDK only, so no rules or index are needed). Deleting a tile, or the account that owns it, deletes its bodies.
- **Routes (publisher or admin, as the tile's):** `POST` and `PUT /jigsaw-info` take the text as `markdown`. A text sets the master body and marks the tile; an empty text takes every body away; **no `markdown` at all leaves the body as it is**, so a form that does not know the body cannot lose it. The bodies of the other languages are kept. `GET /jigsaw-info/:id/body` gives the editor every body of the tile (who may change the tile). Readers are sent no body yet: the page that reads it is step 5.
- **Not done yet:** translation of the body (step 2), the images (3), the renderer (4), the reader page and the press on a tile (5, `InfoItem.action()` is unchanged), the editor (6), the docs of the guide (7). The old form of information sends no `markdown`, so editing an information there does not touch a body.
- Tests: `post-body.test.ts` (the model and that old tiles are unchanged) and `feed-post.test.ts` (who may do what, the routes, and an information that is not a post).

## Requirements added while trying step 6 (2026-12-10)
These came from the user while the editor was tried in the browser. They **change what the plan said** (the short text, "an information that is no post"), so they are requirements of the system like the rest of this document.
- **R1. The tile shows the post's text from the top; there is no short text.** The separate short text (the ingress) is taken away from the form of an information. A tile shows the text of the post from its first words, as much as the tile has room for, and ends with a **"… Read more"** that leads to the page of the post (the whole tile is pressed, as before). The tile's words are made by the service from the beginning of the text (`PostBodies.ingressOf`: plain words, without the marks of Markdown, a link as its words, no images or cards, a first heading that is the title left out) when the post is saved, and translated with the title as before, so the tile reads in the reader's language. An information is therefore a post: it has a title and a text, and a new one cannot be saved without one. An information made before (only a short text, no post text) shows its short text in the text field when it is changed, and is a post when it is saved.
- **R2. A Markdown editor for the text.** Besides Write and Preview the text field has a bar of marks: bold, italic, heading, list, numbered list, quote, code, and a link and image (the existing Insert link and image parts). A mark works on what is chosen in the text (or on the line the cursor is on), and the same press takes it away. The rules are on the model (`PostBodies.wrapped`, `prefixed`) and are tested.
- **R3. Preview in a language, after the post is saved.** The Preview can be shown in any language of the post (the main language shows the text as it is written now; another shows the text that is kept for that language, from the translation), so the author sees what a reader in that language will see. Not offered before the post is saved (there is nothing translated yet).
- **R5. It is called a "blog post" wherever a person reads it, not "information"** (the menu entry, the titles of the list and of the form, the help pages, the messages and the guide, in every language). The code keeps its names (`info`, `jigsaw-info`, `/play/mine/info`); only the words change. The English words are *Blog posts* (the list, the menu) and *Blog post* (one).
- **R6. A pure view page for the reader.** The page of a post (`/play/post/:id`) shows what a reader is to read and nothing else: the title, who published it, and the text with its images, links and picture cards. What only its owner or an admin needs (the Edit button, the banners for a post that is private, not yet published or expired) is shown to them alone.
- **R7. A white frame behind the text, on both the view page and the edit page** (the reading pages of the app lie on white with a frame: the text of the post on the view page, and the form with its text, preview and images on the edit page).
- **R8. A photo can be added and is put into the text at once.** An image or a photo is sent with a press in the bar of the editor (a file, and **Take a photo**, which opens the camera of a phone or tablet), or **pasted or dropped into the text**; it is stored under the post and its mark is put into the text where the cursor is, in one step. It needs a saved post (the image belongs to it); before that the buttons say so.
- **R9. The images are stored in Google Storage and read through the API, as the pictures of the jigsaws are.** An image is written to the bucket by the service (`jigsaw/posts/<post>/<image>/picture`, with a small copy beside it) with the same code as the jigsaw pictures (`storageImageStore`, `storageThumbStore`) and is read only through the proxy route of the API (`GET /jigsaw-feed/:id/images/:image`, and `…/thumb`), which streams it with its type and a day's caching. A browser never reads the bucket, and no file of a post is anywhere else (not in the database, not in the page). Deleting a post takes its images away.
- **R4. (found in the browser) An image of a post is read by its address,** as the pictures are, whatever the time or who sees the post; an `<img>` carries no account, so the editor could not show the images of a post that was not published (step 3 had let only the owner and an admin read them). Who sees the post stays the page's rule.
- **R10. The images show their id and a preview of 128 × 128 pixels** in the list of the images of a post (the id is what `image:<id>` in the text names; a press on the picture opens it full size; a picture that cannot be read says so).
- **R11. A post can have an icon picture, shown on its tile.** One of the post's own images is chosen as the icon (a star button on its card in the list of images, saved with the post; a press again takes it away). The tile shows it as a small square beside the title in place of the round info mark, read through the API as its small copy; a tile whose icon cannot be read falls back to the mark. The icon is `FeedItemData.icon` (an image id, only an information; sent to readers by `publicOf`). The service refuses an icon that is not an image of the post (`No such image.`), a save that sends none leaves it, an empty one takes it away, **the image of the icon is never pruned as unused**, and deleting that image takes the icon away. Not shown on the page of the post (the reader page is the title and the text only).

## Built so far: step 6 (2026-12-10)
The editor: a post is written in the existing form of an information (`play-feed-form`, at `/play/mine/info/new` and `/play/mine/info/:id`, publisher or admin only as before). Nothing else about the form changed; **an information that is no post is sent and saved exactly as before** (the form sends `markdown` only when there is a text, or there was one to take away).
- **Text:** `play-post-text` (`play/components/post-text/`): the Markdown text in the language the author writes in (the form's master language), with **Write / Preview** (the preview is drawn as the page of the post draws it: both use `postContext`, `app/jigsaw/post-markdown.ts`), a counter against `POST_BODY_MAX`, a **bar of marks** (R2) and **Preview in a language** after the post is saved (R3). There is no short text: the tile's words come from the start of the text (R1, `FeedItems.edited`).
- **Links:** the author pastes the address of a picture, a package or a post page, or the id of a picture (`PostBodies.parseTarget`: `/play/round|picture|pictureview/ID`, `/s/ID`, `/play/package/ID`, `/play/post/ID`, with or without the site's address); **Insert link** writes `[words](picture:ID)` (the words typed, or those chosen in the text) and **Insert a picture as a card** writes `::picture[ID]` on a line of its own (`PostBodies.linkTo`, `inserted`: a card gets blank lines round it). *Changed from the plan:* the picture chooser of the packages (`play-choose-pictures`) moves a person's pictures into a package, so it cannot be reused as it is; choosing from a list of pictures can come later.
- **Images:** once the post is saved the author adds images (a file or several, **Take a photo**, or paste or drop into the text, R8: each is shrunk in the browser to at most 1600 px, `shrink-image.ts`, then stored and inserted as a block at the cursor). The list shows each image as a 128 × 128 preview with its id, *used / not used / icon*, **Use as icon** (R11), **Insert** and Delete (not while the text or the icon uses it). A hint says an image the text does not use is removed when the post is saved a day after it was added (step 3's rule) and that images can be seen by anybody who has their address. They are kept in Google Storage and read through the API (R9) by their address (R4).
- **Other languages:** `play-post-translations` below the form: each language with who made its text (the AI or the author) and whether it is out of date or not made yet, a text box to correct it **by hand** (it becomes the author's and the AI never writes over it) and **Let the AI make it again**. This needed two routes (new, tested): `PUT /jigsaw-info/:id/body/:language { markdown }` (for who may change the post; not the master language; **the links, images and cards must lead where the master text's do** (`PostBodies.sameTargets`, the reason `postLinksChanged` in every language)) and `DELETE` of the same address, which takes that language's text away so it is made again on first need or at the next save. `PostBodyStore` got `remove`.
- **The save:** says when the text is saved but not yet made in every language (`bodyTranslation` of the answer: `partial`, `unavailable` or `failed`; also after a new post opens as the one that is changed), and the page of the post is one press away (*Open the post*). **A post whose text could not be read is not saved from the form** (a save without it would take it away).
- **Texts and help:** the keys `play.post.*` in every language, and the help of the form (`mine/info/edit`) tells what the text of a post is.
- **Tried in a browser (the dev stack, 2026-12-10):** the editor (white frame, bar of marks, undo of a mark, paste of an image, upload, thumbnails, Preview in German and in English, save and translate into the other 12 languages), the tile on the home page (the start of the text cut after 8 lines, *Read more…*, the icon) and the reader page (white frame, no repeated first paragraph, Edit only for the owner). **Not tried:** the camera on a real phone, the post in languages other than German and English, and the Storage bucket seen directly (placement was confirmed through the API only). **Not done:** a mark on the list of blog posts that says which have a text; step 7 (the guide, `TODO.md`).

## Built so far: step 5 (2026-12-10)
The reader page and the press on the tile. **This is the first step a person sees**, and only for a tile that has a body (a post); every other information is as it was.
- **The rule of who opens a post is one function on the model, `FeedItems.postAccess`:** `shown` (public, in its time, right: the same as the feed), `own` (its owner and an admin, when it is private, not yet published or expired) or none. **A hidden post is opened by nobody** (as a hidden package; the editor reaches it), and a tile with no body is no post. **This settles the open point:** a post outside its dates by its address is not found for readers and opens for its owner and an admin, with a banner. The reader is never told the dates.
- **Backend:** `GET /jigsaw-feed/post/:id?language=xx` (`post-read.ts`) answers `{ item, body, mine, status? }`: the tile as readers get it, the body in the language asked else the master's (its `language` says which), `mine` (the asker may change it: the page has Edit) and then `status`, and `visibility: owner` for the banner. **The translation of a body (`POST /jigsaw-feed/:id/body/translate`) now follows the same rule** (`findPost` in `app.ts`), so the owner of a post that is not published yet can have it translated, which step 2 did not allow. The images route is as in step 3.
- **The tile:** `InfoItem.action()` leads a tile with a body to `/play/post/:id`, whatever route it also has; any other information leads as before.
- **The page:** `/play/post/:id` (`play/pages/post/`, `play-post`), with Back, the whole main menu (`postMenu`), the title and ingress in the reader's language (`FeedWords`, as for every tile), the publisher's account name, and the text drawn by `renderMarkdown` with a context: the post's own images (`/jigsaw-feed/:id/images/:image`), links by id to `/play/round/:id` (a picture), `/play/package/:id` and `/play/post/:id`, and the picture card (the small copy). Links to the app are followed by the app. **When the reader's language has no text yet the master's is shown at once and the page asks for it to be made, then changes** (a failure leaves the master's). Banners: private, not yet published, expired. A link to a page of the site that does not exist is the page's own business.
- **Needed by a new page, done:** the route's `help` (`post`, in `help-pages.ts`; texts in 13 languages and a line in each table of contents), a tour (`post`, the menu tips only), the group `post` in every `play.json`, the entry in the back-link test.
- **Changed from step 4:** the renderer writes `decoding="async"` on images and no `loading="lazy"`: Angular's sanitizer, which a page's `[innerHTML]` goes through, does not keep `loading` and says so in the console.
- **Not done:** the editor (step 6), so a post can only be written by sending `markdown` to the API today; the cover image on the tile; the docs of the guide (step 7). **Not tried in a browser with a real post**: no emulator ran. The route, the menu, the help page and the not-found state were looked at in the dev server; the reading, the language change and the banners are tested on the backend only. The app builds (`ng build`).
- Tests: `post-read.test.ts` (who opens what, the language, the translation route, the tile's press, `postAccess`).

## Built so far: step 4 (2026-12-10)
The renderer (`frontend/src/app/core/markdown.ts`). Still nothing a person sees: no page gives it a context yet (step 5).
- `renderMarkdown(markdown, context?)`. **Without a context it draws exactly as before** (the guides use it so; a test pins that `![a](image:x)`, `[x](picture:x)` and `::picture[x]` mean nothing in a guide: the link is its label, the line a paragraph).
- **With a `MarkdownContext`** (the reader page gives it, step 5: `imageSrc(id)`, `pageOf(kind, id)`, `thumbOf(id)`, `playLabel`): `![alt](image:ID)` is an image of the post (`img-fluid`, lazy, its words the alt text); `[text](picture:ID)`, `package:ID` and `post:ID` are links to the page the context names; a line of only `::picture[ID]` is a card (the picture's small copy, a Play button, all one link). Bootstrap classes only.
- **Safe by the same rule as before:** the whole text is escaped first; an id is only letters, digits, `-` and `_` (1 to 128), so a slash, a space or a quote never reaches an address; an unknown kind, an empty id or a plain address in `image:` is not drawn (a link is its label); addresses and words the context gives are escaped again; code and fences are never drawn as images, cards or links.
- What it draws is what `PostBodies.references` finds (a test walks both).
- Tests: `markdown.test.ts` (11).

## Built so far: step 3 (2026-12-10)
The images of a post. Still nothing a person sees; an information that never had an image never touches the image store (tested: the store is asked nothing on any route).
- **Storage:** plain files in the bucket at `jigsaw/posts/<post>/<image>/picture` (the small copy beside it as `thumb`), by `PostImageStore` (`functions/src/jigsaw/post-images.ts`, built on the stores the pictures use). Not pictures to play: no jigsaw document, no classification, no account limits. The type is found from the first bytes (jpeg, png, webp), at most 5 MB each (`MAX_PICTURE_BYTES`), at most `POST_IMAGES_MAX` (20) a post, with the reason `postImagesFull` in every language. An image's id is 12 random characters.
- **Who writes (publisher or admin; a publisher only their own post, an admin any):** `POST /jigsaw-info/:id/images` (the file as the request body; answers `{ id, mime, bytes, etag }`), `GET /jigsaw-info/:id/images` (the editor's list, with when each was stored) and `DELETE /jigsaw-info/:id/images/:image`. A post can have images before it has a text: the editor saves the post first, then uploads.
- **Who reads:** `GET /jigsaw-feed/:id/images/:image` and `…/thumb` (the small copy, 640 px, made on first request): whoever the post is shown to (public, in its time), and **its owner and an admin always** (so the editor shows the images of a post that is private, hidden or not yet published). The same answers as the pictures give (type, `nosniff`, a day in the browser, 304 for the tag it has). The code that answers is the one the pictures use, now shared (`sendStored`, `sendThumb` in `jigsaw-image.ts`: moved out of the picture router, same behaviour, its tests pass unchanged).
- **The tile** has `hasImages`, set by the service when the first image is stored (never by what an author sends, never sent to readers). **Only a post with `hasImages` is looked at for images** when it is saved, deleted or read, which is why an ordinary information costs nothing.
- **Clean-up:** a save **that sends a text** takes away the images that no body of the post names (the master and every other language's), **except those stored in the last 24 hours** (`POST_IMAGE_GRACE_MS`: one uploaded before the text that names it is saved is not lost). An empty text takes every old image away. Deleting a post, or the account that owns it, takes all its images and small copies away. A failure of the bucket in a clean-up is told in the log and never fails the save or the delete.
- **Not done, on purpose:** a cover image on the tile (the tile's picture) is step 5, with the tile; a chosen cover is a later choice. The syntax `![alt](image:ID)` is read by `PostBodies.references` and kept by the translation, but nothing draws it before step 4.
- Tests: `post-images.test.ts` (who writes, who reads, the limits, clean-up, delete, and that an information with no image never touches the store).

## Built so far: step 2 (2026-12-10)
The body is translated. Still nothing a person sees; an information with no body goes through none of it (tested).
- **When:** on every save that **sends a text** (`markdown`), for the languages with no body or a body the AI made from other words (`PostBodies.outOfDate`), all at once, within `SAVE_BUDGET_MS` (35 s of the function's 60; the words of the tile are made first, as before). A language still going when the time is out is stopped and left. The save always succeeds; the answer says `bodyTranslation`: `none`, `done`, `partial`, `unavailable` (no AI settings) or `failed`. Saving the same text again asks for nothing; a changed text asks only for the entries that are out of date, and **an entry the author wrote is never overwritten**.
- **On first showing:** `POST /jigsaw-feed/:id/body/translate` with `{ language }` (anybody who may look at the post; `find` is the one the translation of tile words uses) makes **that language only** and answers `{ body }` (the master body for the master language, the entry as it is when it is current or the author's). Several readers at once ask the AI once, a language that failed is left alone for 10 minutes (503), the owner of the post pays. The reader page of step 5 calls it when its language has no body.
- **The AI:** `body-translator.ts` (`BodyTranslator`, `openAiBodyTranslator`; the tile words' `Translator` is unchanged). A long text is made in parts of about 3,000 characters cut at paragraphs, never inside a code fence (`PostBodies.chunks`), at most 8 calls going at once on an instance. **Every part is checked: the links, images and picture cards of the answer must lead where the original's did** (`PostBodies.targets`, `sameTargets`); an answer that changed one is refused, and so is a text over the limit. What every call used is kept for who pays, also when it failed or was stopped after it answered.
- **Changes to what was there:** `askOpenAi` takes an optional `signal` (kept besides its own time limit); the translate route of tile words is mounted as before with the tile lookup shared with the new one (`findShownTile` in `app.ts`); `createJigsawApp` takes `bodyTranslator` and `bodyBudgetMs` for tests.
- Decided differently from the first plan: the title and ingress are **not** translated together with the body; they keep their own call and `sourceHash`, so nothing already translated is asked again.
- Tests: `post-translate.test.ts` (the model's targets and chunks, the OpenAI translator with a fake `fetch`, saving, and the reader's route).

## Purpose
A publisher or an admin writes a **post**. In the feed it is a tile with a title and an ingress; a press opens the whole post on its own page. A post is written in one language (its master language) and is **translated when it is saved**, so a copy is stored for every supported language and shown in the reader's language. The text is Markdown. It can hold pictures that are uploaded to that post, and internal links, for example to a picture that can be played.

## What already exists (so this extends it and does not pile on)
- **`InfoItem`** (`functions/src/models/shared/feed-item.ts`) is already the feed block: collection `jigsaw-info`, a title and a text of at most 600 characters (`FEED_TEXT_MAX`; this is the ingress), a `route`, public/private/hidden, from/to dates, an owner. Edited by a publisher or an admin at `/play/mine/info` (`play-feed-form`). Placed among the pictures by `FeedEngine` / `HomeFeed` (slots 0, 6, 12 …).
- **Words in every language:** the author writes the master language; the AI makes the others on save (`Translator`, `FeedItems.toTranslate`, `withTranslations`). Each entry is `by: 'author' | 'ai'`; `sourceHash` says when the AI entries are out of date. `POST /jigsaw-feed/:id/translate` translates on first showing (`feed-translate.ts`). The owner pays for the tokens.
- **`core/markdown.ts`** renders Markdown: everything is escaped first, a link may only go to `https:`, `mailto:`, `/` or `#`. **It has no images.**
- **Files** are kept in Firebase Storage by the backend only (`jigsaw/<id>/…`), the type is found from the first bytes, the size is capped, and a file is read through the API (`jigsaw-image.ts`, `thumbnail.ts`).
- **A picture is a stored, playable `jigsaw` document;** `/play/round/<id>` starts it. A link to it already works in the renderer.

## Decisions
| Decision | Choice |
|---|---|
| New kind of tile, or extend info? | **Extend `InfoItem`** with a body. Old infos with no body work as before. |
| Are the images of a post playable pictures? | **No (decided 2026-12-10): plain files that belong to the post.** A post links to or embeds real pictures instead. Making an upload a picture would pull in the limits of an account, the AI classification and the rules of originality. A button "also make this a playable picture" can come later. |
| Where is the body kept? | Not in the tile document: a subcollection `jigsaw-info/<id>/bodies/<language>` (`{markdown, by, sourceHash}`). The feed and the home page stay light, and a document stays far from 1 MiB. |
| Comments, likes, a social preview link (`/s/post/<id>`) | Left out for now. |

## Who may do what, and when a post is shown
**Create, edit and delete a post: only a publisher or an admin** (`UserLevels.mayPublish`, as for information today: `feedManageRouter` answers 403 `publisherOnly` to anybody else, and the pages are behind `publisherGuard`). A publisher changes and deletes their own posts, an admin any (`FeedItems.mayChange`). Everybody else, also a visitor with no account, only reads. This holds for **every** route that writes: the text, the translations, the image upload and the image removal.

**Public or private.** A post has the same flag as every tile (`visibility`, the shared `app-visibility-choice`):
- **public** (what none says): in the feed, and read by everybody;
- **private** (`owner`): only its owner sees it, in their own list, with the banner that says so, never in the feed. **A new post is private to begin with**, so the author looks at it and makes it public when it is good (as for every tile; the old rule of the home page: only public things are on it);
- **hidden**: kept only in its owner's list, shown to nobody. This is the third value tiles already have; it stays (decided 2026-12-10) so a post can be put away without being deleted.
Whoever holds the address of a post that is not hidden can read it, as for every picture and tile here: **private is not a safe** (CLAUDE.md), it says who finds the post in the lists. The terms and the guide already say so.

**Published from and to.** Like every tile, a post has two optional dates: **shown from** (the day it is published) and **shown to** (the day it expires), in `from` and `to` (`FeedItem.status`: upcoming, active, expired; `from` not after `to`, `REASONS.expiresFirst`).
- In the feed a post is only shown **between the two**, never before and never after, also not to its owner or an admin (`FeedItems.shown`).
- Its own page follows the same rule for readers: before `from` or after `to` it is not found (404) for everybody but its owner and an admin, who may open it and see a banner: *Not published yet* or *Expired*. This is the rule of a package's page (`play-app.md`). A reader is **never told the dates** (`FeedItems.publicOf` leaves `from`, `to`, `visibility` and the times out; only the owner is told it is private, for the banner). The editor reads them by its own routes.
- The list of posts in the editor (`/play/mine/info`) keeps its search and its status filter (upcoming, active, expired).
- Private and the dates work together: a post is in the feed only when it is public **and** its time has come and not passed.

## Design
### 1. Model (`functions/src/models/shared/`)
- `InfoItem` gets an optional body (Markdown, in the master language) and a cover image.
- A small class (say `PostBodies`) owns the limits (about 20,000 characters, about 20 images), checks a body, reads the links and image references out of it, and fingerprints it.
- Each body entry made by the AI carries the fingerprint of the master body it was made from (`PostBody.sourceHash`; `PostBodies.outOfDate` says which languages are stale). **The tile's own `sourceHash` is not changed**: it still covers the title, ingress and label only, so every information that exists keeps its translations exactly as they are.
- What is stored is decided by the model (`stored` / `fromStored`); only known fields are saved. One `error()` for the form, the page and the API.

### 2. Translation
- One AI call (in parts for a long text) for each language that is missing or out of date, for the body only; the title and ingress are made by the call that already makes them (see "Built so far: step 2").
- The prompt keeps Markdown, link targets and image references exactly as they are. The server then checks that the translation has the same links and image references as the original, and refuses it otherwise.
- A save has a time budget: the master text is always saved, and what is not translated in time is finished by the route that translates on first showing. A save never hangs.
- An author can correct a translation by hand (it becomes `by: 'author'` and is never overwritten). This is already a TODO item; for long text it matters more.
- Token use is kept for the account that pays, as for tiles (`kind: 'translate'`).

### 3. Images of a post
- `POST /jigsaw-info/:id/images` (bytes; type sniffed; size cap; a small copy as for pictures) and `GET /jigsaw-feed/:id/images/:imageId`.
- Stored at `jigsaw/posts/<id>/<imageId>`.
- In the text: `![alt](image:<imageId>)`. The renderer turns it into our own address and nothing else (still no raw HTML). The alt text is translated with the body.
- The tile shows the first image, or a chosen one, as its cover.
- An image that is no longer in the body is removed when the post is saved; deleting the post deletes all its images.
- As with all files here, the images are read by their address: this is not a safe (see CLAUDE.md).

### 4. Internal links
- Stable references: `[text](picture:<id>)`, `package:<id>`, `post:<id>`. The renderer maps them to the current routes, so a changed route never breaks an old post. (`/…` links keep working.)
- Optional embed: a line `::picture[<id>]` draws a small card with the picture and a Play button.
- On save the server checks that the targets exist and says so when one is not public (the link works, but the picture is not listed).

### 5. Reader page `/play/post/:id`
- The post in the reader's language, else the master language; the Back link, the main menu.
- A tile press leads here (`InfoItem.action()` gives this route for a post).
- A new page with a menu needs: a `TOURS` entry and its tips, a help page (`play/help-pages.ts`) and texts in every language (`npm run check:i18n`), and the back-link test.
- Who sees it and when: see "Who may do what, and when a post is shown". The body and the images are read through routes that apply the same rules (the flag, the dates, the owner), so a private or expired post cannot be read by the body route when the page would refuse it. The page for the owner and an admin has Edit on top and the banners (private, not yet published, expired).

### 6. Editor (extend `play-feed-form` for info)
- Only for a publisher or an admin (`publisherGuard`; the user menu entry Information stays under Publish).
- A body field with a Preview tab, the **public / private** choice (a new post: private) and the **shown from / to** dates, as the form of information and offers has them.
- Buttons: insert an image (uploads it to the post), insert a link to a picture (reuse `play-choose-pictures`).
- A tab for each language to see and correct the translation.

### 7. Docs, tests, texts
- `docs/guide/play-app.md` (the tiles, the new page), `docs/guide/files-and-storage.md` (the images of a post), a chapter in `TODO.md` for what is left.
- Tests (a rule is not done until it has one): the model (limits, links, images, hash), the translation checks, the image routes, who may read what, **that a user with no publisher level cannot create, change, delete or upload (403), that a publisher cannot change another's post, that a private post is read only by its owner (and an admin), and that a post before `from` or after `to` is out of the feed and not found by readers but opens for its owner**.
- Every new text in every language.

## Build order
1. Model and the storage of the body.
2. Translation of the body.
3. Image upload and storage.
4. Renderer: images, `picture:` links, the card.
5. Reader page and the press on the tile.
6. Editor.
7. Docs, tests and texts.

## Open points
- **Size of a save:** nine languages of a long body may be slow and costly; the time budget (above) is the answer, to be confirmed when it is built.
- **Who may publish posts:** decided: only a publisher or an admin (see above).
- **Hidden:** decided 2026-12-10: posts keep the third value `hidden` (public, private, hidden, as every tile).
- **A post outside its dates, by its address:** built as planned in step 5 (not found for readers; owner and admin open it with a banner). Say if it should be otherwise.
- **Cap on the number of posts per account:** none today for tiles; decide if needed.
