import { createHash } from "node:crypto";
import express from "express";
import { JigsawSpec, JigsawVisibilities, SHARE_CARD, SHARE_PATH, SharePage } from "../models";
import { ImageStore, isPictureId } from "./jigsaw-image";
import { ShareKeys } from "./share-link";
import { isPlayId } from "./plays";
import { shareCard } from "./share-card";
import { TtlCache } from "../common/ttl-cache";
import { apiRouter, bad } from "../common/http";

// The page behind a link that is posted on social media, `/s/<picture>[?k=<key>]` (see `models/shared/share-page.ts`): what a social site reads to show a preview, and a person is sent on from it to the
// welcome page of the picture. The page itself has no words to see. **It shows any picture but a hidden one**: a public one, a private one and one of a package, with no key and no round to match (the file of a picture is read by its
// address anyway: this is not a safe, and a preview that waited for a key or a round showed the logo whenever one was missing). Everything else (hidden, or of a hidden package, of an account without a name, not there) is
// answered with the same plain page of the app, so it tells nothing. The page is on the app's own address and shows what people wrote, so all of it is escaped and only its one script may run.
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
  /** the picture as the card of a preview (the tests give their own) */
  card?: (picture: Buffer) => Promise<Buffer>;
  now?: () => number;
}

/** The routes under `/s`: `/:id` the page of a picture, `/:id/challenge/:playId` of an invitation to a challenge, `/:id/image.jpg` the picture of their preview. */
export function sharePageRouter(deps: SharePageDeps): express.Router {
  const router = apiRouter();
  const card = deps.card ?? shareCard;
  // the same card is asked for by several sites at the same moment when a link is posted: it is made once
  const cards = new TtlCache<Buffer | null>(KEEP_SECONDS * 1000, 40, deps.now);

  /** the picture a link may show, or nothing: any picture but a hidden one (or one of a hidden package) and one of an account without a name: a private one, and one of a package too */
  const shown = async (id: string): Promise<JigsawSpec | null> => {
    const jigsaw = isPictureId(id) ? await deps.jigsawById(id) : null;
    return jigsaw && !(await deps.noShare(jigsaw)) && !(await deps.keys.keptToItself(jigsaw)) ? jigsaw : null;
  };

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
    language: string;
    title: string;
    text: string;
    /** the page itself: a site that goes to this address reads the same preview again */
    address: string;
    /** where a person is sent on to */
    go: string;
  }
  const send = (res: express.Response, { jigsaw, language, title, text, address, go }: Preview): void => {
    const secret = !!jigsaw && JigsawVisibilities.restricted(jigsaw.visibility);
    const words = SharePage.words(language);
    const image = jigsaw ? `${deps.site}${SHARE_PATH}/${jigsaw.id}/image.jpg` : `${deps.site}${APP_CARD}`;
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
        meta("property", "og:image:type", jigsaw ? "image/jpeg" : "image/png"),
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
