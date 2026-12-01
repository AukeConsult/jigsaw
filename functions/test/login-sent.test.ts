import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LoginSent } from "../src/models";

// Admin follows the active account strictly: the sign-in (which may be an admin's) goes with a call only when the active account needs it.

describe("whether the sign-in goes with a call", () => {
  const none = { id: null, open: false, entered: false };
  const open = { id: "visitor", open: true, entered: false };
  const locked = { id: "mine", open: false, entered: false };
  const entered = { id: "visitor", open: true, entered: true };
  /** calls that are about pictures, rounds and the rest, not about whose accounts these are */
  const other = ["/jigsaw", "/jigsaw/abc", "/jigsaw/abc/plays/p1", "/jigsaw-search/home?limit=20", "/jigsaw-favorites", "/jigsaw-levels/abc", "/jigsaw-users/visitor/plays", "/jigsaw-users/visitor/bought-packages", "/jigsaw-users/visitor/used", "/jigsaw-users/visitor/token-usage"];

  it("does not while an open account or none is active", () => {
    for (const path of other) {
      expect(LoginSent.goesWith(path, open), path).toBe(false);
      expect(LoginSent.goesWith(path, none), path).toBe(false);
    }
  });

  it("does while the active account needs it, and when an admin chose to go into the account", () => {
    for (const path of other) {
      expect(LoginSent.goesWith(path, locked), path).toBe(true);
      expect(LoginSent.goesWith(path, entered), path).toBe(true);
    }
  });

  it("always does for the calls about whose accounts these are: reading or removing one, its sign-ins, making one", () => {
    for (const path of ["/jigsaw-users", "/jigsaw-users?ids=a,b", "/jigsaw-users/abc", "/jigsaw-users/abc/logons", "/jigsaw-users/abc/logons/redeem", "/jigsaw-users/abc/logons/ref1"]) {
      expect(LoginSent.goesWith(path, none), path).toBe(true);
      expect(LoginSent.goesWith(path, open), path).toBe(true);
    }
  });

  it("is what the page goes by, for every call, and knows from every change of the active account", () => {
    const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src/app", file), "utf8");
    expect(front("logons/auth-token.interceptor.ts")).toContain("!LoginSent.goesWith(path, activeForLogin(user.uid))");
    expect(front("logons/auth.service.ts")).toContain("LoginSent.goesWith('/jigsaw', activeForLogin(this.user()?.uid ?? null))");
    expect(front("jigsaw/jigsaw-user.service.ts").match(/this\.user\.set\(/g)).toHaveLength(1); // in `show`, which keeps whether it is open
  });
});

describe("an admin who steps into an account", () => {
  const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");

  it("does so with one sign-in: another sign-in on the device never has the step", () => {
    expect(front("app/jigsaw/jigsaw-user.service.ts")).toContain("this.goneInto({ account: account.id, by: this.auth.user()!.uid });");
    expect(front("app/jigsaw/jigsaw-user.service.ts")).toContain("into.by === this.auth.user()?.uid");
    expect(front("app/core/stored-user.ts")).toContain("into.by === uid");
  });

  it("is not offered what belongs to the account's own sign-ins: the server refuses it, and locking it would take it from its owner", () => {
    expect(front("play/pages/account/account.html")).toMatch(/@if \(!users\.steppedIn\(\)\) \{\s*<app-user-logins \/>/);
    const elsewhere = front("play/pages/account/account.html").match(/<app-user-logins/g);
    expect(elsewhere).toHaveLength(1);
  });
});

describe("two tabs of one browser", () => {
  const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");

  it("show the same account: a tab is loaded again when another changes the account or an admin's step into it", () => {
    expect(front("app/core/stored-user.ts")).toContain("if (event.key === STORED_KEY || event.key === ADMIN_INTO_KEY) changed();");
    expect(front("app/app.ts")).toContain("onAccountChangedElsewhere(() => location.reload());");
  });
});

