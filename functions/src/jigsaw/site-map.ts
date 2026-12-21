import express from "express";
import { AccountLimits, JigsawSummary, JigsawUserSpec, SiteMap } from "../models";
import { apiRouter } from "../common/http";
import { TtlCache } from "../common/ttl-cache";

// `/sitemap.xml`: the list of addresses a search engine is told of (`models/shared/site-map.ts` says which; this only reads the documents and answers). Hosting sends the address here (`firebase.json`); `robots.txt` is a file of the site
// (`frontend/public/robots.txt`) and names it. Not part of the API: nobody acts as anybody here, and what is listed is what the front page shows everybody.

/** How long the file is kept, in seconds: by the browser and the CDN of Hosting, and (as long) by the service. */
const KEEP_SECONDS = 3600;

export interface SiteMapDeps {
  /** the address of the site, said by the app and never taken from the request */
  site: string;
  /** all the pictures (the summaries the search reads) */
  pictures(): Promise<JigsawSummary[]>;
  /** the documents of the packages */
  packages(): Promise<readonly object[]>;
  /** the accounts that have a name */
  accounts(): Promise<readonly JigsawUserSpec[]>;
  now(): number;
}

export function siteMapRouter(deps: SiteMapDeps): express.Router {
  const router = apiRouter();
  const made = new TtlCache<string>(KEEP_SECONDS * 1000, 1, deps.now);
  router.get("/sitemap.xml", async (_req, res) => {
    const xml = await made.get("all", async () => {
      const [pictures, packages, accounts] = await Promise.all([deps.pictures(), deps.packages(), deps.accounts()]);
      return SiteMap.xml(deps.site, [...SiteMap.fixed(), ...SiteMap.packages(packages as Record<string, unknown>[], deps.now()), ...SiteMap.accounts(pictures, accounts, AccountLimits.hasFeed), ...SiteMap.pictures(pictures)]);
    });
    res.set({ "Content-Type": "application/xml; charset=utf-8", "Cache-Control": `public, max-age=${KEEP_SECONDS}`, "X-Content-Type-Options": "nosniff" });
    res.send(xml);
  });
  return router;
}
