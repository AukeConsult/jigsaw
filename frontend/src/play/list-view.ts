import { Injectable, inject, signal } from '@angular/core';
import { isBoolean, preferenceSignal } from '../app/core/preferences';
import { JigsawUserService } from '../app/jigsaw/jigsaw-user.service';
import { accountChoice } from '../app/jigsaw/kept-with-account';
import { DEFAULT_PREFERENCES } from '../app/models/shared/default-preferences';

/** The switches of the home page that the menu of the helper has: the preferences of the page. */
export type ListToggle = 'homePrefs';

/**
 * **What the home page shows**: the band of the rounds that are going on the top of the list (`app-my-rounds`; a switch of the preferences) and whether the list shows only the pictures the user has
 * ticked as favorites (an icon on the top of the page, `app-favorites-switch`; the filter `favorites` of the search). Kept on the device (rule 12 of `CLAUDE.md`); the switch of the rounds with the account too.
 */
@Injectable({ providedIn: 'root' })
export class ListView {
  private readonly users = inject(JigsawUserService);

  /** the rounds that are going are on the top of the list (`DEFAULT_PREFERENCES` says whether to begin with) */
  readonly ongoing = accountChoice<boolean>(this.users, { key: 'play.listOngoing', fallback: DEFAULT_PREFERENCES.showOngoing, valid: isBoolean, theirs: (account) => account.showOngoing, save: (showOngoing) => this.users.keep({ showOngoing }) });
  /** only the favorites of the user are listed (off to begin with) */
  readonly favorites = preferenceSignal('play.listFavorites', false, isBoolean);
  /** only the pictures the user has solved are listed (off to begin with) */
  readonly solved = preferenceSignal('play.listSolved', false, isBoolean);
  /** only the pictures that have been played in two rounds or more, the ones with the star, are listed (off to begin with) */
  readonly starred = preferenceSignal('play.listStarred', false, isBoolean);
  /** the panel with the preferences of the home page is open (it covers the page, so it is not kept) */
  readonly prefs = signal(false);
}
