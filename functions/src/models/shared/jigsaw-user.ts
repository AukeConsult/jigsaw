import { PlayLookSetup, PlayLooks } from './play-look';
import { TextLookSetup, TextLooks } from './text-look';
import { PartSize, PartSizes } from './part-size';
import { TileDetail, TileDetailLevels } from './tile-details';
import { MenuPlace, MenuPlaces } from './menu-place';
import { JigsawFilter, JigsawFilters } from './jigsaw-filter';
import { FeedFilter, FeedFilters } from './feed-filter';
import { JigsawLanguages } from './language';
import { Countries } from './locale';
import { UserLevel, UserLevels } from './user-level';
import { Anonymous } from './anonymous';
import { License, Licenses } from './payment';
import { REASONS, Reasons } from './reasons';
import { SocialLinks } from './social-links';

// A user of the jigsaws: someone who plays. There is no sign-in yet: a person chooses a user name and a name, and plays as that user (the plays of a jigsaw say which user
// played them). The users are kept in the collection `jigsaw-users`, one document each, with an id the database makes (the UID, which is what a play is kept by). The user
// name is the extra: it is chosen by the person, unique, and used to look a user up.

/** The Firestore collection that holds the users. */
export const JIGSAW_USERS = 'jigsaw-users';

/** The shortest and the longest user name, and the longest name. */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const USER_NAME_MAX = 60;
/** The longest text a person writes about themselves ("Who am I"). */
export const USER_BIO_MAX = 500;

/** A user as the app has it. */
export interface JigsawUserSpec {
  /** the UID: made by the database when the user is made; never changes, and is what plays are kept by */
  id: string;
  /** the user name the person chose: small letters, digits, _ and -; unique; for looking a user up */
  username: string;
  /** the name that is shown ("Karin") */
  name: string;
  /** a few words the person writes about themselves ("Who am I"); open to whoever reads the account, like the name; none until something is written */
  bio?: string;
  /** the person's pages on social media, or a web site (`SocialLinks`: `https` addresses); open to whoever reads the account, **told only while the account needs a sign-in** (`publicOf`) */
  links?: string[];
  /** the language the app is shown in for the user (a code of `JIGSAW_LANGUAGES`; empty when the user has not chosen: the app is then in the language of the browser) */
  language: string;
  /** where the account is (a code of ISO 3166-1, two capital letters): it gives the app its language, and the packages their currency, when none is chosen; none until chosen. **Private**: only the account itself is told it (`publicOf`) */
  country?: string;
  /** what the app's picture list is filtered by (the preferences of the app), kept with the user so it is the same on every device; none until the user has chosen something */
  listFilter?: JigsawFilter;
  /** what the user has narrowed the feeds of accounts to, each for itself (`FeedFilters`); none until one was narrowed. **Private**: only the account itself is told it (`publicOf`), since it says whose feeds it looks at */
  feedFilters?: FeedFilter[];
  /** how the user likes the play area: the table, the pieces, the effects and the sound (`PlayLooks`); none until the user has chosen */
  playLook?: PlayLookSetup;
  /** how big the user likes the text and in which letters (`TextLooks`); none until the user has chosen */
  textLook?: TextLookSetup;
  /** how big the user likes the picture tiles (`PartSizes`); none until the user has chosen */
  tileSize?: PartSize;
  /** how much the picture tiles tell besides the picture (`TileDetailLevels`); none until the user has chosen, and then as `DEFAULT_PREFERENCES` says */
  tileDetails?: TileDetail;
  /** where the menu of the app is (`MenuPlaces`); none until the user has moved or chosen it */
  menuPlace?: MenuPlace;
  /** whether pictures have their effects (they come in softly, tiles lift and shimmer while a picture is on its way, and a new favorite's heart pops); none until the user has chosen, and then they have */
  pictureEffects?: boolean;
  /** milliseconds since 1970 */
  createdAt: number;
  /** when somebody last chose to play as this account (milliseconds since 1970): the accounts are listed with the one used last first; an account never chosen since this was kept has none */
  lastUsedAt?: number;
  /**
   * when the picture of the account was set (milliseconds since 1970); the picture itself is a file in Storage (`jigsaw/accounts/<id>/picture`), read at `/jigsaw-users/:id/picture`. The page asks for it with
   * this time, so a new picture is seen at once and an old one is kept by the browser.
   */
  pictureAt?: number;
  /**
   * SERVER ONLY, never in what the API tells the page: the UIDs of the Firebase accounts that are verified for this user, at most `LOGONS_MAX`. Any one of them is enough to act as the user (the
   * person is signed in with one account at a time); a user with none needs no login, as before. They are changed only by the routes of the logons (`functions/src/logons/`), never by a body from the page.
   */
  firebaseUids?: string[];
  /** what the account may do beyond playing (`user` when nothing is kept); set only by an admin, never by a body that makes or changes a user; it counts only for an account that needs a login (`UserLevels.of`) */
  level?: UserLevel;
  /** SERVER ONLY, never in what the API tells the page: the full license the account has paid for (`payment.ts`); written by the payments only, never by a body from the page. It counts only while the account needs a login (`Licenses.has`). */
  license?: License;
  /** OUTPUT ONLY, never stored: the user has verified accounts, so it needs a login to be used (the page is told this instead of the accounts) */
  protected?: boolean;
  /** OUTPUT ONLY, never stored: neither a name nor an alias has been given (`anonymous.ts`) */
  anonymous?: boolean;
}

