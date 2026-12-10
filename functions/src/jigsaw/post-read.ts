import express from "express";
import { apiRouter, askerOf, bad } from "../common/http";
import { FeedItemData, FeedItems, JigsawLanguages, PostBodies, PostBody } from "../models";
import type { PostBodyStore } from "./post-bodies";

// The page of a post reads it here: the tile and one body. Who may read it is `FeedItems.postAccess` (the same rule opens the translation of its body); the reader's page asks for the language it shows, is given that
// language's body or else the master's, and asks the translation route when it is the master's. A reader is never told the dates or who sees the post (`FeedItems.publicOf`); its owner and an admin are, as a status.

export interface PostReadDeps {
  bodies: PostBodyStore;
  /** the tile of an information, whoever it is shown to */
  find(id: string): Promise<FeedItemData | null>;
  isAdmin(me: string | undefined): Promise<boolean>;
  now: () => number;
}

/**
 * `GET /post/:id?language=xx`: `{ item, body, mine, status? }`. `item` is the tile as readers get it; `body` is the body in the language asked, else the master's (the entry's `language` says which); `mine` says the asker
 * may change the post (the page then has Edit), and then `status` (upcoming, active or expired) and, for a private post, `visibility` are told too, for the banners. Not found for everybody else when it is not shown to them.
 */
export function postReadRouter(deps: PostReadDeps): express.Router {
  const router = apiRouter();
  router.get("/post/:id", async (req, res) => {
    const me = askerOf(req);
    const asked = req.query["language"];
    const language = asked === undefined ? undefined : String(asked);
    if (language !== undefined && !JigsawLanguages.is(language)) return bad(res, JigsawLanguages.error(language) || "Say which language.", 400);
    const data = await deps.find(String(req.params.id));
    const now = deps.now();
    const admin = !!data && !!me && (await deps.isAdmin(me));
    const access = data ? FeedItems.postAccess(data, now, me, admin) : null;
    if (!data || !access) return bad(res, "No such post.", 404);
    const bodies = await deps.bodies.list(data.id);
    const body = PostBodies.pick(bodies, language ?? data.masterLanguage, data.masterLanguage);
    if (!body) return bad(res, "No such post.", 404);
    const mine = access === "own" || (!!me && FeedItems.mayChange(data, me, admin));
    const told = FeedItems.publicOf(data, me, admin);
    res.json({
      item: mine && data.visibility === "owner" ? { ...told, visibility: "owner" } : told,
      body: { language: body.language, markdown: body.markdown, by: body.by } satisfies Pick<PostBody, "language" | "markdown" | "by">,
      mine,
      ...(mine ? { status: FeedItems.of(data).status(now) } : {}),
    });
  });
  return router;
}
