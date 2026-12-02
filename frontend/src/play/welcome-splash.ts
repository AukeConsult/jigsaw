import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { isBoolean, readPreference, writePreference } from '../app/core/preferences';
import { WelcomeSplash } from '../app/models/shared/welcome-splash';

// The welcome splash (`/play/splash`): the guard that leads to it, and what is kept when it is shown (the rule is `WelcomeSplash`).

/** this device has had the splash: the next time it welcomes back */
const SEEN_KEY = 'play.welcomeSeen';
/** when the splash was last shown on this device (milliseconds since 1970; kept on the device, so a new tab or a new start does not show it again within 24 hours) */
const SHOWN_AT_KEY = 'play.welcomeShownAt';
const isTime = (value: unknown): value is number | null => value === null || typeof value === 'number';

/** the same, kept here too, so a storage that refuses can not send a person round and round */
let shownNow: number | null = null;

/**
 * **On the way to the home page**: when the splash has not been shown on this device, or 24 hours have passed since it was (`WelcomeSplash.isDue`), it opens instead. Decided before a page opens, so the home page is never seen
 * first. A posted link is not led there: it shows what it is of, and the welcome comes when the person goes to the home page.
 */
export const welcomeGuard: CanActivateFn = () => (WelcomeSplash.isDue(shownNow ?? readPreference<number | null>(SHOWN_AT_KEY, null, isTime), Date.now()) ? inject(Router).createUrlTree(['/play/splash']) : true);

/** The splash is on the screen: when it was shown is kept on the device (nothing with an account), and that the device has had it. Whether it had it before. */
export function welcomeShown(): boolean {
  const before = readPreference(SEEN_KEY, false, isBoolean);
  shownNow = Date.now();
  writePreference(SHOWN_AT_KEY, shownNow);
  writePreference(SEEN_KEY, true);
  return before;
}
