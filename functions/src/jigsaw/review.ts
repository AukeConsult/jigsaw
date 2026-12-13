import express from "express";
import { FeedItemData, JigsawSummary, JigsawVisibilities, REASONS } from "../models";
import { apiRouter, askerOf, bad } from "../common/http";

/** How many pictures one page of the review has. */
export const REVIEW_PAGE = 48;

export interface ReviewDeps {
  isAdmin(me: string | undefined): Promise<boolean>;
  /** all the pictures, the newest first */
  pictures(): Promise<JigsawSummary[]>;
  packages(): Promise<FeedItemData[]>;
  /** a package as it is sent, with its pictures counted */
  told(item: FeedItemData, me: string | undefined): Promise<FeedItemData>;
}

/**
 * **What the editors look at** (mounted at `/jigsaw-review`, an admin's alone): what others see, public and owner public, the newest first. GET `/pictures?page=&waiting=1`: a page of the pictures and
 * ready jigsaws **that are in no package** (the pictures of a package are never on the front page by themselves: its package stands for them). GET `/packages?waiting=1`: the packages. Each says how
 * many are **waiting**: owner public, so not on the front page. `&owner=<account>` looks at one account's alone; `owners` says which accounts have something in what is shown, and how much. Putting one there, or taking it off, is a save of the one field `visibility` (`PATCH`).
 */
export function reviewRouter(deps: ReviewDeps): express.Router {
  const router = apiRouter();
  router.use(async (req, res, next) => {
    if (!(await deps.isAdmin(askerOf(req)))) return bad(res, REASONS.adminOnly, 403);
    next();
  });
  const seen = (item: { visibility?: string }) => !JigsawVisibilities.restricted(item.visibility);
  const waits = (item: { visibility?: string }) => item.visibility === "shared";
  // of all there is to look at: what is asked for (one account's, only those that wait), how many of that wait, and which accounts there are to choose
  const chosen = <T extends { visibility?: string; ownerUid?: string }>(all: T[], req: express.Request) => {
    const owner = typeof req.query.owner === "string" ? req.query.owner : "";
    const theirs = owner ? all.filter((item) => item.ownerUid === owner) : all;
    const waiting = theirs.filter(waits);
    const counts = new Map<string, number>();
    for (const item of all) if (item.ownerUid) counts.set(item.ownerUid, (counts.get(item.ownerUid) ?? 0) + (!req.query.waiting || waits(item) ? 1 : 0));
    return { shown: req.query.waiting ? waiting : theirs, waiting: waiting.length, owners: [...counts].map(([id, count]) => ({ id, count })) };
  };
  router.get("/pictures", async (req, res) => {
    const { shown, waiting, owners } = chosen((await deps.pictures()).filter((p) => seen(p) && !p.packageId), req);
    const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
    res.json({ items: shown.slice((page - 1) * REVIEW_PAGE, page * REVIEW_PAGE), total: shown.length, hasMore: page * REVIEW_PAGE < shown.length, waiting, owners });
  });
  router.get("/packages", async (req, res) => {
    const all = (await deps.packages()).filter((p) => p.kind === "package" && seen(p)).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    const { shown, waiting, owners } = chosen(all, req);
    const items = await Promise.all(shown.map((item) => deps.told(item, askerOf(req))));
    res.json({ items, total: items.length, hasMore: false, waiting, owners });
  });
  return router;
}
