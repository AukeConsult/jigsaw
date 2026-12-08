// What an account is limited to. A **user** (verified, but no publisher) has at most a number of pictures that are not public: private and hidden together, since it can make no other kind. First, an account that is NOT verified: Verified means it has a verified login. An account that is not verified plays the pictures that are publicly available like anybody; it cannot
// add packages (get or buy them), and it has at most a few uploaded pictures at a time. What it already has stays: only new ones are stopped. An admin is not stopped (the API asks that first).
// **The full license** (`payment.ts`) gives a verified account room for many more pictures that are not public, and lets it make one picture a day public.

import { JigsawVisibilities } from './jigsaw-settings';
import { UserLevel, UserLevels } from './user-level';

/** how many uploaded pictures an account that is not verified can have (pictures and ready jigsaws; deleting one makes room) */
export const UNVERIFIED_PICTURES_MAX = 5;

/** how many pictures that are not public (private or hidden) a verified account that is not a publisher can have; deleting one makes room */
export const PRIVATE_PICTURES_MAX = 20;
/** the same with the full license */
export const LICENSE_PRIVATE_PICTURES = 250;
/** how long after an account has made a picture public by its license it may make the next one (milliseconds): 24 hours, not a calendar day */
export const LICENSE_PUBLISH_EVERY_MS = 24 * 60 * 60 * 1000;
/** what the server says to a license that has had its turn (the page says it in the person's language) */
export const PUBLISH_WAIT = 'With the full license you can make one picture public a day: try again later.';
/** the most pictures of one owner that are in the category Recommended at a time */
export const RECOMMENDED_PICTURES_MAX = 5;
/** what the server says when there is no room (the page says it in the person's language) */
export const RECOMMENDED_FULL = `You can have ${RECOMMENDED_PICTURES_MAX} recommended pictures: take the mark off one first.`;

/** The part of an account that says whether it is verified: the verified logins on the server (`firebaseUids`), `protected` as the page gets it. */
export interface Verifiable {
  firebaseUids?: unknown;
  protected?: boolean;
}

export class AccountLimits {
  /** Why one more picture of an owner who has `has` recommended ones may not be recommended, or ''. It is for everybody, publishers and admins too. */
  static recommendedError(has: number): string {
    return has < RECOMMENDED_PICTURES_MAX ? '' : RECOMMENDED_FULL;
  }

  /** How many pictures that are not public a verified account that is no publisher can have. */
  static privateMax(licensed: boolean): number {
    return licensed ? LICENSE_PRIVATE_PICTURES : PRIVATE_PICTURES_MAX;
  }

  /** The reason a verified account of this level may not have one more picture that is not public when it has `has` of them, or ''. A publisher and an admin have no limit. */
  static privateError(level: UserLevel, visibility: string | undefined, has: number, licensed = false): string {
    const max = AccountLimits.privateMax(licensed);
    if (UserLevels.mayPublish(level) || !JigsawVisibilities.restricted(visibility) || has < max) return '';
    return `You can have ${max} pictures that are not public: delete one to add another.`;
  }

  /** When an account that last made a picture public by its license at `publishedAt` may make the next one, or null when it may now. */
  static publishAgainAt(publishedAt: number | undefined, now: number): number | null {
    return publishedAt !== undefined && now < publishedAt + LICENSE_PUBLISH_EVERY_MS ? publishedAt + LICENSE_PUBLISH_EVERY_MS : null;
  }

  /** The account has a verified login. */
  static verified(account: Verifiable | null | undefined): boolean {
    return !!account && (account.protected === true || (Array.isArray(account.firebaseUids) && account.firebaseUids.length > 0));
  }

  /** Whether "public" and "in a package" can apply to what an account has (the filters of My pictures): not for one with no verified login; an admin who is in it has them. */
  static publicApplies(account: Verifiable | null | undefined, admin = false): boolean {
    return admin || AccountLimits.verified(account);
  }

  /** The reason this account may not add a package, or ''. */
  static packageError(account: Verifiable | null | undefined): string {
    return AccountLimits.verified(account) ? '' : 'Only a locked account can add packages: lock the account with user name and password first.';
  }

  /** The reason this account may not have one more uploaded picture when it has `has` of them, or ''. */
  static pictureError(account: Verifiable | null | undefined, has: number): string {
    return AccountLimits.verified(account) || has < UNVERIFIED_PICTURES_MAX ? '' : `An account that is open to everyone can have ${UNVERIFIED_PICTURES_MAX} uploaded pictures: lock it with user name and password, or delete one.`;
  }
}
