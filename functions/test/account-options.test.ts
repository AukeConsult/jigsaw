import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..", "..", "frontend", "src", "app", "logons");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");

describe("the box of a sign-in with no account playing", () => {
  const html = source("my-logon-users/my-logon-users.html");
  const behind = html.slice(html.indexOf("@if (others()) {"));

  it("keeps the code and one account more behind Other account options", () => {
    expect(html).toContain("logons.myUsers.otherOptions");
    expect(html.indexOf("<app-use-code")).toBeGreaterThan(html.indexOf("@if (others()) {"));
    expect(behind).toContain('[ngTemplateOutlet]="newAccount"');
  });

  it("has Make a new account in view when the sign-in has no account", () => {
    expect(html).toContain('@if (!auth.linked().length) {\n        <div class="mb-3"><ng-container [ngTemplateOutlet]="newAccount" /></div>');
  });

  it("opens by itself for a code that waits or was turned down", () => {
    const component = source("my-logon-users/my-logon-users.ts");
    expect(component).toContain("if (!this.landing.held() && !this.landing.codeError()) return;");
    expect(component).toContain("this.others.set(true);");
    expect(component).toContain("this.codeShown.set(true);");
  });
});
