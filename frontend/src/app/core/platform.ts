import { SocialBrowsers } from '../models/shared/social-browser';

/** The kind of device the web app is open on, as far as installing it goes. */
export type Platform = 'android' | 'ios' | 'windows' | 'other';

/** Which device a browser is on, from its user agent (`touchPoints`: an iPad in desktop mode says it is a Mac, but it has a touch screen). */
export function platformOf(userAgent: string, touchPoints = 0): Platform {
  if (/android/i.test(userAgent)) return 'android';
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return 'ios';
  if (/windows/i.test(userAgent)) return 'windows';
  return 'other';
}

interface AppHost {
  Capacitor?: { isNativePlatform?: () => boolean };
  chrome?: { webview?: unknown };
}

/**
 * How a photo is taken on this device: `field`, a file field with `capture`, which opens the camera app of a phone or tablet (also in the Android and iPhone apps); `live`, the camera shown in a window of the
 * page (`app-camera-capture`: a computer, also in the Windows app, where such a field only opens the files); nothing when the browser can show no camera.
 */
export function cameraWay(_win: Window = window): 'field' | 'live' | null {
  // TODO: Take a photo is switched off (see TODO.md). To bring it back, give the lines below again in place of `return null`, and the camera permissions of the native apps.
  // const platform = platformOf(_win.navigator.userAgent, _win.navigator.maxTouchPoints);
  // if (platform === 'android' || platform === 'ios') return 'field';
  // return typeof _win.navigator.mediaDevices?.getUserMedia === 'function' ? 'live' : null;
  return null;
}

/** The web app runs inside one of the native apps (the Android or iPhone app, any Android web view, the Windows app): a web view of theirs, which does not do all that a browser does. */
export function isInWrapper(win: Window = window): boolean {
  const host = win as unknown as AppHost;
  return isNative(win) || !!host.chrome?.webview || /; wv\)/.test(win.navigator.userAgent);
}

/** The page is open in the browser of another app (Messenger, Facebook, Instagram, …), where Google does not sign in (`SocialBrowsers`). */
export function isSocialBrowser(win: Window = window): boolean {
  return SocialBrowsers.is(win.navigator.userAgent);
}

/**
 * Opens an address of this site in the browser itself, out of the installed app or the browser of another app (a sign-in that their window cannot do works there): on Android an intent asks for Chrome, or, from
 * the browser of another app, for the browser the person has chosen on the device (no package: Android picks the default, or asks); elsewhere it is a new tab (an iPhone has no way to be sent: the page says
 * how, `app-browser-notice`). The browser and the installed app share what is kept on the device, so the app is signed in when the person comes back to it.
 */
export function openInBrowser(path: string, win: Window = window): void {
  const url = new URL(path, win.location.origin);
  if (isAndroid(win)) {
    const target = isSocialBrowser(win) ? 'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE' : 'package=com.android.chrome';
    win.location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.slice(0, -1)};${target};S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
  } else win.open(url.href, '_blank');
}

/** The web app runs in the Android or the iPhone app (Capacitor): the phone's own features, such as its Google account picker, are there to use through plugins. */
export function isNative(win: Window = window): boolean {
  return !!(win as unknown as AppHost).Capacitor?.isNativePlatform?.();
}

/** The browser is on an Android device, also one that says otherwise in its user agent (a tablet in desktop mode): the browser itself tells the platform when it can. Used to open Chrome by an intent. */
export function isAndroid(win: Window = window): boolean {
  const hints = (win.navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return hints?.platform === 'Android' || platformOf(win.navigator.userAgent, win.navigator.maxTouchPoints) === 'android';
}

/** How the page is shown: `browser` in a tab, and another mode (`standalone`, `minimal-ui`, `window-controls-overlay`, `fullscreen`) in an installed app; `unknown` where the browser cannot say. */
export function displayMode(win: Window = window): string {
  for (const mode of ['browser', 'standalone', 'minimal-ui', 'window-controls-overlay', 'fullscreen']) if (win.matchMedia?.(`(display-mode: ${mode})`).matches) return mode;
  return 'unknown';
}

/** The page runs as an installed app (put on the home screen, or installed from the browser), not in a browser tab: whatever is not `browser` (a puzzle shown full screen counts too, which no sign-in is made in). */
export function isInstalled(win: Window = window): boolean {
  const mode = displayMode(win);
  return (win.navigator as Navigator & { standalone?: boolean }).standalone === true || (mode !== 'browser' && mode !== 'unknown');
}

/**
 * The web app is already running as an app: the Android app (Capacitor, or any Android web view), the Windows app (WebView2), or a web app put on the home screen or
 * installed from the browser (standalone). Then there is nothing to install, so the install page and its hint have nothing to offer.
 */
export function isInApp(win: Window = window): boolean {
  return isInWrapper(win) || isInstalled(win);
}
