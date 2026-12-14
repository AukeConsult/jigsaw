import dns from "node:dns";
import https from "node:https";
import { BlockList, LookupFunction, isIP } from "node:net";
import express from "express";
import { JigsawUsers, SocialLinks } from "../models";
import type { UserStore } from "./jigsaw-users";
import { BROWSER_KEEP_SECONDS, pictureType } from "./jigsaw-image";
import { TtlCache } from "../common/ttl-cache";
import { bad } from "../common/http";

// **The icon of a web site an account links to**, fetched by the service and given from our own address, so a visitor's browser asks nothing of the other site. The address is one a person wrote,
// so it is fetched with care: only `https` on its ordinary port, only hosts that are on the open internet (checked on the very address that is connected to), a few redirects, a short time, a
// small size, and only a picture that is what it says (never SVG, which can carry script).

export interface SiteIcon {
  data: Buffer;
  mime: string;
}

/** The icon of the site of an address; null when it has none that can be had. */
export type SiteIconFetcher = (address: string) => Promise<SiteIcon | null>;

/** The largest icon, and how much of a page is read to find where its icon is. */
const ICON_MAX = 150_000;
const PAGE_MAX = 200_000;
const REDIRECTS_MAX = 3;
/** All that is asked for one icon takes no longer than this (milliseconds). */
const DEADLINE_MS = 6_000;
/** A site is asked once in this time, whether it had an icon or not. */
const KEEP_MS = 24 * 60 * 60 * 1000;

const PRIVATE_V4 = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) PRIVATE_V4.addSubnet(net, bits, "ipv4");
// of IPv6 only the addresses of the open internet (`2000::/3`), without those that carry another address in them
const OPEN_V6 = new BlockList();
OPEN_V6.addSubnet("2000::", 3, "ipv6");
const SPECIAL_V6 = new BlockList();
for (const [net, bits] of [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]] as const) SPECIAL_V6.addSubnet(net, bits, "ipv6");

/** Whether an IP address is one on the open internet: never this computer, its network or the cloud's own. */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !PRIVATE_V4.check(ip, "ipv4");
  return isIP(ip) === 6 && OPEN_V6.check(ip, "ipv6") && !SPECIAL_V6.check(ip, "ipv6");
}

/** The kind of picture these bytes are, of those an icon may be; null for anything else. */
export function iconType(data: Buffer): string | null {
  if (data.length >= 6 && /^GIF8[79]a$/.test(data.toString("latin1", 0, 6))) return "image/gif";
  if (data.length >= 6 && data.readUInt32LE(0) === 0x00010000) return "image/x-icon";
  return pictureType(data);
}

/** Where a page says its icon is, the ordinary icon first and then the one for a phone's home screen; only `https` addresses, and no SVG. */
export function iconLinks(html: string, page: string): string[] {
  const attribute = (tag: string, name: string) => {
    const found = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
    return (found?.[1] ?? found?.[2] ?? found?.[3] ?? "").replace(/&amp;/g, "&");
  };
  const plain: string[] = [];
  const touch: string[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attribute(tag, "rel").toLowerCase().split(/\s+/);
    const into = rel.includes("icon") ? plain : rel.includes("apple-touch-icon") ? touch : null;
    const href = attribute(tag, "href");
    if (!into || !href || /svg/i.test(attribute(tag, "type"))) continue;
    try {
      const url = new URL(href, page);
      if (url.protocol === "https:" && !url.pathname.toLowerCase().endsWith(".svg")) into.push(url.href);
    } catch {
      /* not an address */
    }
  }
  return [...plain, ...touch];
}

export interface Answer {
  status: number;
  location?: string;
  data: Buffer;
  /** there was more than was read */
  truncated: boolean;
}

/** One question to one address, at most `max` bytes of the answer. */
export type Get = (url: URL, max: number, signal: AbortSignal) => Promise<Answer>;

