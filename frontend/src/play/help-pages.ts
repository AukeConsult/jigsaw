/**
 * **Every page of the app that has a menu has a help page of its own**, which tells in short what can be done there: `/play/info/help/<name>`, the text in `public/i18n/<language>/help/<name>.md`. The names are the addresses of the
 * pages without `/play/` and without ids; the page that writes a new tile and the one that changes one are one page (`edit`). **The route of a page says which is its own** (`data.help`, beside `data.menu`), and the entry Help of the
 * menu leads there (`withHelp`). The home page has none: its menu has Info, to the whole guide; nor has the welcome page of a posted link (`/play/pictureview/:id`), which has no menu. `npm run check:i18n` fails when a page of the app says none, or a text is missing in a language.
 */
export const HELP_PAGES = [
  'account',
  'account/preferences',
  'account-page',
  'license',
  'prefs',
  'picture',
  'round',
  'rounds',
  'challenge',
  'jigsaw',
  'packages',
  'package',
  'post',
  'mine/addpicture',
  'mine/pictures',
  'mine/my-packages',
  'mine/rounds',
  'mine/following',
  'mine/picture',
  'mine/many',
  'mine/info',
  'mine/info/edit',
  'mine/offers',
  'mine/offers/edit',
  'mine/packages',
  'mine/packages/edit',
  'mine/packages/pictures',
] as const;

export type HelpPage = (typeof HELP_PAGES)[number];

/** The name of a page's help, for the `data` of its route (so a name that is not in the list does not compile). */
export const helpPage = (name: HelpPage): HelpPage => name;