/** What a person chooses about their account (besides its picture): the fields of a change that are kept just as they are. A new setting is added here, and the compiler says where else. */
export type UserSettings = Partial<Pick<JigsawUserSpec, 'name' | 'bio' | 'links' | 'username' | 'language' | 'country' | 'listFilter' | 'feedFilters' | 'playLook' | 'textLook' | 'tileSize' | 'tileDetails' | 'menuPlace' | 'pictureEffects'>>;

/** A change of an account as the page asks for it: the settings, and the picture (a data address; null takes it away). */
export type UserEdit = UserSettings & { picture?: string | null };

/** The most Firebase accounts that can be verified for one jigsaw user. */
export const LOGONS_MAX = 7;

export class JigsawUsers {
  /** The verified accounts as a document has them: a list of different texts, at most `LOGONS_MAX` (anything else is left out). */
  static logonsOf(doc: { firebaseUids?: unknown } | null | undefined): string[] {
    const list = Array.isArray(doc?.firebaseUids) ? (doc.firebaseUids as unknown[]) : [];
    return [...new Set(list.filter((u): u is string => typeof u === 'string' && u.length > 0 && u.length <= 128))].slice(0, LOGONS_MAX);
  }

  /** The user needs a login: it has at least one verified account. */
  static requiresLogon(user: { firebaseUids?: unknown } | null | undefined): boolean {
    return JigsawUsers.logonsOf(user).length > 0;
  }

  /** Whether the Firebase account `uid` (from a token that was checked) may act as the user: any user with no verified account is open to anybody, one with some only to those. */
  static mayAct(user: { firebaseUids?: unknown } | null | undefined, uid: string | undefined): boolean {
    const list = JigsawUsers.logonsOf(user);
    return list.length === 0 || (!!uid && list.includes(uid));
  }

  /** The list with this account added (as it is when it is there already), or the reason it cannot be: there are `LOGONS_MAX` already. */
  static withLogon(list: readonly string[], uid: string): { list: string[] } | { error: string } {
    if (list.includes(uid)) return { list: [...list] };
    if (list.length >= LOGONS_MAX) return { error: Reasons.say('tooManyLogins', { max: LOGONS_MAX }) };
    return { list: [...list, uid] };
  }

  /** The list without this account. */
  static withoutLogon(list: readonly string[], uid: string): string[] {
    return list.filter((u) => u !== uid);
  }

  /** The first words of the app's own addresses under `/play` (`play.routes.ts`; a test compares the two): no account may take one as its alias, since `/play/<alias>/…` is to be the account's own. */
  static readonly PAGE_NAMES: readonly string[] = ['account', 'challenge', 'challengeview', 'info', 'jigsaw', 'license', 'list', 'mine', 'package', 'picture', 'pictureview', 'post', 'prefs', 'round', 'rounds', 'search'];

  /** Whether an alias would clash with an address: a page of the app, or one with a slash in it, which an address reads as two words. Such a one counts as taken. */
  static clashes(alias: string): boolean {
    const wanted = JigsawUsers.normalised(alias);
    return JigsawUsers.PAGE_NAMES.includes(wanted) || /[\/\\]/.test(wanted);
  }

