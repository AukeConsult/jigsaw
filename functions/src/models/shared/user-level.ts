import { REASONS } from './reasons';

// The level of a user: what the account may do beyond playing. `user` plays and makes private or hidden jigsaws; a `publisher` can also make a jigsaw public; an `admin` can do all that, change
// and delete any jigsaw and round, see the private and hidden jigsaws of others, and set the level of every account. The level is kept on the jigsaw user (`JigsawUserSpec.level`, nothing
// stored means `user`) and is set only by an admin (`PUT /jigsaw-levels/:id`), never by a body that makes or changes a user.

/** The levels, the lowest first (a level has all the rights of the ones before it). */
export const USER_LEVELS = ['user', 'publisher', 'admin'] as const;
export type UserLevel = (typeof USER_LEVELS)[number];

/** What an account is when nothing says otherwise. */
export const DEFAULT_LEVEL: UserLevel = 'user';

/** The part of a user that tells its level: what is stored, and whether it needs a login (`firebaseUids` on the server, `protected` as the page gets it). */
export interface Levelled {
  level?: unknown;
  firebaseUids?: unknown;
  protected?: boolean;
}

export class UserLevels {
  static is(value: unknown): value is UserLevel {
    return typeof value === 'string' && (USER_LEVELS as readonly string[]).includes(value);
  }

  /** The reason a level is not allowed, or ''. */
  static error(value: unknown): string {
    return UserLevels.is(value) ? '' : `The level must be one of: ${USER_LEVELS.join(', ')}.`;
  }

  /** The level a user is kept at: `user` when nothing (or something unknown) is stored. */
  static stored(user: Levelled | null | undefined): UserLevel {
    return UserLevels.is(user?.level) ? user.level : DEFAULT_LEVEL;
  }

  /** The account needs a login: it has a verified one (`firebaseUids` on the server, `protected` as the page gets it). */
  static locked(user: Levelled | null | undefined): boolean {
    return !!user && (user.protected === true || (Array.isArray(user.firebaseUids) && user.firebaseUids.length > 0));
  }

  /**
   * The level a user really has. A user with no verified login is open to anybody who knows its id (the header `X-Jigsaw-User` is not a lock for it), so its level counts only for one that needs a
   * login: nobody can become an admin by sending the id of one.
   */
  static of(user: Levelled | null | undefined): UserLevel {
    const needsLogon = UserLevels.locked(user);
    return needsLogon ? UserLevels.stored(user) : DEFAULT_LEVEL;
  }

  /** Whether a level has at least the rights of `least`. */
  static atLeast(level: UserLevel, least: UserLevel): boolean {
    return USER_LEVELS.indexOf(level) >= USER_LEVELS.indexOf(least);
  }

  /** May make a jigsaw public. */
  static mayPublish(level: UserLevel): boolean {
    return UserLevels.atLeast(level, 'publisher');
  }

  /** May change and delete what is not their own, see what others keep to themselves and set levels. */
  static isAdmin(level: UserLevel): boolean {
    return level === 'admin';
  }

  /**
   * **The admin who is inside the account that plays**, or null. An admin is inside an account only after **choosing** to go into it (`into`: its id), never because it happens to be the one playing when an
   * admin's sign-in is there (an account without a name, an open account chosen from the list). `linked`: the accounts the sign-in is verified for; those are the person's own, and nobody is "inside" them.
   */
  static adminInside<T extends { id: string; level?: unknown }>(linked: readonly T[], playing: { id: string } | null | undefined, into: string | null): T | null {
    const admin = linked.find((u) => UserLevels.isAdmin(UserLevels.stored(u)));
    return admin && playing && into === playing.id && !linked.some((u) => u.id === playing.id) ? admin : null;
  }

  /**
   * **Why this account may not give a picture or a package this visibility, or ''.** **Public** (`everyone`, which is also what none says: on the front page) is given by an admin; **Owner public**
   * (`shared`: others find and play it) by an account that has a sign-in (`verified`); private and hidden by anybody. What it has already (`was`; null for a new one) may stay, so its owner can still
   * change its name. **What is on the front page is changed by an admin only** (`frontLocked`): its owner cannot take it off either.
   */
  static visibilityError(level: UserLevel, visibility: unknown, was: { visibility?: string; packageId?: string } | null, verified: boolean): string {
    if (UserLevels.isAdmin(level)) return '';
    const isPublic = (v: unknown) => v === undefined || v === null || v === 'everyone';
    if (isPublic(visibility)) return was && isPublic(was.visibility) ? '' : REASONS.publicByAdmin;
    if (UserLevels.frontLocked(false, was)) return REASONS.frontByAdmin;
    if (visibility !== 'shared' || verified || UserLevels.mayPublish(level) || (was && (was.visibility === 'shared' || isPublic(was.visibility)))) return '';
    return REASONS.sharedNeedsSignIn;
  }

  /** Whether who sees this is out of its owner's hands: it is on the front page (a picture of a package is not by itself) and the one who asks is no admin. */
  static frontLocked(admin: boolean, item: { visibility?: string; packageId?: string } | null): boolean {
    return !admin && !!item && !item.packageId && (item.visibility === undefined || item.visibility === null || item.visibility === 'everyone');
  }

  /** The reason an account may not be given `level`, or '': an account with no verified login can only be a `user` (what it is for anybody who knows its id). */
  static setError(user: Levelled | null | undefined, level: UserLevel): string {
    const needsLogon = UserLevels.locked(user);
    return level === DEFAULT_LEVEL || needsLogon ? '' : REASONS.unverifiedLevel;
  }

  /** Whether there is an admin among these accounts (one that counts: `of`). While there is none, anybody may set levels, so the first admin can be made. */
  static hasAdmin(users: readonly Levelled[]): boolean {
    return users.some((u) => UserLevels.isAdmin(UserLevels.of(u)));
  }

  /** How many admins there are among these accounts besides the one with this id. */
  static otherAdmins(users: readonly (Levelled & { id: string })[], id: string): number {
    return users.filter((u) => u.id !== id && UserLevels.isAdmin(UserLevels.of(u))).length;
  }

  /** The reason an admin may not give `to` to an account that has `from`: the last admin cannot step down (nobody could set levels then). `otherAdmins` is how many other admins there are. */
  static changeError(from: UserLevel, to: UserLevel, otherAdmins: number): string {
    return from === 'admin' && to !== 'admin' && otherAdmins === 0 ? REASONS.lastAdmin : '';
  }
}
