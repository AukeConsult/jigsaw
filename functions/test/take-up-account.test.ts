import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { LinkedUser, LogonAccounts } from "../src/models/shared/logon";

const src = join(__dirname, "..", "..", "frontend", "src", "app");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");
const account = (id: string): LinkedUser => ({ id, name: id, username: id });

describe("back and still signed in", () => {
  it("takes up the only account of the sign-in when no account with a name is acting", () => {
    expect(LogonAccounts.toTakeUp([account("a")], null)).toBe("a");
    expect(LogonAccounts.toTakeUp([account("a")], { anonymous: true })).toBe("a");
  });

  it("leaves an account with a name as it is, and chooses nothing when there is none or something to choose", () => {
    expect(LogonAccounts.toTakeUp([account("a")], { anonymous: false })).toBeNull();
    expect(LogonAccounts.toTakeUp([], null)).toBeNull();
    expect(LogonAccounts.toTakeUp([account("a"), account("b")], null)).toBeNull();
  });

  it("is done when the app is opened and when somebody signed in presses Log in, not in a tab that follows another", () => {
    const service = source("jigsaw/jigsaw-user.service.ts");
    expect(service).toContain("const follows = followsAnotherTab();");
    expect(service).toContain("if (!follows) await this.takeUpSignInAccount();");
    const guard = source("logons/auth.guard.ts");
    expect(guard).toContain("if (!route.queryParams['notice']) {");
    expect(guard.indexOf("await users.load();")).toBeLessThan(guard.indexOf("await users.takeUpSignInAccount();"));
    const stored = source("core/stored-user.ts");
    expect(stored.indexOf("writeSession(FOLLOWS_KEY, true);")).toBeGreaterThan(stored.indexOf("onAccountChangedElsewhere"));
  });
});
