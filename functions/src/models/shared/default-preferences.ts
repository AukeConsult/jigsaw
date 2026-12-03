// **What a person has who has chosen nothing: every default of the preferences, in this one place.** To change what new users get, change it here. It is plain data under the same names as the fields of the account
// (`jigsaw-user.ts`), so it can later be a document in the database that is read in its place.

import type { UserSettings } from './jigsaw-user';
import { seasonOf } from './season';

/** the preferences there is a default for: the choices of the preferences page that are kept with the account */
export type Preferences = Required<Pick<UserSettings, 'playLook' | 'textLook' | 'tileSize' | 'tileDetails' | 'menuPlace' | 'showOngoing' | 'pictureEffects'>>;

export const DEFAULT_PREFERENCES: Preferences = {
  /** the play area (`PlayLooks`): the theme (the season's, at the time the app is opened), whether a click into place is heard, how the pieces look, the effects that are on, and the sound */
  playLook: { table: seasonOf(new Date()), sound: true, pieces: 'classic', effects: ['bounce', 'flash', 'halfway', 'confetti'], soundStyle: 'chime' },
  /** the text of the app (`TextLooks`) */
  textLook: { size: 'normal', font: 'playful' },
  /** how big the picture tiles are (`PartSizes`) */
  tileSize: 'medium',
  /** how much the picture tiles tell (`TileDetailLevels`) */
  tileDetails: 'details',
  /** where the menu is until it is moved or chosen (`MenuPlaces`) */
  menuPlace: 'left',
  /** the rounds that are going are on the top of the home page */
  showOngoing: true,
  /** pictures have their effects */
  pictureEffects: true,
};
