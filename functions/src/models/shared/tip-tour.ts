// The tips of the app: a short tour of each page, one tip at a time, in a strip on top of the screen. This file is the rules and the plain data (the English words are the fallback of the texts of every language,
// `play.json`, group `tips`, under the id of the tip); the page only draws it.

/** One tip: what it says (in English, the fallback), its icon (the logo of the app instead, for the home button) and, when it points at something on the screen, the name of that thing (`data-tip` on the element). A tip with no target is only words. */
export interface TipStep {
  readonly english: string;
  readonly icon: string;
  /** the element it points at (`data-tip="..."`); the tip is left out of the tour when that element is not on the screen */
  readonly target?: string;
}

/** Every tip, by its id (the key of its words in the texts of every language: `play.tips.<id>`). */
export const TIP_STEPS = {
  home: { icon: 'bi-house', target: 'home', english: 'This is the home button. It takes you back to the pictures from any page.' },
  menu: { icon: 'bi-list', target: 'menu', english: 'This is the menu. Drag it to any edge of the window to dock it there.' },
  adjust: { icon: 'bi-palette', target: 'adjust', english: 'Look has the theme, the size of the text, the language and what the home page shows.' },
  rounds: { icon: 'bi-clock-history', target: 'rounds', english: 'Games shows the public games of everybody. Open a game to look at it, or take a challenge.' },
  challenge: { icon: 'bi-trophy', english: 'Press Send challenge on a game: your friend gets a link, plays the same pieces and you compare times.' },
  pictureVisibility: { icon: 'bi-eye', english: 'A new picture is private to begin with: only you find it in the lists. Share it with a link, or choose Public so others can find it.' },
  roundVisibility: { icon: 'bi-eye', english: 'Each game is public or private. Anyone who has the link of a challenge can still see it.' },
  anonymous: { icon: 'bi-person-badge', english: 'You can play without an account. What you make without one is removed after 30 days, so make an account to keep it and to share.' },
  lockAccount: { icon: 'bi-lock', target: 'lock', english: 'A guest account is open to anyone. Press Add a password to this account to sign in with Google or e-mail, so that only you can use it.' },
  takePhoto: { icon: 'bi-camera', target: 'photo', english: 'Take a photo opens the camera at once and makes a picture of what you shoot.' },
  logonIcon: { icon: 'bi-person-circle', target: 'logon', english: 'You can play without an account, but what you make without one is removed after 30 days. Press the person icon to log on or make an account to keep it and to share.' },
  search: { icon: 'bi-search', target: 'search', english: 'Search finds accounts, categories, pictures and packages in one box.' },
  searchBox: { icon: 'bi-search', target: 'search-box', english: 'Write at least two letters. You get accounts, categories, pictures and packages in one list: press one to open it.' },
  help: { icon: 'bi-question-circle', target: 'help', english: 'Help explains this page: what it is for and what you can do on it.' },
  edges: { icon: 'bi-bounding-box', target: 'toggle-edges', english: 'Edges only shows just the corner and edge pieces in the scroller, so you can build the frame first.' },
  card: { icon: 'bi-image', target: 'card', english: 'Press a picture to play it as a puzzle.' },
  quick: { icon: 'bi-heart', target: 'quick', english: 'Show only your favorites, the solved or the starred pictures, what you follow or the packages, choose how big the tiles are, and open the filter with the funnel.' },
  mine: { icon: 'bi-person-lines-fill', target: 'mine', english: 'My page has your pictures, your games and your packages.' },
  add: { icon: 'bi-plus-lg', target: 'add', english: 'Add a picture of your own and make it a puzzle.' },
  startPlaying: { icon: 'bi-play-fill', target: 'start', english: 'Press Start playing to begin a game of this picture.' },
  pictureRounds: { icon: 'bi-clock-history', english: 'Under the picture are the games played of it. Press one to look at it or go on.' },
  pieces: { icon: 'bi-puzzle', target: 'round-pieces', english: 'Choose how many pieces, and how close a piece must be to its place to snap in.' },
  visibility: { icon: 'bi-eye', target: 'round-visibility', english: 'Choose who sees this game: everyone, or only you.' },
  startRound: { icon: 'bi-play-fill', target: 'round-start', english: 'Press Start the game to open the puzzle.' },
  board: { icon: 'bi-grid-3x3-gap', english: 'Drag the pieces from the scroller to the picture. Pieces that fit click together.' },
  helperPicture: { icon: 'bi-image', target: 'toggle-help', english: 'Show the whole picture as a help while you work.' },
  look: { icon: 'bi-palette', target: 'toggle-look', english: 'Change the table, the pieces, the effects and the sound.' },
  details: { icon: 'bi-list-check', target: 'toggle-details', english: 'See the time and how many pieces are in place, and reset or delete the game.' },
  otherList: { icon: 'bi-trophy', target: 'other-list', english: 'These two words switch between the games and the challenges; the open one is marked. Press a game to see its picture.' },
  takeChallenge: { icon: 'bi-trophy', target: 'take-challenge', english: 'Press Take the challenge to play the same pieces and beat their time.' },
  accountShare: { icon: 'bi-share', target: 'account-banner', english: 'This is one account: its pictures, packages and games. Share sends others here.' },
  getPackage: { icon: 'bi-box-seam', english: 'Add the package to your pictures to open and play what is in it.' },
  signIn: { icon: 'bi-person-circle', english: 'Sign in or make an account, so that your pictures and games are kept and can be shared.' },
  theme: { icon: 'bi-palette', english: 'Choose the theme, the size of the text and the font. Every choice is saved as you make it.' },
  tipsSwitch: { icon: 'bi-lightbulb', target: 'tips-switch', english: 'Turn these tips on or off here.' },
  filter: { icon: 'bi-funnel', english: 'Tick what you want to see: categories, sizes, who made the pictures.' },
  file: { icon: 'bi-image', english: 'Choose a picture file or take a photo, then give it a name.' },
  save: { icon: 'bi-check-lg', english: 'Press Save. The picture is kept and you stay on its page.' },
  autosave: { icon: 'bi-check-lg', english: 'Every change is saved by itself. Delete is at the top right.' },
  myList: { icon: 'bi-images', english: 'These are the pictures you made. Press one to change it or to start playing.' },
  myRounds: { icon: 'bi-clock-history', english: 'These are your games. Continue one, look at it, or delete it.' },
  myPackages: { icon: 'bi-box-seam', english: 'These are the packages you have. Press one to open its pictures.' },
  following: { icon: 'bi-bookmark-check', english: 'These are the accounts and pictures you follow. They are on your home page.' },
  many: { icon: 'bi-collection', english: 'Upload many pictures at once. Each becomes a picture with its own name and categories.' },
  publishList: { icon: 'bi-card-list', english: 'This is what you publish. Press one to change it, or make a new one.' },
  publishForm: { icon: 'bi-pencil-square', english: 'Fill in the form and save. The words are translated to every language.' },
  packagePictures: { icon: 'bi-images', english: 'Upload pictures to the package, or move your own pictures into it.' },
  infoMenu: { icon: 'bi-info-circle', english: 'The menu lists every info page: help, about, terms and privacy.' },
  license: { icon: 'bi-patch-check', english: 'The full license is paid once and stays with your account.' },
} as const satisfies Record<string, TipStep>;

