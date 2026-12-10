/**
 * **The browser of another app** (decided 2026-12-10): a link that is opened from Messenger, Facebook, Instagram, TikTok and the like opens in that app's own small browser, not in the one the person uses. Google
 * refuses to sign in there ("disallowed_useragent"), and what is kept on the device is not the browser's, so the person cannot log on to take a challenge or to play with an account. **The pages that a posted link
 * leads to, and the sign-in page, say so and offer the device's own browser** (`app-browser-notice`); this class knows from the user agent that it is one.
 */
export class SocialBrowsers {
  /** the marks these apps put in the user agent of their browser (Facebook and Messenger: `FBAN`, `FBAV`, `FB_IAB`; the others by name) */
  private static readonly MARKS = /\b(FBAN|FBAV|FB_IAB|FBIOS|FBSS|Instagram|Snapchat|MicroMessenger|BytedanceWebview|musical_ly|TikTok|LinkedInApp|Pinterest|KAKAOTALK)\b|\bLine\//i;

  static is(userAgent: string): boolean {
    return SocialBrowsers.MARKS.test(userAgent);
  }
}
