import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { isBoolean, readPreference, writePreference } from '../app/core/preferences';
import { readSession, writeSession } from '../app/core/session-storage';
import { WelcomeSplash } from '../app/models/shared/welcome-splash';

// The welcome splash (`/play/splash`): the guard that leads to it, and what is kept when it is shown (the rule is `WelcomeSplash`).

/** this device has had the splash: the next time it welcomes back */
const SEEN_KEY = 'play.welcomeSeen';
/** when the splash was shown in this session (milliseconds since 1970) */
const SHOWN_AT_KEY = 'play.welcomeShownAt';
const isTime = (value: unknown): value is number | null => value === null || typeof value === 'number';

/** the same, kept here too, so a storage that refuses can not send a person round and round */
let shownNow: number | null = null;

/**
 * **On the way to the home page**: when the splash has not been shown in this session, or a day has passed since it was (`WelcomeSplash.isDue`), it opens instead. Decided before a page opens, so the home page is never seen
 * first. A posted link is not led there: it shows what it is of, and the welcome comes when the person goes to the home page.
 */
export const welcomeGuard: CanActivateFn = () => (WelcomeSplash.isDue(shownNow ?? readSession<number | null>(SHOWN_AT_KEY, null, isTime), Date.now()) ? inject(Router).createUrlTree(['/play/splash']) : true);

/** The splash is on the screen: kept for the session, and that the device has had it. Whether it had it before. */
export function welcomeShown(): boolean {
  const before = readPreference(SEEN_KEY, false, isBoolean);
  shownNow = Date.now();
  writeSession(SHOWN_AT_KEY, shownNow);
  writePreference(SEEN_KEY, true);
  return before;
}
