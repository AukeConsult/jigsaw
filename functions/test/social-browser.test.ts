import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { SocialBrowsers } from "../src/models/shared/social-browser";

const src = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");

describe("a link opened from another app", () => {
  it("knows the browser of Messenger, Facebook, Instagram and the like from the user agent", () => {
    const messengerAndroid = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36 [FB_IAB/MESSENGER;FBAV/460.0.0.35.108;]";
    const facebookIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0;FBDV/iPhone15,2]";
    const instagram = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.20.113";
    expect(SocialBrowsers.is(messengerAndroid)).toBe(true);
    expect(SocialBrowsers.is(facebookIos)).toBe(true);
    expect(SocialBrowsers.is(instagram)).toBe(true);
    expect(SocialBrowsers.is("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36 Line/14.0.0")).toBe(true);
  });

  it("is not a mistake for the ordinary browsers", () => {
    expect(SocialBrowsers.is("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36")).toBe(false);
    expect(SocialBrowsers.is("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(SocialBrowsers.is("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36 Edg/126.0")).toBe(false);
  });

  it("is told on the pages a posted link leads to and on the sign-in page, which offer the device's own browser", () => {
    for (const file of ["play/pages/challenge/challenge.html", "play/pages/picture-view/picture-view.html", "app/logons/login/login.html"]) expect(source(file), file).toContain("<app-browser-notice />");
    const notice = source("app/jigsaw/browser-notice/browser-notice.ts");
    expect(notice).toContain("isSocialBrowser()");
    expect(notice).toContain("openInBrowser(this.router.url)");
    const platform = source("app/core/platform.ts");
    expect(platform).toContain("SocialBrowsers.is(win.navigator.userAgent)");
    // from the browser of another app on Android the intent names no package: the browser the person has chosen opens
    expect(platform).toContain("isSocialBrowser(win) ? 'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE' : 'package=com.android.chrome'");
  });
});