  /** A user name as it is kept: without spaces round it, in small letters (so "Karin" and "karin" are the same user). */
  /** Whether taking the typed alias in place of the one the account has stops addresses from working: the `/play/<alias>` ones that have been given out. (Links sent with Share are by ids and go on working.) */
  static changesAddress(current: string, typed: string): boolean {
    return !!current && JigsawUsers.normalised(typed) !== current;
  }

  static normalised(username: string): string {
    return username.trim().toLowerCase();
  }

  /**
   * The name of the account that is made for a login that has none: what the login says its name is, else the part of its address before the `@`, else "Player" (never empty, at most `USER_NAME_MAX`
   * characters). The alias is made from it with `usernameFrom`; the person changes both in the account's edit form.
   */
  static nameFromLogin(login: { displayName?: string | null; email?: string | null } | null | undefined): string {
    const found = (login?.displayName ?? '').trim() || (login?.email ?? '').split('@')[0].trim() || 'Player';
    return found.slice(0, USER_NAME_MAX).trim();
  }

  /**
   * A user name made from a person's name, for somebody who only said their name: accents taken off, small letters and digits only, words joined with "-", and the `suffix` (digits, to
   * tell two people with the same name apart) put last. Always a name that `usernameError` allows.
   */
  static usernameFrom(name: string, suffix: string): string {
    const plain = name.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const tail = suffix.toLowerCase().replace(/[^a-z0-9]/g, '');
    const room = USERNAME_MAX - (tail ? tail.length + 1 : 0);
    const base = (plain.slice(0, room).replace(/-+$/, '') || 'player');
    const made = tail ? `${base}-${tail}` : base;
    const long = made.length >= USERNAME_MIN ? made : `${made}-user`.slice(0, USERNAME_MAX);
    return JigsawUsers.clashes(long) ? `${long}-1` : long; // somebody called Mine or Info
  }

  /**
   * Whether what a person typed in "What is your name?" is somebody who is already a user: it is looked for in both the name and the user name, ignoring capitals and accents, and it matches
   * when it is the whole name, the whole user name, or a whole word of either (so "leif" finds "Leif Auke" and `leif-auke-5`, and "ann" does not find "Hanna" or "Anna"). Two letters at least.
   */
  static matches(user: { name: string; username: string }, typed: string): boolean {
    const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const wanted = plain(typed);
    if (wanted.length < 2) return false;
    const words = (t: string) => plain(t).split(/[^a-z0-9]+/).filter(Boolean);
    return plain(user.name) === wanted || plain(user.username) === wanted || words(user.name).includes(wanted) || words(user.username).includes(wanted) || plain(user.name).replace(/\s+/g, ' ') === wanted.replace(/\s+/g, ' ');
  }

  /** The reason a user name is not allowed, or ''. */
  static usernameError(value: unknown): string {
    if (typeof value !== 'string') return REASONS.alias;
    const username = JigsawUsers.normalised(value);
    if (username.length < USERNAME_MIN || username.length > USERNAME_MAX) return Reasons.say('aliasLength', { min: USERNAME_MIN, max: USERNAME_MAX });
    return '';
  }

  /** The reason a name is not allowed, or ''. */
  static nameError(value: unknown): string {
    if (typeof value !== 'string' || !value.trim()) return REASONS.yourName;
    if (value.trim().length > USER_NAME_MAX) return Reasons.say('nameLong', { max: USER_NAME_MAX });
    return '';
  }

  /** The reason a text about oneself is not allowed, or '' (empty takes it away). */
  static bioError(value: unknown): string {
    if (typeof value !== 'string') return 'Write about yourself in words.';
    if (value.trim().length > USER_BIO_MAX) return Reasons.say('bioLong', { max: USER_BIO_MAX });
    return '';
  }

  /** The reason a new user is not allowed, or ''. */
  static error(input: { username?: unknown; name?: unknown; language?: unknown } | null | undefined): string {
    return JigsawUsers.usernameError(input?.username) || JigsawUsers.nameError(input?.name) || JigsawLanguages.error(input?.language);
  }

