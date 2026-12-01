import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { WelcomeSplash } from "../src/models";

// The welcome splash: once in a session, and a session's showing counts for a day; a device that has seen it is welcomed back.

describe("the welcome splash", () => {
  const frontend = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", "src", file), "utf8");

  it("is due when it has not been shown in the session, and again after a day", () => {
    const now = 1_800_000_000_000;
    expect(WelcomeSplash.TTL_MS).toBe(5 * 60 * 1000); // for a test, for now: a day again afterwards (TODO.md)
    expect(WelcomeSplash.isDue(null, now)).toBe(true);
    expect(WelcomeSplash.isDue(now, now)).toBe(false);
    expect(WelcomeSplash.isDue(now - WelcomeSplash.TTL_MS + 1, now)).toBe(false);
    expect(WelcomeSplash.isDue(now - WelcomeSplash.TTL_MS, now)).toBe(true);
  });

  it("is decided by what the session has, and nothing of it is kept with an account", () => {
    const guard = frontend("play/welcome-splash.ts");
    expect(guard).toContain("writeSession(SHOWN_AT_KEY, shownNow)");
    expect(guard).not.toContain("JigsawUserService");
  });

  it("welcomes back a device that has had it before", () => {
    expect(frontend("play/welcome-splash.ts")).toContain("writePreference(SEEN_KEY, true)");
    expect(frontend("play/pages/splash/splash.ts")).toContain('<app-welcome [back]="back" />');
    expect(frontend("app/jigsaw/welcome/welcome.html")).toContain("jigsawHome.welcomeBack");
  });

  it("is a page of its own with no menu, led to on the way to the home page", () => {
    const routes = frontend("play/play.routes.ts");
    expect(routes).toContain("{ path: 'splash', component: PlaySplash, title: 'Welcome', data: { menu: nullMenu } }");
    expect(routes).toContain("{ path: 'list', component: PlayList, title: 'Pictures', canActivate: [welcomeGuard]");
    expect(frontend("app/app.routes.ts")).not.toContain("play/splash"); // `/` goes to the home page, which leads on
  });
});
