import { Injectable, signal } from '@angular/core';
import { isBoolean, preferenceSignal } from '../app/core/preferences';

/** The switches of the home page that the menu of the helper has: the preferences of the page. */
export type ListToggle = 'homePrefs';

/**
 * **What the home page shows**: whether the list shows only the pictures the user has ticked as favorites, or solved, or starred, or only what is followed, or only the packages (icons on the top of the page; the filter of the search). Kept on the device (rule 12 of `CLAUDE.md`).
 */
@Injectable({ providedIn: 'root' })
export class ListView {
  /** only the favorites of the user are listed (off to begin with) */
  readonly favorites = preferenceSignal('play.listFavorites', false, isBoolean);
  /** only the pictures the user has solved are listed (off to begin with) */
  readonly solved = preferenceSignal('play.listSolved', false, isBoolean);
  /** only the pictures that have been played in two rounds or more, the ones with the star, are listed (off to begin with) */
  readonly starred = preferenceSignal('play.listStarred', false, isBoolean);
  /** only what the user follows is listed: pictures and packages (off to begin with) */
  readonly followed = preferenceSignal('play.listFollowed', false, isBoolean);
  /** only the packages are listed (off to begin with) */
  readonly packages = preferenceSignal('play.listPackages', false, isBoolean);
  /** the panel with the preferences of the home page is open (it covers the page, so it is not kept) */
  readonly prefs = signal(false);
}