/** A host name is looked up, and only addresses on the open internet are connected to (checked here, on the answer that is used, so a name can not change between the check and the connection). */
const openOnly: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    const open = error ? [] : addresses.filter((a) => isPublicAddress(a.address));
    if (!open.length) return callback(error ?? new Error("not an address on the internet"), "", 0);
    if ((options as { all?: boolean }).all) (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, open);
    else callback(null, open[0].address, open[0].family);
  });
};

const httpsGet: Get = (url, max, signal) =>
  new Promise((resolve, reject) => {
    const request = https.request(url, { lookup: openOnly, signal, agent: false, headers: { "user-agent": "KarinsJigsaw-icon", "accept-encoding": "identity" } }, (response) => {
      const parts: Buffer[] = [];
      let size = 0;
      const done = (truncated: boolean) => resolve({ status: response.statusCode ?? 0, location: response.headers.location, data: Buffer.concat(parts).subarray(0, max), truncated });
      response.on("data", (part: Buffer) => {
        parts.push(part);
        size += part.length;
        if (size > max) {
          done(true);
          request.destroy();
        }
      });
      response.on("end", () => done(false));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end();
  });

/** The fetcher: the icon the page of the address names, else `/favicon.ico` of its site. */
export function siteIconFetcher(get: Get = httpsGet): SiteIconFetcher {
  /** The answer of an address, following its redirects; null when it can not be had. */
  const follow = async (address: string, max: number, signal: AbortSignal): Promise<(Answer & { url: string }) | null> => {
    let next = address;
    for (let hop = 0; hop <= REDIRECTS_MAX; hop++) {
      const url = new URL(next);
      // (a host written as numbers is not looked up, so it would not be checked)
      if (url.protocol !== "https:" || url.port || isIP(url.hostname.replace(/^\[|\]$/g, ""))) return null;
      const answer = await get(url, max, signal).catch(() => null);
      if (!answer) return null;
      if (answer.status >= 300 && answer.status < 400 && answer.location) {
        next = new URL(answer.location, url).href;
        continue;
      }
      return answer.status === 200 ? { ...answer, url: url.href } : null;
    }
    return null;
  };

  return async (address) => {
    const signal = AbortSignal.timeout(DEADLINE_MS);
    const page = await follow(address, PAGE_MAX, signal);
    const named = page ? iconLinks(page.data.toString("utf8"), page.url).slice(0, 3) : [];
    for (const candidate of [...named, new URL("/favicon.ico", page?.url ?? address).href]) {
      const got = await follow(candidate, ICON_MAX, signal);
      const mime = got && !got.truncated ? iconType(got.data) : null;
      if (got && mime) return { data: got.data, mime };
    }
    return null;
  };
}

/**
 * `GET /jigsaw-users/:id/link-icon?link=<address>`: the icon of a web site the account links to (404 when there is none). Only for a link the account has and is told with (`publicOf`), so nobody can have
 * the service fetch an address of their choosing. Open, like the picture of an account: an image can not carry a token.
 */
export function siteIconRoute(users: UserStore, fetch: SiteIconFetcher, now?: () => number): express.RequestHandler {
  const kept = new TtlCache<SiteIcon | null>(KEEP_MS, 200, now);
  return async (req, res) => {
    const id = String(req.params.id);
    const link = String(req.query.link ?? "");
    const user = JigsawUsers.idError(id) ? null : await users.get(id);
    const has = !!user && !!JigsawUsers.publicOf(user).links?.includes(link) && SocialLinks.isWebSite(link);
    const icon = has ? await kept.get(link, () => fetch(link).catch(() => null)) : null;
    if (!icon) return bad(res, "No icon.", 404);
    res.set({ "Content-Type": icon.mime, "Cache-Control": `private, max-age=${BROWSER_KEEP_SECONDS}`, "X-Content-Type-Options": "nosniff" }).send(icon.data);
  };
}
