import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { WelcomeSplash } from "../src/models";

// The welcome splash: once every 24 hours on a device; a device that has seen it is welcomed back.

describe("the welcome splash", () => {
  const frontend = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", "src", file), "utf8");

  it("is due when it has not been shown on the device, and again after 24 hours", () => {
    const now = 1_800_000_000_000;
    expect(WelcomeSplash.TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(WelcomeSplash.isDue(null, now)).toBe(true);
    expect(WelcomeSplash.isDue(now, now)).toBe(false);
    expect(WelcomeSplash.isDue(now - WelcomeSplash.TTL_MS + 1, now)).toBe(false);
    expect(WelcomeSplash.isDue(now - WelcomeSplash.TTL_MS, now)).toBe(true);
  });

  it("is decided by what the device has (not the session: a new tab does not show it again within 24 hours), and nothing of it is kept with an account", () => {
    const guard = frontend("play/welcome-splash.ts");
    expect(guard).toContain("writePreference(SHOWN_AT_KEY, shownNow)");
    expect(guard).toContain("readPreference<number | null>(SHOWN_AT_KEY, null, isTime)");
    expect(guard).not.toMatch(/Session/);
    expect(guard).not.toContain("JigsawUserService");
  });

  it("welcomes back a device that has had it before", () => {
    expect(frontend("play/welcome-splash.ts")).toContain("writePreference(SEEN_KEY, true)");
    expect(frontend("play/pages/splash/splash.ts")).toContain('<app-welcome [back]="back" />');
    expect(frontend("app/jigsaw/welcome/welcome.html")).toContain("jigsawHome.welcomeBack");
  });

  it("is a page of its own with no menu, led to on the way to the home page", () => {
    const routes = frontend("play/play.routes.ts");
    expect(routes).toContain("{ path: 'splash', component: PlaySplash, title: 'Welcome', data: { menu: nullMenu, tips: 'splash' } }");
    expect(routes).toContain("{ path: 'list', component: PlayList, title: 'Pictures', canActivate: [welcomeGuard]");
    expect(frontend("app/app.routes.ts")).not.toContain("play/splash"); // `/` goes to the home page, which leads on
  });
});