export type TipId = keyof typeof TIP_STEPS;

/** The tips every page with a menu starts with (Look, the preferences, is left out of a tour where the menu has no such entry). */
const MENU: readonly TipId[] = ['home', 'adjust', 'help'];

/**
 * The tour of each page, by the name of the page: the names of its help page (`help-pages.ts`), `list` for the home page, `info` for the info pages (they have a menu of their own) and `pictureview` for the welcome of
 * a posted link. **A page with a menu starts with the home button and the menu; a page with none (the welcome of a picture) has only what is on it; a challenge has two addresses, with and without a menu, and what is not on the screen is left out.** **Every page has a tour** (the welcome splash too, with words only).
 */
const TOURS: Readonly<Record<string, readonly TipId[]>> = {
  list: ['home', 'menu', 'adjust', 'help', 'card', 'quick', 'mine', 'add', 'rounds', 'search', 'logonIcon'],
  info: [...MENU, 'infoMenu'],
  pictureview: ['startPlaying'],
  challenge: [...MENU, 'takeChallenge'],
  account: [...MENU, 'anonymous', 'signIn', 'lockAccount'],
  'account/preferences': [...MENU, 'theme', 'tipsSwitch'],
  'account-page': ['home', 'accountShare'],
  license: [...MENU, 'license'],
  prefs: [...MENU, 'filter'],
  picture: [...MENU, 'startPlaying', 'pictureRounds'],
  round: [...MENU, 'pieces', 'visibility', 'startRound'],
  rounds: [...MENU, 'otherList', 'challenge'],
  search: [...MENU, 'searchBox'],
  jigsaw: [...MENU, 'board', 'helperPicture', 'edges', 'look', 'details'],
  package: [...MENU, 'getPackage'],
  post: [...MENU],
  'mine/addpicture': [...MENU, 'takePhoto', 'file', 'pictureVisibility', 'save'],
  'mine/pictures': [...MENU, 'myList', 'takePhoto'],
  'mine/my-packages': [...MENU, 'myPackages'],
  'mine/rounds': [...MENU, 'myRounds', 'roundVisibility', 'challenge'],
  'mine/following': [...MENU, 'following'],
  'mine/picture': [...MENU, 'startPlaying', 'pictureVisibility', 'autosave'],
  'mine/many': [...MENU, 'many'],
  'mine/info': [...MENU, 'publishList'],
  'mine/info/edit': [...MENU, 'publishForm'],
  'mine/offers': [...MENU, 'publishList'],
  'mine/offers/edit': [...MENU, 'publishForm'],
  'mine/packages': [...MENU, 'publishList'],
  'mine/packages/edit': [...MENU, 'publishForm'],
  'mine/packages/pictures': [...MENU, 'packagePictures'],
};

