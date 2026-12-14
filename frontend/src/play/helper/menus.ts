import { PICTURES_ICON, PICTURE_ICON } from '../../app/jigsaw/picture-icon';
import { ROUND_ICON, STATUS_ICON } from '../../app/jigsaw/round-icon';
import { ListToggle } from '../list-view';
import { PuzzelToggle } from '../puzzel-view';
import { cameraWay, isInApp } from '../../app/core/platform';

/**
 * One entry of the menu of the helper: an icon, the words, and either the page a press goes to (a plain link: the pages are routes) or, with `toggle`, a switch of the page that is open (on or off: `PuzzelView`). The words are a key of the texts of the app with its English.
 */
export interface PlayMenuItem {
  readonly icon: string;
  /** the page a press goes to (an entry that is a switch has none) */
  readonly route?: string;
  /** words that are shown as they are, not translated (the alias of an account), in place of `key` */
  readonly text?: string;
  /** the press says the page that is open as the place to come back to (`?next=`): Logon, which leads straight back here once the person is logged on, with no stop on the account page */
  readonly comeBack?: boolean;
  /** the press takes the place of the page that is open in the history of the browser, instead of coming after it */
  readonly replace?: boolean;
  /** the entry is a switch of the page that is open (the puzzle, or the home page), not a link */
  readonly toggle?: PuzzelToggle | ListToggle;
  /** the entry is there only when the puzzle was opened from everybody's rounds (`PuzzelView.fromRounds`) */
  readonly fromRounds?: boolean;
  /** the entry is not there on another player's round, which can only be looked at (`PuzzelView.viewOnly`) */
  readonly ownRound?: boolean;
  /** the entry is not there while the page it leads to is the one that is open (the user menu: Packages, Pictures and Rounds, one of which is always the page the person is on, and Add picture) */
  readonly hideWhenOpen?: boolean;
  /** the entry can carry a dot on its icon that says something about the app is on: `filter`, that the filter of the list has choices set */
  readonly mark?: 'filter';
  /** the entry shows its icon only, no words (they are still its title, and what a screen reader says) */
  readonly iconOnly?: boolean;
  readonly key?: string;
  readonly english?: string;
  /** the entry is the choice of the language (the flag and name of the language in use, and the list one step down): it has no icon or words of its own */
  readonly language?: boolean;
  /** the entry is the name of the app, the logo with "Karin's jigsaw", instead of an icon and words */
  readonly brand?: boolean;
  /** the entry is the help of the page that is open: it leads to that page's own help (`withHelp`) */
  readonly help?: boolean;
  /** the entry is Back, a button: to the page the person came from (`backFromPage`) */
  readonly back?: boolean;
  /** the entry is a button that takes a photo: it opens the camera at once (`PhotoShot`) */
  readonly photo?: boolean;
  /** the entry is a button that turns the tips on again and begins their tour (`Tips.review`) */
  readonly showTips?: boolean;
  /** the entry is the Share button, for the app itself: the address of the site, not of the page that is open */
  readonly share?: boolean;
  /** the name the tips know the entry by (`data-tip` on it), when a tip points at it: a switch, the name of the app and Help have one without it (`Helper.tipOf`) */
  readonly tip?: string;
}

/**
 * **The menu of a route**: every route of the app carries a page and the menu that goes with it (`data.menu` of the route), and the helper shows that menu inside its button. It is given who plays (nothing: nobody is logged on) and
 * says the menu for that case, or none (the helper is not shown then).
 */
export type PlayMenu = (user: { readonly username: string; readonly anonymous?: boolean } | null, may: MenuMay) => readonly PlayMenuItem[] | null;

/** What the user may, besides what the menu knows from who plays: open the page of the levels of the accounts (an admin does, and every account that plays while there is no admin), and publish (a publisher or an admin). */
export interface MenuMay {
  readonly levels: boolean;
  /** the user is a publisher or an admin: the user menu has the entry Publish */
  readonly publish: boolean;
  /** the user is an admin: the menu Publish also has Blog posts and Offers */
  readonly admin: boolean;
  /** the account is verified (locked): only such an account can have packages, so the user menu has My packages for it alone */
  readonly packages: boolean;
  /** what the account whose page is open has on it (`/play/<alias>/…`): an entry with nothing behind it is left out */
  readonly owner?: { readonly pictures: boolean; readonly packages: boolean; readonly games: boolean };
  /** the alias of the account whose link the person came in by (`UserLink`), if any: the main menu leads back there */
  readonly from?: string;
}