  /**
   * What a change of a user is, from a request: only the fields that are there are changed. The change as it is
   * to be made, or the reason it is not allowed.
   */
  static change(input: { [field in keyof UserEdit]?: unknown } | null | undefined): { change: UserEdit } | { error: string } {
    const body = input ?? {};
    const change: UserEdit = {};
    if (body.picture !== undefined) {
      const error = JigsawUsers.pictureError(body.picture);
      if (error) return { error };
      change.picture = body.picture as string | null;
    }
    if (body.name !== undefined) {
      const error = JigsawUsers.nameError(body.name);
      if (error) return { error };
      change.name = (body.name as string).trim();
    }
    if (body.bio !== undefined) {
      const error = JigsawUsers.bioError(body.bio);
      if (error) return { error };
      change.bio = (body.bio as string).trim();
    }
    if (body.links !== undefined) {
      const error = SocialLinks.error(body.links);
      if (error) return { error };
      change.links = SocialLinks.stored(body.links);
    }
    if (body.username !== undefined) {
      const error = JigsawUsers.usernameError(body.username);
      if (error) return { error };
      change.username = JigsawUsers.normalised(body.username as string);
    }
    if (body.language !== undefined) {
      if (!JigsawLanguages.is(body.language)) return { error: JigsawLanguages.error(body.language) || 'Choose a language.' };
      change.language = body.language;
    }
    if (body.country !== undefined) {
      const error = Countries.error(body.country);
      if (error) return { error };
      change.country = body.country as string;
    }
    if (body.listFilter !== undefined) {
      if (!JigsawFilters.is(body.listFilter)) return { error: 'The filter of the list is not one the preferences make.' };
      change.listFilter = JigsawFilters.stored(body.listFilter);
    }
    if (body.feedFilters !== undefined) {
      if (!FeedFilters.is(body.feedFilters)) return { error: 'The filters of the feeds are not ones the app makes.' };
      change.feedFilters = FeedFilters.stored(body.feedFilters);
    }
    if (body.playLook !== undefined) {
      if (!PlayLooks.is(body.playLook)) return { error: 'Choose a table, the sound on or off, and pieces, effects and a sound that the app has.' };
      change.playLook = PlayLooks.stored(body.playLook);
    }
    if (body.textLook !== undefined) {
      if (!TextLooks.is(body.textLook)) return { error: 'Choose a size of the text and a font.' };
      change.textLook = TextLooks.stored(body.textLook);
    }
    if (body.tileSize !== undefined) {
      if (!PartSizes.is(body.tileSize)) return { error: 'Choose a size: small, medium or large.' };
      change.tileSize = body.tileSize;
    }
    if (body.tileDetails !== undefined) {
      if (!TileDetailLevels.is(body.tileDetails)) return { error: 'Choose how much the tiles show: none or details.' };
      change.tileDetails = body.tileDetails;
    }
    if (body.menuPlace !== undefined) {
      if (!MenuPlaces.is(body.menuPlace)) return { error: 'Choose where the menu is: left, right, top, bottom or floating.' };
      change.menuPlace = body.menuPlace;
    }
    if (body.pictureEffects !== undefined) {
      if (typeof body.pictureEffects !== 'boolean') return { error: 'The effects on pictures are on or off.' };
      change.pictureEffects = body.pictureEffects;
    }
    return Object.keys(change).length ? { change } : { error: 'Say what to change: the account name, the alias, the links, the language, the country, the picture, the filter of the list, the play area, the text, the size of the tiles, their effects, the menu or the home page.' };
  }

