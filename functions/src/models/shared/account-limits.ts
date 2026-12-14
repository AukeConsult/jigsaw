// What an account is limited to. A **user** (verified, but no publisher) has at most a number of pictures that are not public: private and hidden together, since it can make no other kind. First, an account that is NOT verified: Verified means it has a verified login. An account that is not verified plays the pictures that are publicly available like anybody; it cannot
// add packages (get or buy them), and it has at most a few uploaded pictures at a time. What it already has stays: only new ones are stopped. An admin is not stopped (the API asks that first).
// **The full license** (`payment.ts`) gives a verified account room for many more pictures that are not on the front page.

import { JigsawVisibilities } from './jigsaw-settings';
import { UserLevel, UserLevels } from './user-level';
import { REASONS, Reasons } from './reasons';

/** how many uploaded pictures an account that is not verified can have (pictures and ready jigsaws; deleting one makes room) */
export const UNVERIFIED_PICTURES_MAX = 5;

/** how many pictures that are not public (private or hidden) a verified account that is not a publisher can have; deleting one makes room */
export const PRIVATE_PICTURES_MAX = 100;
/** the same with the full license */
export const LICENSE_PRIVATE_PICTURES = 250;
/** The part of an account that says whether it is verified: the verified logins on the server (`firebaseUids`), `protected` as the page gets it. */
export interface Verifiable {
  firebaseUids?: unknown;
  protected?: boolean;
}

export class AccountLimits {
  /** How many pictures that are not public a verified account that is no publisher can have. */
  static privateMax(licensed: boolean): number {
    return licensed ? LICENSE_PRIVATE_PICTURES : PRIVATE_PICTURES_MAX;
  }

  /** The reason a verified account of this level may not have one more picture that is not public when it has `has` of them, or ''. A publisher and an admin have no limit. */
  static privateError(level: UserLevel, visibility: string | undefined, has: number, licensed = false): string {
    const max = AccountLimits.privateMax(licensed);
    if (UserLevels.mayPublish(level) || JigsawVisibilities.onFrontPage(visibility) || has < max) return '';
    return Reasons.say('privateFull', { max: max });
  }

  /** The account has a verified login. */
  static verified(account: Verifiable | null | undefined): boolean {
    return UserLevels.locked(account);
  }

  /** Whether "public" and "in a package" can apply to what an account has (the filters of My pictures): not for one with no verified login; an admin who is in it has them. */
  static publicApplies(account: Verifiable | null | undefined, admin = false): boolean {
    return admin || AccountLimits.verified(account);
  }

  /**
   * Whether the account has a public page of its own (`/play/<alias>/…`, its feed and the games on its pictures): **only one with a verified login**. An account without one keeps private pictures, to try things
   * out and to play among themselves, and plays what is public like anybody.
   */
  static hasFeed(account: Verifiable | null | undefined): boolean {
    return AccountLimits.verified(account);
  }

  /** The reason this account may not add a package, or ''. */
  static packageError(account: Verifiable | null | undefined): string {
    return AccountLimits.verified(account) ? '' : REASONS.packagesLocked;
  }

  /** The reason this account may not have one more uploaded picture when it has `has` of them, or ''. */
  static pictureError(account: Verifiable | null | undefined, has: number): string {
    return AccountLimits.verified(account) || has < UNVERIFIED_PICTURES_MAX ? '' : Reasons.say('openPictures', { max: UNVERIFIED_PICTURES_MAX });
  }
}
