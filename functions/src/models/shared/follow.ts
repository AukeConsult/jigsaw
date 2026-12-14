import { JigsawVisibilities } from './jigsaw-settings';
// Following: an account follows another account, or one picture of another account, to have it on its own home page. Kept in the collection `jigsaw-follows`, one document for each follower and what is followed,
// so pressing Follow twice is the same as pressing it once, and Unfollow is deleting the document. **Who follows whom is told to nobody but the follower**, and the followed are not notified. A follow goes when
// what it names is deleted (the picture, or the account), and when the follower is. A follower's follows are asked for by the follower, and the follows of something by what is followed (one equality each, so no composite index).

/** The Firestore collection that holds the follows. */
export const JIGSAW_FOLLOWS = 'jigsaw-follows';

/** What can be followed. A package cannot: following the account that made it brings it along. */
export const FOLLOW_KINDS = ['account', 'picture'] as const;
export type FollowKind = (typeof FOLLOW_KINDS)[number];

/** A follow as it is kept. */
export interface JigsawFollow {
  /** who follows */
  userId: string;
  kind: FollowKind;
  /** the account or the picture that is followed */
  targetId: string;
  /** milliseconds since 1970 */
  createdAt: number;
}

/** What one person follows: the ids of the accounts and of the pictures. */
export interface Followed {
  accounts: ReadonlySet<string>;
  pictures: ReadonlySet<string>;
}

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export class Follows {
  /** somebody who follows nothing, and everybody who is not logged on */
  static readonly NOTHING: Followed = { accounts: new Set(), pictures: new Set() };

  static isKind(value: unknown): value is FollowKind {
    return FOLLOW_KINDS.includes(value as FollowKind);
  }

  /** The id of the document: who follows, the kind and what is followed, with a `~` between (not a character an id has). */
  static idOf(userId: string, kind: FollowKind, targetId: string): string {
    return `${userId}~${kind}~${targetId}`;
  }

  /** The reason this follow is not allowed, or ''. */
  static error(userId: unknown, kind: unknown, targetId: unknown): string {
    if (typeof userId !== 'string' || !ID.test(userId)) return 'Say who you are: a follow belongs to an account.';
    if (!Follows.isKind(kind)) return 'Only an account or a picture can be followed.';
    if (typeof targetId !== 'string' || !ID.test(targetId)) return 'Not an id.';
    if (kind === 'account' && targetId === userId) return 'An account does not follow itself.';
    return '';
  }

  /** The follow as it is kept: only the known fields. */
  static stored(userId: string, kind: FollowKind, targetId: string, createdAt: number): JigsawFollow {
    return { userId, kind, targetId, createdAt };
  }

  /** What these follows name. */
  static of(follows: readonly Pick<JigsawFollow, 'kind' | 'targetId'>[]): Followed {
    const named = (kind: FollowKind) => new Set(follows.filter((f) => f.kind === kind).map((f) => f.targetId));
    return { accounts: named('account'), pictures: named('picture') };
  }

  /**
   * **Whether a picture is worth following by itself** (its Follow button, its mark of a followed account, and the follow that playing it from a feed gives): it is owner public and in no package.
   * One on the front page is on everybody's home page already, and a private or hidden one is not reached by following.
   */
  static worthFollowing(picture: { visibility?: string; packageId?: string }): boolean {
    return JigsawVisibilities.listedAlone(picture) && !JigsawVisibilities.onFrontPage(picture.visibility);
  }

  /**
   * **Whether a picture or a package is on the follower's home page because of a follow**: the account it is from is followed, or (a picture) the picture itself. **Never a private or hidden one**: following gives
   * what is public and owner public, no more. A picture of a package is not reached this way: it is the package that is had or not.
   */
  static reaches(followed: Followed, item: { id?: string; ownerUid?: string; visibility?: string; packageId?: string }): boolean {
    if (!JigsawVisibilities.listedAlone(item)) return false;
    return followed.accounts.has(item.ownerUid ?? '') || followed.pictures.has(item.id ?? '');
  }

  /**
   * **What the bookmark on the top of the home page shows: only what comes from what is followed.** As `reaches`, and besides it the pictures of a package of a followed account, which are listed at all only
   * to who has added the package (its tile is then gone, and they are what there is of it).
   */
  static isFrom(followed: Followed, item: { id?: string; ownerUid?: string; visibility?: string; packageId?: string }): boolean {
    return Follows.reaches(followed, item) || (!!item.packageId && !JigsawVisibilities.restricted(item.visibility) && followed.accounts.has(item.ownerUid ?? ''));
  }
}