// **A menu is kept small**: it takes room from the page, so it has what is used where it is shown, six entries or so besides the name of the app. What is chosen once (the language, what the home page shows) is a preference. **The
// last entry of every menu is Help** (on the home page and the pages of one account it is Info, to the help; **the language, where a menu has it, is at the very bottom**, and the home page has the person icon after it) (the info pages have their own menu, of their pages), **or the second last, where the account follows it** (the user's own menu); the account menu ends with My stuff and the language. Adding a picture and taking a photo are only in that menu (`mineMenu`), before Help.

/** The first entry of every menu: the name of the app, "Karin's jigsaw" with the logo, and it goes home (`/`). So the name is on every page, inside the helper. */
const BRAND: PlayMenuItem = { icon: 'bi-house', route: '/', brand: true };

/** **Back**, right under the name of the app: to the page the person came from, the home page when the visit began on this one. **It is in every menu but the home page's (where one starts), the one of the pages of an account (its home page) and the puzzle's** (that has Back to rounds, when opened from there); no page with a menu has a Back of its own. */
const BACK: PlayMenuItem = { icon: 'bi-arrow-left', back: true, key: 'play.infoBack', english: 'Back' };

/** The start of every menu but those of the home pages (everybody's and an account's) and the puzzle's: the name of the app and Back. */
const TOP: readonly PlayMenuItem[] = [BRAND, BACK];

/** The entry "Logon", to the account page: for a visitor whose account has no name yet. (Somebody with no account at all has Add picture in its place.) */
const LOGON: PlayMenuItem = { icon: 'bi-person-circle', route: '/play/account', key: 'play.logon', english: 'Logon', comeBack: true, tip: 'logon' };

/** The last entry of the home page, for everybody: a person, without words, to the account page (where one logs on). */
const PERSON: PlayMenuItem = { ...LOGON, iconOnly: true };

/** The entry that adds a picture: its page is one of the user's pages (`/play/mine/...`), so a press switches to the user menu. It is in the user menu. */
const ADD_PICTURE: PlayMenuItem = { icon: PICTURE_ICON, route: '/play/mine/addpicture', hideWhenOpen: true, key: 'play.addPicture', english: 'Add picture', tip: 'add' };

/** The entry that takes a photo to make a picture of, the last of all: the camera opens at once, and the photo goes to Add picture. */
const TAKE_PHOTO: PlayMenuItem = { icon: 'bi-camera', photo: true, key: 'play.takePhoto', english: 'Take a photo', tip: 'photo' };

/** The ways to a new picture, near the end of the user menu: Add picture and, where the device can show a camera, Take a photo. */
const newPicture = (): readonly PlayMenuItem[] => (cameraWay() ? [ADD_PICTURE, TAKE_PHOTO] : [ADD_PICTURE]);

/** The entry to the user's own pages (their pictures, rounds and, for a publisher, what they publish), with the user menu. */
const MY_STUFF: PlayMenuItem = { icon: 'bi-person-lines-fill', route: '/play/mine', key: 'play.myUser', english: 'My stuff', tip: 'mine' };

/** The entry that chooses which pictures are listed; it has a dot while any choice is made. */
const FILTER: PlayMenuItem = { icon: 'bi-funnel', route: '/play/prefs', key: 'play.picturePreferences', english: 'Filter', mark: 'filter', tip: 'filter-menu' };

/** The language, for nobody (on the home page and on the account page) and, on the home page, for an account without a name (a user has it on the account page and in the preferences): the flag is seen by somebody who can not read the words. */
const LANGUAGE: PlayMenuItem = { icon: 'bi-translate', language: true };

/** The entry for all the packages there are to get. For everybody. */
const PACKAGES: PlayMenuItem = { icon: 'bi-box-seam', route: '/play/packages', key: 'play.allPackages', english: 'Packages', tip: 'packages' };

/** The entry to everybody's public rounds, on the home page only. */
const ALL_ROUNDS: PlayMenuItem = { icon: ROUND_ICON, route: '/play/rounds', key: 'play.allRounds', english: 'Games', tip: 'rounds' };

/** In the menu of a puzzle opened from everybody's rounds: the way back to them. */
const BACK_TO_ROUNDS: PlayMenuItem = { icon: 'bi-arrow-left', route: '/play/rounds', fromRounds: true, key: 'play.backToRounds', english: 'Back to games' };

/** The entry to the help and the other info pages (the about page and how to install the app, in the menu there): the last of every menu (or the second last, before the account). **What is called Help opens the help of the page that is open** (`help-pages.ts`), or the whole guide where a page has none of its own. */
const HELP: PlayMenuItem = { icon: 'bi-question-circle', route: '/play/info/help', key: 'play.infoHelp', english: 'Help', help: true };