  /** The order of the accounts in a list: the one used last first; those never used after those that were, newest made first; then by name. */
  static byLastUsed(a: Pick<JigsawUserSpec, 'name' | 'createdAt' | 'lastUsedAt'>, b: Pick<JigsawUserSpec, 'name' | 'createdAt' | 'lastUsedAt'>): number {
    return (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || b.createdAt - a.createdAt || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  }

  /** How long a choice of the account is not written down again (milliseconds): choosing it twice in a minute is one use. */
  static readonly USED_KEEP_MS = 60_000;

  /** The most accounts that can be asked for by their ids in one question. */
  static readonly BY_ID_MAX = 100;

  /** The largest picture: a square of at most 128 px as a JPEG is some thousands of characters; this leaves room and no more. */
  static readonly PICTURE_MAX_CHARS = 30_000;

  /** The reason a picture is not allowed, or '': a JPEG as a data address (the page cuts it square and shrinks it to 128 px first; the server keeps it as a file), not larger than `PICTURE_MAX_CHARS`. null takes the picture away. */
  static pictureError(value: unknown): string {
    if (value === null) return '';
    if (typeof value !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return REASONS.jpeg;
    if (value.length > JigsawUsers.PICTURE_MAX_CHARS) return REASONS.pictureLarge;
    return '';
  }

  /** The reason a UID (the id of a user in the address) is not allowed, or ''. */
  static idError(value: unknown): string {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? '' : 'Not a user id.';
  }

  /** The user as it is stored (the UID is the id of the document), for one that is allowed: only the known fields, the user name in small letters, the name trimmed. */
  static stored(input: { username: string; name: string; language?: string }, createdAt: number): Omit<JigsawUserSpec, 'id'> {
    return { username: JigsawUsers.normalised(input.username), name: input.name.trim(), language: JigsawLanguages.is(input.language) ? input.language : '', createdAt };
  }

  /** The user as the API tells it to anyone: without the verified accounts (`protected` says there are some), without the country and the filters of the feeds unless the one who asks is the account itself, and with links only when it needs a sign-in. */
  static publicOf(user: JigsawUserSpec, asker?: string): Omit<JigsawUserSpec, 'firebaseUids' | 'license'> {
    const { firebaseUids: _accounts, license: _license, country, feedFilters, links, ...open } = user;
    const locked = JigsawUsers.requiresLogon(user);
    return { ...open, ...(country && asker === user.id ? { country } : {}), ...(feedFilters && asker === user.id ? { feedFilters } : {}), ...(links && locked ? { links } : {}), ...(locked ? { protected: true } : {}) };
  }

  /**
   * Why an account may not be deleted, or '': **an account is deleted with all it has** (its pictures, rounds and hearts), except while it still has packages (other accounts may have added or bought them:
   * they are deleted first, one by one) or another login besides the one that asks (`logins` is how many logins are verified for it; the one that asks may be one of them).
   */
  static removeError(has: { packages: number; logins: number }): string {
    if (has.packages) return REASONS.hasPackages;
    if (has.logins > 1) return REASONS.hasLogins;
    return '';
  }

  /** A user as it comes out of the database. A user that an earlier version made has its user name as the id of its document and no `username`: the id is read as the user name. */
  static fromStored(id: string, doc: Partial<JigsawUserSpec>): JigsawUserSpec {
    const username = doc.username ?? id;
    const name = doc.name ?? username;
    return { id, username, name, ...(Anonymous.is({ username, name }) ? { anonymous: true } : {}), ...(typeof doc.bio === 'string' && doc.bio ? { bio: doc.bio } : {}), ...(SocialLinks.stored(doc.links).length ? { links: SocialLinks.stored(doc.links) } : {}), language: JigsawLanguages.is(doc.language) ? doc.language : '', ...(Countries.is(doc.country) ? { country: doc.country } : {}), ...(JigsawFilters.is(doc.listFilter) ? { listFilter: JigsawFilters.stored(doc.listFilter) } : {}), ...(FeedFilters.is(doc.feedFilters) ? { feedFilters: FeedFilters.stored(doc.feedFilters) } : {}), ...(PlayLooks.is(doc.playLook) ? { playLook: PlayLooks.stored(doc.playLook) } : {}), ...(TextLooks.is(doc.textLook) ? { textLook: TextLooks.stored(doc.textLook) } : {}), ...(PartSizes.is(doc.tileSize) ? { tileSize: doc.tileSize } : {}), ...(TileDetailLevels.of(doc.tileDetails) ? { tileDetails: TileDetailLevels.of(doc.tileDetails) } : {}), ...(MenuPlaces.is(doc.menuPlace) ? { menuPlace: doc.menuPlace } : {}), ...(typeof doc.pictureEffects === 'boolean' ? { pictureEffects: doc.pictureEffects } : {}), createdAt: doc.createdAt ?? 0, ...(typeof doc.lastUsedAt === 'number' ? { lastUsedAt: doc.lastUsedAt } : {}), ...(typeof doc.pictureAt === 'number' ? { pictureAt: doc.pictureAt } : {}), ...(JigsawUsers.logonsOf(doc).length ? { firebaseUids: JigsawUsers.logonsOf(doc) } : {}), ...(UserLevels.stored(doc) !== 'user' ? { level: UserLevels.stored(doc) } : {}), ...(Licenses.stored(doc.license) ? { license: Licenses.stored(doc.license)! } : {}) };
  }
}
