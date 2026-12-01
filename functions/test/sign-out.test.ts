import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// One way of signing out, which leaves nobody playing and keeps the account without a name, so what was done with it can be found again. (The page has no tests of its own: these read it.)

const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");
/** the body of a method of a class, up to its closing line */
const method = (file: string, start: string) => {
  const code = front(file);
  const from = code.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  return code.slice(from, code.indexOf("\n  }", from));
};

describe("signing out", () => {
  it("is done the same way by every Sign out", () => {
    for (const file of ["play/pages/account/account.ts", "app/logons/my-logon-users/my-logon-users.ts", "app/logons/user-logins/user-logins.ts"]) {
      expect(front(file), file).toContain("this.landing.signOut()");
      expect(front(file), file).not.toContain("auth.logout()");
    }
  });

  it("lets go of the account and what was kept for it, and loads the app again", () => {
    const done = method("app/logons/logon-landing.ts", "async signOut()");
    for (const step of ["users.leave()", "takeIntent()", "auth.forgetEmail()", "forgetPlayList()", "clearSession()", "auth.logout()", "location.replace(ACCOUNT_PAGE)"]) {
      expect(done, step).toContain(step);
    }
  });

  it("keeps the account without a name: its id is not touched by signing out or leaving", () => {
    for (const [file, start] of [["app/logons/logon-landing.ts", "async signOut()"], ["app/jigsaw/jigsaw-user.service.ts", "  leave(): void"]]) {
      expect(method(file, start), start).not.toMatch(/AnonymousId|anonId|localStorage/);
    }
  });

  it("does not take that account up by itself, only on Continue without logging on and when one is needed", () => {
    const service = "app/jigsaw/jigsaw-user.service.ts";
    expect(method(service, "  load(): Promise")).toContain("const id = storedUserId();");
    expect(method(service, "async resumeAnonymous()")).toContain("this.choose(await this.read(mine))");
    expect(method(service, "private async becomeAnonymous()")).toContain("storedAnonymousId()");
    expect(front("play/pages/account/account.html")).toContain('(click)="goOnWithout()"');
    expect(method("play/pages/account/account.ts", "async goOnWithout()")).toContain("users.resumeAnonymous()");
  });

  it("keeps the way back when somebody signed in is sent on from a sign-in page", () => {
    expect(front("app/logons/auth.guard.ts")).toContain("LogonReturn.query(LogonReturn.read(route.queryParams))");
  });
});