/** **Share the app**, on the home page: the address of the site, to send to somebody who does not have it (`app-share-button`, which has the words). */
const SHARE_APP: PlayMenuItem = { icon: 'bi-share', share: true };

/** On the home pages (everybody's and an account's) the help entry is Info and always opens the whole guide. */
const HOME_INFO: PlayMenuItem = { icon: 'bi-info-circle', route: '/play/info/help', key: 'play.infoEntry', english: 'Info' };

/** The entry to the admin (`/jigsaw`, a part of the site of its own), in the account menu. */
const ADMIN: PlayMenuItem = { icon: 'bi-shield-lock', route: '/jigsaw', key: 'play.admin', english: 'Admin' };

/** The entry for the preferences, worded "Look" ("Utseende"), the same word and icon as the puzzle's own Look (the theme, the text, the sizes, the language, what the home page shows), for everybody: they are kept on the device, and with the account that plays. */
const PREFERENCES: PlayMenuItem = { icon: 'bi-palette', route: '/play/account/preferences', key: 'play.preferences', english: 'Look', tip: 'adjust' };

/** On the home page Preferences opens a panel over the page with the choices of that page (`play-home-panel`), which leads on to all of them. */
const HOME_PREFERENCES: PlayMenuItem = { icon: 'bi-palette', toggle: 'homePrefs', key: 'play.preferences', english: 'Look', tip: 'adjust' };

/** The entry to the account page, worded Profile: the very last of the user's own menu (`mineMenu`), and in the menus of the pages under the account page. */
const PROFILE: PlayMenuItem = { icon: 'bi-person-circle', route: '/play/account', key: 'play.accountEntry', english: 'Profile' };

/** The entries of the page menu for a user who is logged on, at its start: the brand (home), the packages, the user's own pages and the filter of the list. */
const pageEntries: readonly PlayMenuItem[] = [...TOP, PACKAGES, MY_STUFF, FILTER];

/** The entries of the pages outside `/play/mine` at the start of their menu: the page entries, or for nobody the brand, the packages and "Logon". */
const pageStart = (user: { readonly username: string; readonly anonymous?: boolean } | null): readonly PlayMenuItem[] => (!user ? [...TOP, ADD_PICTURE, FILTER] : user.anonymous ? [...pageEntries, LOGON] : pageEntries); // (a visitor without a name has pages of their own, and may log on)

/** The menu of the page of the filter (`/play/prefs`, the only page that has it): its start and Help, **without Preferences** (the filter is a choice of its own, and a menu is kept small). (The account and the ways to a new picture are not here: they are among the user's own pages, My stuff.) */
export const pageMenu: PlayMenu = (user) => [...pageStart(user), HELP];

/** Back to the account whose link the person came in by, under its alias, right under the name of the app; nothing for somebody who came in another way. */
const wayToLink = (may: MenuMay): readonly PlayMenuItem[] => (may.from ? [{ icon: 'bi-person-badge', route: `/play/${may.from}/list`, text: may.from }] : []);

/** The start of the main menu, the one of the home page: the brand, the user's own pages, the packages and everybody's rounds; for nobody the brand, Add picture and Rounds. **The filter is not in it: it is the funnel on the top of the home page** (the Filter page, `pageMenu`, is only reached by its address). */
const mainEntries = (user: { readonly username: string; readonly anonymous?: boolean } | null, may: MenuMay): readonly PlayMenuItem[] => [BRAND, ...wayToLink(may), ...(user ? [MY_STUFF, PACKAGES, ALL_ROUNDS] : [ADD_PICTURE, ALL_ROUNDS])];

/** What follows the entries in the main menu: for nobody and for an account without a name the language and the person icon, which leads to the account page (the way to log on); for somebody who is logged on nothing. */
const mainTail = (user: { readonly username: string; readonly anonymous?: boolean } | null): readonly PlayMenuItem[] => (!user || user.anonymous ? [LANGUAGE, PERSON] : []);

/**
 * **The main menu on the pages that browse: the pages of the packages (all of them, and one), everybody's rounds, and the page of a picture and its rounds.** It is the menu of the home page, so the same entries are in the same places, **but for the one of the
 * page that is open** (`leaving`: on the list of the packages it is Packages, on the rounds it is Rounds), **and without Preferences** (nothing on these pages is to adjust, and a menu is kept small: the panel of the home page is its only Adjust). Its last entry is the Help of
 * the page (the home page has Info).
 */
const browseMenu = (leaving?: PlayMenuItem): PlayMenu => (user, may) => [...TOP, ...mainEntries(user, may).filter((entry) => entry !== BRAND && entry !== leaving), HELP, ...mainTail(user)];

