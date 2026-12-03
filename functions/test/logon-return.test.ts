import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LogonReturn } from "../src/models";

// The way back after logging on: a person who is sent to the account page for an action is back where they were as soon as it can be done.

describe("the way back after logging on", () => {
  const named = { protected: false };
  const locked = { protected: true };
  const asked = (query: { next?: unknown; lock?: unknown }) => LogonReturn.read(query);

  it("is never the account page or a sign-in page: a way back inside a way back would end there", () => {
    for (const next of ["/play/account", "/play/account?next=/play/package/p1&lock=1", "/login", "/login/link?next=/play/list"]) {
      expect(asked({ next }).next, next).toBeNull();
    }
    for (const next of ["/play/account/preferences", "/play/accounts", "/loginout"]) expect(asked({ next }).next, next).toBe(next);
  });

  it("is said again as it is, for the next page on the way", () => {
    expect(LogonReturn.query(asked({ next: "/play/package/p1", lock: "1" }))).toEqual({ next: "/play/package/p1", lock: "1" });
    expect(LogonReturn.query(asked({ next: "/play/list" }))).toEqual({ next: "/play/list" });
    expect(LogonReturn.query(asked({ lock: "1" }))).toEqual({});
  });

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
      "play/components/challenge-view/challenge-view.html",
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

describe("logging on", () => {
  const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");
  const go = () => {
    const code = front("app/logons/logon-landing.ts");
    const from = code.indexOf("async go(errand: LogonErrand)");
    return code.slice(from, code.indexOf("\n  }", from));
  };

  it("chooses only when there is something to choose: what played is let go, and with several accounts the person chooses on the account page", () => {
    expect(go()).toContain("this.users.leave();");
    expect(go()).not.toMatch(/select\(|openAs|playAs|ensure|resumeAnonymous/);
  });

  it("plays the only account of a login at once, and goes where the person was going", () => {
    expect(go()).toContain("only.length === 1 && !(await this.users.selectById(only[0].id)) && errand.next");
    expect(go().indexOf("this.users.leave();")).toBeLessThan(go().indexOf("selectById"));
  });

  it("has one other exception besides locking: a login that has no account gets one made from it, after what played is let go", () => {
    expect(go()).toContain("!this.auth.linked().length && !(await this.users.createForLogin())");
    expect(go().indexOf("this.users.leave();")).toBeLessThan(go().indexOf("createForLogin"));
  });

  it("is held in one place: every sign-in page hands the errand to it as it is", () => {
    for (const file of ["app/logons/login/login.ts", "app/logons/login-link/login-link.ts"]) expect(front(file), file).toContain("this.landing.go(this.errand)");
    expect(front("app/logons/login-email/login-email.ts")).toContain("sendSignInLink(email, this.errand)");
  });
});
