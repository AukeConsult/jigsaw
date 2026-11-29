// **A guest** is what an earlier version made for somebody who played without an account (now an anonymous account, `anonymous.ts`). No guest is made any more; the ones that are there have their rounds moved into the
// account of their device, and are removed when they have not been used for a long time.

/** The collection of the guests. */
export const JIGSAW_GUESTS = 'jigsaw-guests';
/** What the id of a guest begins with: no account has a dot in its id, so the two are never taken for each other. */
export const GUEST_ID_PREFIX = 'guest.';
/** A guest that has not been used for this long is removed, with its rounds (milliseconds: 90 days). */
export const GUEST_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

/** A guest as it is stored. */
export interface GuestSpec {
  /** `guest.` and a long random text: whoever knows it can take its rounds, so it is told to nobody else */
  id: string;
  /** milliseconds since 1970 */
  createdAt: number;
  /** milliseconds since 1970 */
  lastUsedAt: number;
}

export class Guests {
  /** Whether this is the id of a guest. */
  static isId(id: unknown): id is string {
    return typeof id === 'string' && /^guest\.[A-Za-z0-9_-]{24}$/.test(id);
  }

  /** A guest last used before this time is to be removed. */
  static unusedBefore(now: number): number {
    return now - GUEST_KEEP_MS;
  }
}
