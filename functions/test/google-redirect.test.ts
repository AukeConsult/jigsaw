import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// In an installed app the Google window is another browsing context and cannot hand its result back ("missing initial state"): there the app's own window goes to Google and back. (The page has no tests of its own: these read it.)

const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src/app", file), "utf8").replace(/\r\n/g, "\n");

describe("signing in with Google", () => {
  it("is a window of its own in a browser tab, and Google's account sheet in an installed app", () => {
    const code = front("logons/auth.service.ts");
    const from = code.indexOf("async signInWithGoogle()");
    const body = code.slice(from, code.indexOf("\n  }\n", from));
    expect(body).toContain("if (environment.googleClientId && (installed || isAndroid()))");
    expect(body.indexOf("googleIdToken(environment.googleClientId)")).toBeLessThan(body.indexOf("signInWithPopup(auth, provider)"));
    expect(body).toContain("if (installed || !(err instanceof SheetUnavailable)) throw err;");
    expect(body).toContain("signInWithCredential(auth,");
    expect(front("core/platform.ts")).toContain("return isNative(win) || !!host.chrome?.webview");
    // a tablet that asks for the desktop version of sites does not say it is Android: the browser's own hint is read
    expect(front("core/platform.ts")).toContain("userAgentData");
    // installed is whatever is not a browser tab, and the Info page says how it is shown
    expect(front("core/platform.ts")).toContain("(mode !== 'browser' && mode !== 'unknown')");
    expect(readFileSync(join(__dirname, "../../frontend/src/play/pages/info/info-frame.ts"), "utf8")).toContain("displayMode()");
  });

  it("has no sign-in through Firebase's own page in an installed app: it ends on a page the app cannot get back from", () => {
    expect(front("logons/auth.service.ts")).not.toMatch(/signInWithRedirect|getRedirectResult/);
    expect(front("app.ts")).not.toContain("completeRedirect");
  });

  it("tells why the account sheet is not available and offers the browser, where the sign-in works", () => {
    expect(front("logons/google-sheet.ts")).toContain("readonly code = 'sheet-unavailable'");
    expect(front("logons/auth-errors.ts")).toContain("'sheet-unavailable'");
    expect(front("logons/login/login.ts")).toContain("this.browser.set(err instanceof SheetUnavailable)");
    expect(front("logons/login/login.html")).toContain("openInBrowser()");
    expect(front("core/platform.ts")).toContain("package=com.android.chrome");
  });
});

describe("signing in with Google in the Android and iPhone apps", () => {
  it("uses the phone's own Google account picker: the web view is refused by Google", () => {
    const code = front("logons/auth.service.ts");
    const from = code.indexOf("async signInWithGoogle()");
    const body = code.slice(from, code.indexOf("\n  }\n", from));
    expect(body.indexOf("if (isNative())")).toBeGreaterThan(-1);
    expect(body.indexOf("if (isNative())")).toBeLessThan(body.indexOf("signInWithPopup"));
    expect(body.indexOf("if (isNative())")).toBeLessThan(body.indexOf("isInstalled()"));
    expect(code).toContain("FirebaseAuthentication.signInWithGoogle()");
    expect(code).toContain("signInWithCredential(auth, GoogleAuthProvider.credential(idToken");
  });

  it("is set up so that only the web session holds the login, and the plugin is built into the Android app", () => {
    const root = join(__dirname, "../..");
    const config = JSON.parse(readFileSync(join(root, "frontend/capacitor.config.json"), "utf8")) as { plugins: { FirebaseAuthentication: { skipNativeAuth: boolean; providers: string[] } } };
    expect(config.plugins.FirebaseAuthentication).toEqual({ skipNativeAuth: true, providers: ["google.com"] });
    expect(readFileSync(join(root, "client-wrappers/android/app/capacitor.build.gradle"), "utf8")).toContain(":capacitor-firebase-authentication");
  });

  it("does not show an error when the person closes the picker", () => {
    expect(front("logons/auth-errors.ts")).toContain("'SIGN_IN_CANCELED'");
  });
});

describe("signing in with Google's own account sheet in an installed app", () => {
  it("asks for the Web client of the Firebase project, and closing the sheet is no error", () => {
    expect(front("../environments/environment.ts")).toContain("googleClientId: '757442652591-");
    expect(front("../environments/environment.development.ts")).toContain("googleClientId: ''");
    const sheet = front("logons/google-sheet.ts");
    expect(sheet).toContain("readonly code = 'SIGN_IN_CANCELED'");
    expect(sheet).toContain("use_fedcm_for_prompt: true");
  });
});
