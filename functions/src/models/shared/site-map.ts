// **What a search engine is told of the site** (`/sitemap.xml`, `/robots.txt`): which addresses are worth listing, and how the file is written. Only what everybody finds on the front page: its pictures (not those of a
// package, which stand behind their tile), its packages, the pages of the accounts that have something there, and the pages of the guide. **Never a private, hidden or owner public picture or package** (they are not on the
// front page, so nobody is led to them by the site itself). The service reads the documents and applies this (`functions/src/jigsaw/site-map.ts`); the app and the rules of who sees what are not touched.

import { FeedItems } from './feed-item';
import { JigsawVisibilities } from './jigsaw-settings';
import type { JigsawSummary } from './jigsaw-search';

/** One address of the site (a path, as the app has it) and when it last changed, if that is known. */
export interface SiteMapEntry {
  path: string;
  /** milliseconds since 1970 */
  changed?: number;
}

/** What a search engine accepts in one file. */
export const SITEMAP_MAX = 50_000;

/** The pages of the guide and the app itself that say what the app is (the same for everybody, no account needed). */
const FIXED_PAGES = ['/play/list', '/play/info/about', '/play/info/help', '/play/info/install', '/play/info/terms', '/play/info/privacy'];

/** Who an account page can be listed for: a name to give it an address, and a public page. */
export interface Listable {
  id: string;
  username?: string;
}

const encode = (part: string): string => encodeURIComponent(part);
const escapeXml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (at: number): string => new Date(at).toISOString().slice(0, 10);

export class SiteMap {
  /** The pages that are always there. */
  static fixed(): SiteMapEntry[] {
    return FIXED_PAGES.map((path) => ({ path }));
  }

  /** The pictures that are on the front page and in no package (the welcome page of each, where a link to it leads). */
  static pictures(summaries: readonly JigsawSummary[]): SiteMapEntry[] {
    return summaries
      .filter((j) => JigsawVisibilities.onFrontPage(j.visibility) && !j.packageId)
      .map((j) => ({ path: `/play/pictureview/${encode(j.id)}`, changed: j.pictureAt ?? j.createdAt }));
  }

  /** The packages that are on the front page and on show now (their time is not past, not yet to come). */
  static packages(documents: readonly Record<string, unknown>[], now: number): SiteMapEntry[] {
    return FeedItems.shown(documents, now, undefined)
      .filter((item) => item.kind === 'package' && JigsawVisibilities.onFrontPage(item.data.visibility))
      .map((item) => ({ path: `/play/package/${encode(item.data.id)}` }));
  }

  /** The page of each account that owns one of these pictures, and has a name and a public page (`hasFeed`). */
  static accounts<T extends Listable>(pictures: readonly JigsawSummary[], accounts: readonly T[], hasFeed: (account: T) => boolean): SiteMapEntry[] {
    const owners = new Set(pictures.filter((j) => JigsawVisibilities.onFrontPage(j.visibility) && !j.packageId).map((j) => j.ownerUid));
    return accounts.filter((a) => owners.has(a.id) && !!a.username && hasFeed(a)).map((a) => ({ path: `/play/${encode(a.username!)}/list` }));
  }

  /** The file: every address once, in the order given, at most `SITEMAP_MAX`. */
  static xml(origin: string, entries: readonly SiteMapEntry[]): string {
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const entry of entries) {
      if (seen.has(entry.path) || seen.size >= SITEMAP_MAX) continue;
      seen.add(entry.path);
      lines.push(`<url><loc>${escapeXml(origin + entry.path)}</loc>${entry.changed ? `<lastmod>${day(entry.changed)}</lastmod>` : ''}</url>`);
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`;
  }
}
