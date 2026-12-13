import { createHash } from "node:crypto";
import express from "express";
import { FeedItemData, FeedItems, JigsawLanguages, JigsawSpec, JigsawUserSpec, JigsawUsers, JigsawVisibilities, SHARE_CARD, SHARE_PATH, SharePage } from "../models";
import { ImageStore, isPictureId } from "./jigsaw-image";
import { ShareKeys } from "./share-link";
import { isPlayId } from "./plays";
import { shareCard } from "./share-card";
import { ACCOUNT_CARD_PICTURES, AccountCardContent, accountCard } from "./account-card";
import { TtlCache } from "../common/ttl-cache";
import { apiRouter, bad } from "../common/http";

// The page behind a link that is posted on social media, `/s/<picture>[?k=<key>]` (see `models/shared/share-page.ts`): what a social site reads to show a preview, and a person is sent on from it to the
// welcome page of the picture. The page itself has no words to see. **It shows any picture but a hidden one**: a public one, a private one and one of a package, with no key and no round to match (the file of a picture is read by its
// address anyway: this is not a safe, and a preview that waited for a key or a round showed the logo whenever one was missing). Everything else (hidden, or of a hidden package, of an account without a name, not there) is
// answered with the same plain page of the app, so it tells nothing. The page is on the app's own address and shows what people wrote, so all of it is escaped and only its one script may run.
// **The page of an account, `/s/u/<account>`**, has the name and what the account wrote about itself, a card that is a head page of it (`account-card.ts`), and sends a person on to `/play/<alias>/list`.
// **A picture shared from that feed, `/s/<picture>/feed`**, has the preview of the picture and sends a person on to `/play/<alias>/picturesview/<picture>`, the picture under its account.
// **A package shared from that feed, `/s/p/<package>`**, has its words and a card of its pictures, and leads to `/play/<alias>/packageview/<package>`; only a public or owner public one that is on show.
// An invitation to a challenge, `/s/<picture>/challenge/<round>`, has the same page, titled as a challenge, with nothing of the round or its player, and sends a person on to the page that shows the round. The key of a link
// to a picture is taken on to the app only when it is a good one (it is what the app opens the picture with).

