import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LogonReturn } from "../src/models";

// The way back after logging on: a person who is sent to the account page for an action is back where they were as soon as it can be done.

describe("the way back after logging on", () => {
  const named = { protected: false };
  const locked = { protected: true };
  const asked = (query: { next?: unknown; lock?: unknown }) => LogonReturn.read(query);

  it("goes back as soon as an account with a name plays, to any page of this site", () => {
    for (const next of ["/play/package/p1", "/play/round/a", "/play/mine/pictures", "/play/account/preferences", "/jigsaw"]) {
      expect(LogonReturn.back(asked({ next }), named), next).toBe(next);
    }
  });

  it("waits while nobody plays, or an account without a name", () => {
    expect(LogonReturn.back(asked({ next: "/play/package/p1" }), null)).toBeNull();
    expect(LogonReturn.back(asked({ next: "/play/package/p1" }), { anonymous: true })).toBeNull();
  });

  it("waits until the account is locked, where that is what it is for", () => {
    const errand = asked({ next: "/play/package/p1", lock: "1" });
    expect(LogonReturn.back(errand, named)).toBeNull();
    expect(LogonReturn.back(errand, locked)).toBe("/play/package/p1");
  });

  it("stays on the account page without a way back, and never leaves the site", () => {
    for (const next of [undefined, "", "https://example.com", "//example.com", "play/list", ["/play/list"]]) {
      expect(LogonReturn.back(asked({ next }), locked), String(next)).toBeNull();
    }
  });

  it("is said by every button that sends a person to the account page for something", () => {
    const front = join(__dirname, "../../frontend/src");
    const files = [
      "play/pages/package/package.html",
      "play/pages/round/round.html",
      "play/pages/challenge/challenge.html",
      "play/components/keep-notice/keep-notice.ts",
      "play/pages/account-prefs/account-prefs.ts",
      "app/jigsaw/upload-limit/upload-limit.ts",
    ];
    for (const file of files) {
      const links = readFileSync(join(front, file), "utf8").match(/<a\b[^>]*routerLink="\/play\/account"[^>]*>/g) ?? [];
      expect(links.length, file).toBeGreaterThan(0);
      for (const link of links) expect(link, file).toMatch(/next:/);
    }
  });
});