/** The menu of the page of all the packages (`/play/packages`): the main menu without Packages (it is that page). */
export const packagesMenu: PlayMenu = browseMenu(PACKAGES);

/** The menu of the page of **one** package (`/play/package/:id`): the whole main menu, with Packages, which leads to the list of all of them (Back only goes where one came from). */
export const packageMenu: PlayMenu = browseMenu();

/** The menu of the page of a post (`/play/post/:id`): the whole main menu (Back only goes where one came from). */
export const postMenu: PlayMenu = browseMenu();

/** The menu of everybody's rounds: the main menu without Rounds. */
export const roundsMenu: PlayMenu = browseMenu(ALL_ROUNDS);

/** The menu of the page of a picture and its rounds: the whole main menu. */
export const pictureRoundsMenu: PlayMenu = browseMenu();

/** The menu of the challenge page inside the app (`/play/challenge`): the whole main menu, as the page of a picture has. (A shared link leads to `/play/challengeview`, with none.) */
export const challengeMenu: PlayMenu = browseMenu();

/** The menu of the pages of one account (`/play/<alias>/…`), **the home page of that account**: the brand, its pictures, packages and games (without the page that is open, and those with nothing on them) and, as on the home page, Info; **no Back and no Help**. `:alias` stands for the alias of the page that is open (`PlayMain` writes it in). The logo goes to the home page of everybody. */
export const ownerMenu: PlayMenu = (user, may) => [
  BRAND,
  ...(may.owner?.pictures ? [{ icon: PICTURES_ICON, route: '/play/:alias/list', hideWhenOpen: true, key: 'play.pictures', english: 'Pictures' }] : []),
  ...(may.owner?.packages ? [{ icon: 'bi-box-seam', route: '/play/:alias/packages', hideWhenOpen: true, key: 'play.allPackages', english: 'Packages' }] : []),
  ...(may.owner?.games ? [{ icon: ROUND_ICON, route: '/play/:alias/rounds', hideWhenOpen: true, key: 'play.allRounds', english: 'Games' }] : []),
  HOME_INFO,
  ...mainTail(user),
];

/** The menu of the home page (the list), **the main menu**: the brand, the packages, the user's own pages and everybody's rounds (but its Preferences is the panel of the page, and its Help is Info, to the whole guide); for nobody the brand, Add picture and Rounds. **It alone has Share, of the app itself**, before Info. (Favorites and the filter are not in the menu: they are icons on the top of the page, `app-favorites-switch` and the funnel.) **Last, for nobody and for an account without a name, the language and the person icon** to the account page (the way to log on, with the page that is open as `next`), which takes the place of the worded Logon here; **for somebody who is logged on (an account with a name) there is nothing last: no person icon (it led to the account page, which sent the person straight back to where they were: it did nothing) and no Sign out** (taken away on purpose, 2026-12-02; signing out is on the account page, the last entry of the user menu, My stuff). */
export const listMenu: PlayMenu = (user, may) => [...mainEntries(user, may), HOME_PREFERENCES, SHARE_APP, HOME_INFO, ...mainTail(user)];

/**
 * The menu of the info pages (`/play/info/...`): the way home (the brand) and every page of the info,
 * one entry each (the help, the about page, the terms of use, the privacy statement and, when this is not the installed app already, how to install it). **They all take each other's place in the history** (`replace`), so the back button of the device also leaves the
 * info in one press, to where the person came from, however many of its pages were opened. (A link from one info page to another does the same.)
 */
export const infoMenu: PlayMenu = () => [
  ...TOP,
  { icon: 'bi-book', route: '/play/info/help', replace: true, key: 'play.infoHelp', english: 'Help' },
  { icon: 'bi-info-circle', route: '/play/info/about', replace: true, key: 'play.infoAbout', english: 'About' },
  { icon: 'bi-file-earmark-text', route: '/play/info/terms', replace: true, key: 'play.infoTerms', english: 'Terms' },
  { icon: 'bi-shield-lock', route: '/play/info/privacy', replace: true, key: 'play.infoPrivacy', english: 'Privacy' },
  ...(isInApp() ? [] : [{ icon: 'bi-download', route: '/play/info/install', replace: true, key: 'play.infoInstall', english: 'Install' }]),
  { icon: 'bi-lightbulb', showTips: true, key: 'play.tips.switch', english: 'Show tips' }, // the tips are turned on again and begin at the first
];