/** The one script of the page: it takes the person on. A site that makes a preview runs no script and stays to read the page. */
const GO = "location.replace(document.getElementById('go').href)";
const CSP = `default-src 'none'; script-src 'sha256-${createHash("sha256").update(GO).digest("base64")}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
/** The picture of the page that shows no jigsaw (a file of the site). */
const APP_CARD = "/images/share-card.png";
/** How long a preview of a public picture may be kept (seconds). */
const KEEP_SECONDS = 300;

export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface SharePageDeps {
  /** the address of the site, said by the app and never taken from the request */
  site: string;
  jigsawById(id: string): Promise<JigsawSpec | null>;
  keys: ShareKeys;
  /** whether nothing of this picture may be shared: it is hidden, or in a hidden package (`JigsawVisibilities.noSharing`) */
  noShare(jigsaw: JigsawSpec): Promise<boolean>;
  pictures: Pick<ImageStore, "get">;
  /** the account of a shared account page, and the picture it has of itself */
  accountById(id: string): Promise<JigsawUserSpec | null>;
  accountPictures: Pick<ImageStore, "get">;
  /** the pictures others see of an account, the newest first: what its card shows of them */
  picturesOf(userId: string): Promise<readonly { id: string; pictureAt?: number }[]>;
  /** the picture as the card of a preview (the tests give their own) */
  card?: (picture: Buffer) => Promise<Buffer>;
  accountCard?: (content: AccountCardContent) => Promise<Buffer>;
  packageById(id: string): Promise<FeedItemData | null>;
  /** the pictures of a package that its page shows everybody, the newest first */
  picturesOfPackage(id: string): Promise<readonly { id: string; pictureAt?: number }[]>;
  now?: () => number;
}

/** The routes under `/s`: `/u/:userId` the page of an account, `/:id` the page of a picture, `/:id/challenge/:playId` of an invitation to a challenge, `/:id/image.jpg` the picture of their preview. */
export function sharePageRouter(deps: SharePageDeps): express.Router {
  const router = apiRouter();
  const card = deps.card ?? shareCard;
  const headCard = deps.accountCard ?? accountCard;
  // the same card is asked for by several sites at the same moment when a link is posted: it is made once
  const cards = new TtlCache<Buffer | null>(KEEP_SECONDS * 1000, 40, deps.now);

  /** the picture a link may show, or nothing: any picture but a hidden one (or one of a hidden package) and one of an account without a name: a private one, and one of a package too */
  const shown = async (id: string): Promise<JigsawSpec | null> => {
    const jigsaw = isPictureId(id) ? await deps.jigsawById(id) : null;
    return jigsaw && !(await deps.noShare(jigsaw)) && !(await deps.keys.keptToItself(jigsaw)) ? jigsaw : null;
  };

  /** the account a link may show: one with a name */
  const shownAccount = async (id: string): Promise<JigsawUserSpec | null> => {
    const user = JigsawUsers.idError(id) ? null : await deps.accountById(id);
    return user?.username ? user : null;
  };

  /** a head card (`account-card.ts`): words, the account's own picture and the newest of the pictures; made once for the same content */
  const sendHead = async (res: express.Response, key: string, name: string, about: string, user: JigsawUserSpec, pictures: readonly { id: string; pictureAt?: number }[]) => {
    const newest = pictures.slice(0, ACCOUNT_CARD_PICTURES);
    // a changed name, text, picture of the account or newest picture gives a new card
    const made = await cards.get(`${key}:${JSON.stringify([user.pictureAt, name, about, newest])}`, async () => {
      const face = user.pictureAt ? ((await deps.accountPictures.get(user.id))?.data ?? null) : null;
      const found = (await Promise.all(newest.map((p) => deps.pictures.get(p.id)))).flatMap((p) => (p ? [p.data] : []));
      return headCard({ name, about, face, pictures: found });
    });
    if (!made) return bad(res, "No picture.", 404);
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": `public, max-age=${KEEP_SECONDS}`, "X-Content-Type-Options": "nosniff" });
    res.end(made);
  };

  /** the package a link may show, with the account it is from: one that is on show to everybody, public or owner public, of an account with a name */
  const shownPackage = async (id: string) => {
    const data = /^[A-Za-z0-9_-]{1,60}$/.test(id) ? await deps.packageById(id) : null;
    if (!data || JigsawVisibilities.restricted(data.visibility) || !FeedItems.shown([data as unknown as Record<string, unknown>], (deps.now ?? Date.now)(), undefined).length) return null;
    const owner = data.ownerUid ? await shownAccount(data.ownerUid) : null;
    if (!owner) return null;
    const item = FeedItems.of(data);
    const language = data.masterLanguage;
    return { id: data.id, owner, language, ...SharePage.package(item.titleFor(language), item.textFor(language), language) };
  };

  // (before the pictures: `u` and `p` are no ids of one)
  router.get("/u/:userId/image.jpg", async (req, res) => {
    const user = await shownAccount(req.params.userId);
    if (!user) return bad(res, "No picture.", 404);
    const about = SharePage.account(user, JigsawLanguages.of(user)).text;
    await sendHead(res, `u:${user.id}`, user.name || user.username, about, user, await deps.picturesOf(user.id));
  });

  router.get("/p/:packageId/image.jpg", async (req, res) => {
    const found = await shownPackage(req.params.packageId);
    if (!found) return bad(res, "No picture.", 404);
    await sendHead(res, `p:${found.id}`, found.title, found.text, found.owner, await deps.picturesOfPackage(found.id));
  });

  router.get("/p/:packageId", async (req, res) => {
    const found = await shownPackage(req.params.packageId);
    if (!found) return send(res, { jigsaw: null, language: "en", title: "Karin's jigsaw", text: SharePage.words("en").about, address: deps.site, go: "/play/list" });
    const image = `${deps.site}${SHARE_PATH}/p/${encodeURIComponent(found.id)}/image.jpg`;
    send(res, { jigsaw: null, image, language: found.language, title: found.title, text: found.text, address: SharePage.packageLink(deps.site, found.id), go: SharePage.packagePath(found.owner.username, found.id) });
  });

  router.get("/u/:userId", async (req, res) => {
    const user = await shownAccount(req.params.userId);
    const language = JigsawLanguages.of(user ?? undefined);
    const { title, text } = user ? SharePage.account(user, language) : { title: "Karin's jigsaw", text: SharePage.words(language).about };
    const image = user ? `${deps.site}${SHARE_PATH}/u/${encodeURIComponent(user.id)}/image.jpg` : undefined;
    send(res, { jigsaw: null, image, language, title, text, address: user ? SharePage.accountLink(deps.site, user.id) : deps.site, go: user ? SharePage.accountPath(user.username) : "/play/list" });
  });

  router.get("/:id/image.jpg", async (req, res) => {
    const jigsaw = await shown(req.params.id);
    if (!jigsaw) return bad(res, "No picture.", 404);
    const made = await cards.get(jigsaw.id, async () => {
      const picture = await deps.pictures.get(jigsaw.id);
      return picture ? card(picture.data) : null;
    });
    if (!made) return bad(res, "No picture.", 404);
    const secret = JigsawVisibilities.restricted(jigsaw.visibility);
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": secret ? "private, no-store" : `public, max-age=${KEEP_SECONDS}`, "X-Content-Type-Options": "nosniff" });
    res.end(made);
  });

  /** What a page of a link says. `jigsaw`: the picture it may show (nothing: the plain page of the app). */
  interface Preview {
    jigsaw: JigsawSpec | null;
    /** the picture of the preview where it is not that of a jigsaw */
    image?: string;
    language: string;
    title: string;
    text: string;
    /** the page itself: a site that goes to this address reads the same preview again */
    address: string;
    /** where a person is sent on to */
    go: string;
  }
  const send = (res: express.Response, { jigsaw, image: other, language, title, text, address, go }: Preview): void => {
    const secret = !!jigsaw && JigsawVisibilities.restricted(jigsaw.visibility);
    const words = SharePage.words(language);
    const image = jigsaw ? `${deps.site}${SHARE_PATH}/${jigsaw.id}/image.jpg` : (other ?? `${deps.site}${APP_CARD}`);
    const meta = (name: "property" | "name", of: string, value: string | number) => `<meta ${name}="${of}" content="${escapeHtml(String(value))}">`;
    res.set({
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": secret ? "private, no-store" : `public, max-age=${KEEP_SECONDS}`,
    });
    res.send(
      [
        "<!doctype html>",
        `<html lang="${language}">`,
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${escapeHtml(title)}</title>`,
        meta("name", "robots", "noindex"),
        meta("name", "description", text),
        meta("property", "og:type", "website"),
        meta("property", "og:site_name", "Karin's jigsaw"),
        meta("property", "og:title", title),
        meta("property", "og:description", text),
        meta("property", "og:url", address),
        meta("property", "og:locale", words.locale),
        meta("property", "og:image", image),
        meta("property", "og:image:type", jigsaw || other ? "image/jpeg" : "image/png"),
        meta("property", "og:image:width", SHARE_CARD.width),
        meta("property", "og:image:height", SHARE_CARD.height),
        meta("property", "og:image:alt", title),
        meta("name", "twitter:card", "summary_large_image"),
        "</head>",
        "<body>",
        `<a id="go" href="${escapeHtml(go)}"></a>`, // where the script goes; no words: it would be seen while the app loads
        `<script>${GO}</script>`,
        "</body>",
        "</html>",
        "",
      ].join("\n"),
    );
  };

  router.get("/:id", async (req, res) => {
    const id = req.params.id;
    const jigsaw = await shown(id);
    const key = jigsaw && (await deps.keys.opens(jigsaw, req.query.k)) ? String(req.query.k) : undefined; // only a key that opens the picture goes on to the app
    const language = SharePage.language(jigsaw);
    const { title, text } = jigsaw ? SharePage.of(jigsaw, language) : { title: "Karin's jigsaw", text: SharePage.words(language).about };
    const address = isPictureId(id) ? SharePage.link(deps.site, id, key) : deps.site;
    send(res, { jigsaw, language, title, text, address, go: isPictureId(id) ? SharePage.viewPath(id, key) : "/play/list" });
  });

  router.get("/:id/feed", async (req, res) => {
    const id = req.params.id;
    const jigsaw = await shown(id);
    // what is in the feed of an account: not kept to itself, not in a package, and of an account with a name; any other goes where a link to a picture goes
    const inFeed = jigsaw?.ownerUid && !JigsawVisibilities.restricted(jigsaw.visibility) && !jigsaw.packageId;
    const owner = inFeed ? await shownAccount(jigsaw.ownerUid!) : null;
    const language = SharePage.language(jigsaw);
    const { title, text } = jigsaw ? SharePage.of(jigsaw, language) : { title: "Karin's jigsaw", text: SharePage.words(language).about };
    const known = isPictureId(id);
    send(res, { jigsaw, language, title, text, address: known ? SharePage.feedLink(deps.site, id) : deps.site, go: owner ? SharePage.feedPath(owner.username, id) : known ? SharePage.viewPath(id) : "/play/list" });
  });

  router.get("/:id/challenge/:playId", async (req, res) => {
    const { id, playId } = req.params;
    const known = isPictureId(id) && isPlayId(playId);
    const jigsaw = known ? await shown(id) : null;
    const language = SharePage.language(jigsaw);
    const title = SharePage.challengeTitle(language, jigsaw);
    const address = known ? SharePage.challengeLink(deps.site, id, playId) : deps.site;
    send(res, { jigsaw, language, title, text: SharePage.words(language).challenge, address, go: known ? SharePage.challengePath(id, playId) : "/play/list" });
  });

  return router;
}
