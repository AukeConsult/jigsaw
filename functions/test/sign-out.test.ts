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
    for (const file of ["play/pages/account/account.ts", "app/logons/my-logon-users/my-logon-users.ts"]) {
      expect(front(file), file).toContain("this.landing.signOut()");
      expect(front(file), file).not.toContain("auth.logout()");
    }
  });

  it("lets go of the account and what was kept for it, and loads the app again", () => {
    const done = method("app/logons/logon-landing.ts", "async signOut()");
    for (const step of ["users.leave()", "users.resumeAnonymous()", "takeIntent()", "auth.forgetEmail()", "forgetPlayList()", "clearSession()", "auth.logout()", "location.replace(ACCOUNT_PAGE)"]) {
      expect(done, step).toContain(step);
    }
  });

  it("keeps the account without a name: its id is not touched by signing out or leaving", () => {
    for (const [file, start] of [["app/logons/logon-landing.ts", "async signOut()"], ["app/jigsaw/jigsaw-user.service.ts", "  leave(): void"]]) {
      expect(method(file, start), start).not.toMatch(/AnonymousId|anonId|localStorage/);
    }
  });

  it("falls back to that account when somebody signs out (none is made for it), and does not take it up by itself otherwise: only on Continue anonymously and when one is needed", () => {
    const out = method("app/logons/logon-landing.ts", "async signOut()");
    expect(out.indexOf("users.leave()")).toBeLessThan(out.indexOf("users.resumeAnonymous()"));
    expect(out.indexOf("users.resumeAnonymous()")).toBeLessThan(out.indexOf("auth.logout()"));
    const service = "app/jigsaw/jigsaw-user.service.ts";
    expect(method(service, "private async readStored()")).toContain("const id = storedUserId();");
    expect(method(service, "async resumeAnonymous()")).toContain("this.choose(await this.read(mine))");
    expect(method(service, "private async becomeAnonymous()")).toContain("storedAnonymousId()");
    // the account page asks the question every page asks (Log on, Create an account, Cancel: it has no Continue anonymously any more, the account is made when one is needed); a guest account chosen there takes the account up
    expect(front("play/pages/account/account.html")).toContain('<play-have-account [bringIntoView]="false" [mayContinue]="false" [mayCancel]="true" (cancelled)="cancel()" (continued)="continued()" (account)="toLogin($event)" />');
    expect(method("play/pages/account/account.ts", "protected async continued()")).toContain("users.resumeAnonymous()");
  });

  it("asks the same question on the account page as everywhere, with nothing of its own beside it", () => {
    const page = front("play/pages/account/account.html") + front("play/pages/account/account.ts");
    // what the question took the place of: a name form of the page, Make my own account, the card Make your account, Continue without logging on, the box Log in and the two parts "Been here before?" and "New here?"
    for (const gone of ["startNow", "sameUsers", "goOnWithout", "play-name-account", "makeMine", "noLogon", "play-first-name", "beenBefore", "newHere", "returning"]) expect(page, gone).not.toContain(gone);
    expect(front("app/logons/my-logon-users/my-logon-users.html")).not.toContain('routerLink="/login"');
  });

  it("keeps the way back when somebody signed in is sent on from a sign-in page", () => {
    expect(front("app/logons/auth.guard.ts")).toContain("LogonReturn.query(LogonReturn.read(route.queryParams))");
  });
});