/**
 * The menu of the account page and of the pages under it: the way home (the brand) and Back, the way to the user's own pages, **for an admin, Admin** (the levels of the accounts; also for every account while
 * there is no admin, so the first one can be made: `may.levels`), the preferences and Help. For nobody only the way home, Back, Help and the language, since the account page is the way in.
 * A user chooses the language on the account page or in the preferences, so it is not in their menu.
 */
const aroundAccount = (...own: readonly PlayMenuItem[]): PlayMenu => (user, may) => (user ? [...TOP, ...own, MY_STUFF, ...(may.levels ? [ADMIN] : []), PREFERENCES, HELP] : [...TOP, HELP, LANGUAGE]);

/** The menu of the account page: without the entry to itself. */
export const accountMenu: PlayMenu = aroundAccount();

/** The menu of the preferences and of the full license: with the way to the account page. */
export const accountSubMenu: PlayMenu = aroundAccount(PROFILE);

/** The menu of the puzzle: the way home (the brand), for one opened from everybody's rounds the way back to them, for a user, next to it, the way to their own pages, two switches that open a panel (the details of the round, and Look and sound, which has Full screen too) and Help. **The helpers of playing are not in it: Show picture and Edges only are buttons on the board, where they work** (`jigsaw-board.html`). **On another player's round, which can only be looked at, Look and Help are not there** (`ownRound`). */
export const jigsawMenu: PlayMenu = (user) => [
  BRAND,
  BACK_TO_ROUNDS,
  ...(user ? [MY_STUFF] : []),
  { icon: STATUS_ICON, toggle: 'details', key: 'play.puzzelDetails', english: 'Status' },
  { icon: 'bi-palette', toggle: 'look', ownRound: true, key: 'play.puzzelTable', english: 'Look' },
  { ...HELP, ownRound: true },
];

/** The menu of the page of a picture (where it is changed, and its rounds are): the way home, Back and the list of the user's pictures. */
export const pictureMenu: PlayMenu = () => [...TOP, { icon: PICTURES_ICON, route: '/play/mine/pictures', key: 'play.pictures', english: 'Pictures' }, HELP];

/** No menu at all: the helper is not shown, so there is no way home in it either. For the pages a visit begins on, which have their own buttons (the pages a shared link leads to, of a challenge and of a picture). */
export const nullMenu: PlayMenu = () => null;

/** The menu of the page where a round of a picture is started: only the way home (the brand), Back and Help; the page is the choice of the pieces and the difficulty. */
export const roundMenu: PlayMenu = () => [...TOP, HELP];

/** The user menu, shown under the route `/play/mine` (its entries say only what they are, Packages, Pictures and Rounds: the menu already is the user's own): the brand, for a verified account its packages, the pictures the user made, the rounds the user played, for a publisher or an admin Publish, the ways to a new picture, Help and, last, the account (for nobody the user pages need an account). */
export const mineMenu: PlayMenu = (user, may) =>
  user
    ? [
        ...TOP,
        ...(may.packages ? [{ icon: 'bi-box-seam', route: '/play/mine/my-packages', hideWhenOpen: true, key: 'play.allPackages', english: 'Packages' }] : []),
        { icon: PICTURES_ICON, route: '/play/mine/pictures', hideWhenOpen: true, key: 'play.pictures', english: 'Pictures' },
        { icon: ROUND_ICON, route: '/play/mine/rounds', hideWhenOpen: true, key: 'play.myRounds', english: 'My games' },
        { icon: 'bi-bookmark-check', route: '/play/mine/following', hideWhenOpen: true, key: 'play.following', english: 'Following' },
        ...(may.publish ? [{ icon: 'bi-megaphone', route: '/play/mine/publish', key: 'play.publish', english: 'Publish' }] : []),
        ...newPicture(),
        HELP,
        user.anonymous ? LOGON : PROFILE,
      ]
    : [...TOP, ADD_PICTURE, HELP];

/** The menu of what a publisher or an admin publishes: the brand, back to the user's own pages, their packages, many pictures at once, and, for an admin, the information and the offers of the home page. */
export const publishMenu: PlayMenu = (user, may) =>
  user
    ? [
        ...TOP,
        MY_STUFF,
        { icon: 'bi-box-seam', route: '/play/mine/packages', key: 'play.makePackages', english: 'Publish packages' },
        { icon: 'bi-collection', route: '/play/mine/many', key: 'play.manyPictures', english: 'Many pictures' },
        ...(may.admin
          ? [
              { icon: 'bi-card-text', route: '/play/mine/info', key: 'play.feedInfo', english: 'Blog posts' },
              { icon: 'bi-tag', route: '/play/mine/offers', key: 'play.feedOffers', english: 'Offers' },
            ]
          : []),
        HELP,
      ]
    : [...TOP, LOGON, HELP];