/** Whether the element a tip points at is on the screen now (the page says; the rules do not look at a page). */
export type OnScreen = (target: string) => boolean;

export class TipTours {
  /** the names of the pages that have a tour */
  static readonly PAGES: readonly string[] = Object.keys(TOURS);

  /** the ids of every tip there is */
  static readonly IDS = Object.keys(TIP_STEPS) as readonly TipId[];

  /** whether this page has a tour (a page that is not named has none) */
  static has(page: string | undefined): boolean {
    return !!page && Object.prototype.hasOwnProperty.call(TOURS, page);
  }

  /** the first tip of the tour of this page: the one the person should meet first, so the bar waits for it (what it points at is drawn a little after the page opens) */
  static first(page: string | undefined): TipId | undefined {
    return TipTours.has(page) ? TOURS[page as string][0] : undefined;
  }

  /** the tips of the tour of this page that can be shown now, in order: one that points at something leaves out when that is not on the screen (a visitor has no My page), one that only has words is always there */
  static steps(page: string | undefined, onScreen: OnScreen): readonly TipId[] {
    if (!TipTours.has(page)) return [];
    return TOURS[page as string].filter((id) => {
      const target = (TIP_STEPS[id] as TipStep).target;
      return !target || onScreen(target);
    });
  }

  /** the place of a tip among the ones that can be shown (0 first); a tip that is not among them (what it points at went away) is the first */
  static indexOf(steps: readonly TipId[], current: TipId | undefined): number {
    const at = current ? steps.indexOf(current) : -1;
    return at < 0 ? 0 : at;
  }

  /** the tip after this one; after the last it goes round to the first (the tips stay until they are ticked off, so the tour has no end) */
  static next(steps: readonly TipId[], current: TipId | undefined): TipId | undefined {
    return steps[(TipTours.indexOf(steps, current) + 1) % steps.length];
  }

  /** the tip before this one, or none at the first */
  static previous(steps: readonly TipId[], current: TipId | undefined): TipId | undefined {
    return steps[TipTours.indexOf(steps, current) - 1];
  }

  /**
   * **Whether the tour of this page is on the screen**: always, on every page, until the person ticks the tips off (kept on the device) so that they understand the basics of the app; there is no closing them
   * for a while and no end of the tour. Nothing is shown when the tour has nothing to show.
   */
  static shown(off: boolean, steps: readonly TipId[]): boolean {
    return !off && steps.length > 0;
  }
}
