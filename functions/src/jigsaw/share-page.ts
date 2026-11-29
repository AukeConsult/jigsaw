import { createHash } from "node:crypto";
import express from "express";
import { JigsawSpec, JigsawVisibilities, SHARE_CARD, SHARE_PATH, SharePage } from "../models";
import { ImageStore, isPictureId } from "./jigsaw-image";
import { ShareKeys } from "./share-link";
import { shareCard } from "./share-card";
import { TtlCache } from "../common/ttl-cache";
import { apiRouter, bad } from "../common/http";

// The page behind a link that is posted on social media, `/s/<picture>?l=<language>[&k=<key>]` (see `models/shared/share-page.ts`): what a social site reads to show a preview, and a person is sent on from it to the
// page before the puzzle. **It shows a picture only when the link may open it**: a public one, or a private one whose key the link carries. Everything else (private with no good key, hidden, of a package, not
// there) is answered with the same plain page of the app, so it tells nothing. The page is on the app's own address and shows what people wrote, so all of it is escaped and only its one script may run.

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
  pictures: Pick<ImageStore, "get">;
  /** the picture as the card of a preview (the tests give their own) */
  card?: (picture: Buffer) => Promise<Buffer>;
  now?: () => number;
}

/** The routes under `/s`: `/:id` the page, `/:id/image.jpg` the picture of its preview. */
export function sharePageRouter(deps: SharePageDeps): express.Router {
  const router = apiRouter();
  const card = deps.card ?? shareCard;
  // the same card is asked for by several sites at the same moment when a link is posted: it is made once
  const cards = new TtlCache<Buffer | null>(KEEP_SECONDS * 1000, 40, deps.now);

  /** the picture a link with this key may show, or nothing */
  const shown = async (id: string, key: unknown): Promise<JigsawSpec | null> => {
    const jigsaw = isPictureId(id) ? await deps.jigsawById(id) : null;
    if (!jigsaw || !ShareKeys.shareable(jigsaw)) return null;
    return !JigsawVisibilities.restricted(jigsaw.visibility) || (await deps.keys.opens(jigsaw, key)) ? jigsaw : null;
  };

  router.get("/:id/image.jpg", async (req, res) => {
    const jigsaw = await shown(req.params.id, req.query.k);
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

  router.get("/:id", async (req, res) => {
    const id = req.params.id;
    const jigsaw = await shown(id, req.query.k);
    const secret = !!jigsaw && JigsawVisibilities.restricted(jigsaw.visibility);
    const key = secret ? String(req.query.k) : undefined; // only a key that opens the picture goes on
    const language = SharePage.language(req.query.l, jigsaw);
    const words = SharePage.words(language);
    const { title, text } = jigsaw ? SharePage.of(jigsaw, language) : { title: "Karin's jigsaw", text: words.about };
    const address = isPictureId(id) ? SharePage.link(deps.site, id, language, key) : deps.site;
    const image = jigsaw ? `${deps.site}${SHARE_PATH}/${id}/image.jpg${key ? `?k=${encodeURIComponent(key)}` : ""}` : `${deps.site}${APP_CARD}`;
    const go = isPictureId(id) ? SharePage.playPath(id, key) : "/play/list";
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
        meta("property", "og:url", address), // the page itself: a site that goes to this address reads the same preview again
        meta("property", "og:locale", words.locale),
        meta("property", "og:image", image),
        meta("property", "og:image:type", jigsaw ? "image/jpeg" : "image/png"),
        meta("property", "og:image:width", SHARE_CARD.width),
        meta("property", "og:image:height", SHARE_CARD.height),
        meta("property", "og:image:alt", title),
        meta("name", "twitter:card", "summary_large_image"),
        "</head>",
        "<body>",
        `<p><a id="go" href="${escapeHtml(go)}">${escapeHtml(words.open)}</a></p>`,
        `<script>${GO}</script>`,
        "</body>",
        "</html>",
        "",
      ].join("\n"),
    );
  });

  return router;
}
