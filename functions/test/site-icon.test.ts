import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { Answer, Get, iconLinks, iconType, isPublicAddress, siteIconFetcher } from "../src/jigsaw/site-icon";
import { TEST_KEY_SECRET, memoryJigsaws, memoryUsers } from "./memory-plays";

// The icon of a web site an account links to: fetched by the service, with care, since a person wrote the address.

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]);
const ok = (data: Buffer | string): Answer => ({ status: 200, data: Buffer.from(data as Buffer), truncated: false });

/** a web of these addresses, and what was asked of it */
function web(pages: Record<string, Answer>): { get: Get; asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    get: async (url) => {
      asked.push(url.href);
      return pages[url.href] ?? { status: 404, data: Buffer.alloc(0), truncated: false };
    },
  };
}

describe("where an icon may be fetched from", () => {
  it("is only the open internet", () => {
    for (const ip of ["8.8.8.8", "142.250.74.14", "2a00:1450:400f:80d::200e"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "::ffff:8.8.8.8", "2002:0a00:0001::1", "not-an-ip"]) expect(isPublicAddress(ip), ip).toBe(false);
  });

  it("takes only a picture that is one, never SVG", () => {
    expect(iconType(PNG)).toBe("image/png");
    expect(iconType(Buffer.from([0, 0, 1, 0, 1, 0]))).toBe("image/x-icon");
    expect(iconType(Buffer.from("GIF89a------"))).toBe("image/gif");
    expect(iconType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(iconType(Buffer.from("<!DOCTYPE html>"))).toBeNull();
  });

  it("finds the icons a page names", () => {
    const html = `<head><link rel="apple-touch-icon" href="/touch.png"><link rel='shortcut icon' href='i.ico?a=1&amp;b=2'><link rel="icon" type="image/svg+xml" href="/i.svg"><link rel="icon" href="http://plain.example/i.png"><link rel="stylesheet" href="a.css"></head>`;
    expect(iconLinks(html, "https://example.com/me/")).toEqual(["https://example.com/me/i.ico?a=1&b=2", "https://example.com/touch.png"]);
  });
});

describe("fetching an icon", () => {
  it("takes the one the page names, else the site's favicon", async () => {
    const named = web({ "https://example.com/me": ok('<link rel="icon" href="/own.png">'), "https://example.com/own.png": ok(PNG) });
    expect(await siteIconFetcher(named.get)("https://example.com/me")).toEqual({ data: PNG, mime: "image/png" });
    const plain = web({ "https://example.com/me": ok("<p>no icon here"), "https://example.com/favicon.ico": ok(PNG) });
    expect(await siteIconFetcher(plain.get)("https://example.com/me")).toEqual({ data: PNG, mime: "image/png" });
  });

  it("follows a few redirects, and none to a place it would not go", async () => {
    const moved = web({ "https://example.com/": { status: 301, location: "https://www.example.com/", data: Buffer.alloc(0), truncated: false }, "https://www.example.com/favicon.ico": ok(PNG), "https://www.example.com/": ok("") });
    expect(await siteIconFetcher(moved.get)("https://example.com/")).not.toBeNull();
    for (const location of ["http://example.com/", "https://127.0.0.1/", "https://[::1]/", "https://example.com:8443/"]) {
      const away = web({ "https://evil.example/": { status: 302, location, data: Buffer.alloc(0), truncated: false }, "https://evil.example/favicon.ico": { status: 302, location, data: Buffer.alloc(0), truncated: false } });
      expect(await siteIconFetcher(away.get)("https://evil.example/"), location).toBeNull();
      expect(away.asked, location).toEqual(["https://evil.example/", "https://evil.example/favicon.ico"]);
    }
  });

  it("takes nothing that is too large", async () => {
    const big = web({ "https://example.com/favicon.ico": { status: 200, data: PNG, truncated: true } });
    expect(await siteIconFetcher(big.get)("https://example.com/")).toBeNull();
  });
});

describe("GET /jigsaw-users/:id/link-icon", () => {
  const setup = async () => {
    const users = memoryUsers("anna", "bo");
    await users.changeLogons("anna", () => ["login-anna"]);
    await users.update("anna", { links: ["https://example.com/", "https://instagram.com/anna"] });
    await users.update("bo", { links: ["https://example.org/"] }); // bo's account is open
    const asked: string[] = [];
    const siteIcons = async (address: string) => {
      asked.push(address);
      return { data: PNG, mime: "image/png" };
    };
    const app = createJigsawApp({ shareSecret: TEST_KEY_SECRET, jigsaw: memoryJigsaws(), users, siteIcons });
    const icon = (id: string, link: string) => request(app).get(`/jigsaw/api/jigsaw-users/${id}/link-icon`).query({ link });
    return { icon, asked };
  };

  it("gives the icon of a web site the account links to, to anybody, and asks the site once", async () => {
    const { icon, asked } = await setup();
    const first = await icon("anna", "https://example.com/");
    expect(first.status).toBe(200);
    expect(first.headers["content-type"]).toContain("image/png");
    expect(first.headers["x-content-type-options"]).toBe("nosniff");
    expect((await icon("anna", "https://example.com/")).status).toBe(200);
    expect(asked).toEqual(["https://example.com/"]);
  });

  it("asks nothing for any other address: not a link of the account, a service with an icon of its own, or an open account's", async () => {
    const { icon, asked } = await setup();
    for (const [id, link] of [["anna", "https://other.example/"], ["anna", "https://instagram.com/anna"], ["bo", "https://example.org/"], ["nobody", "https://example.com/"]]) expect((await icon(id, link)).status, link).toBe(404);
    expect(asked).toEqual([]);
  });
});
