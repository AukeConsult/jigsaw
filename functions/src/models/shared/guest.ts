// **A guest** is somebody who plays without an account: made when a round is started by a person who has chosen no account, remembered on that device only, and kept in a collection of its own
// (`jigsaw-guests`), so a guest is in no list of accounts. A guest plays and does nothing else, its rounds are private, and a guest that is not used for a long time is removed with its rounds.

/** The collection of the guests. */
export const JIGSAW_GUESTS = 'jigsaw-guests';
/** What the id of a guest begins with: no account has a dot in its id, so the two are never taken for each other. */
export const GUEST_ID_PREFIX = 'guest.';
/** The name a guest's rounds carry. */
export const GUEST_NAME = 'Guest';
/** The most rounds a guest can have going at the same time. */
export const GUEST_ROUNDS_MAX = 5;
/** A guest that has not been used for this long is removed, with its rounds (milliseconds: 90 days). */
export const GUEST_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

/** A guest as it is stored. */
export interface GuestSpec {
  /** `guest.` and a long random text: whoever knows it can act as the guest, so it is told to nobody else */
  id: string;
  /** milliseconds since 1970 */
  createdAt: number;
  /** milliseconds since 1970 */
  lastUsedAt: number;
}

/** What a guest may do besides reading: its own rounds (start, move, start over, its table and sound, delete), having a picture's words translated, and saying it is still here. */
const GUEST_WRITES: readonly (readonly [string, RegExp])[] = [
  ['POST', /^\/jigsaw\/[^/]+\/plays\/?$/],
  ['POST', /^\/jigsaw\/[^/]+\/plays\/[^/]+\/restart\/?$/],
  ['PATCH', /^\/jigsaw\/[^/]+\/plays\/[^/]+\/(positions|look)\/?$/],
  ['DELETE', /^\/jigsaw\/[^/]+\/plays\/[^/]+\/?$/],
  ['POST', /^\/jigsaw\/[^/]+\/translate\/?$/],
  ['POST', /^\/jigsaw-guests(\/[^/]+\/used)?\/?$/],
];

export class Guests {
  /** Whether this is the id of a guest. */
  static isId(id: unknown): id is string {
    return typeof id === 'string' && /^guest\.[A-Za-z0-9_-]{24}$/.test(id);
  }

  /** Whether a call a guest makes is one a guest may make: every read, and the few writes of playing. `path` is the one of the API, without `/jigsaw/api`. */
  static mayCall(method: string, path: string): boolean {
    return method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || GUEST_WRITES.some(([m, p]) => m === method && p.test(path));
  }

  /** Why a guest with this many rounds going cannot start another, or ''. */
  static roundsError(going: number): string {
    return going < GUEST_ROUNDS_MAX ? '' : `A guest can have ${GUEST_ROUNDS_MAX} rounds going: finish or delete one, or make an account.`;
  }

  /** A guest last used before this time is to be removed. */
  static unusedBefore(now: number): number {
    return now - GUEST_KEEP_MS;
  }
}
