// Which account is playing is kept in this browser (its id; the account itself is in the database). The service of the account keeps it, and the header every call carries is read from here too.

const STORED_KEY = 'jigsaw.userId';
/** the account of this browser's visitor who has not given a name (it stays here when another account is chosen, to come back to) */
const ANONYMOUS_KEY = 'jigsaw.anonId';
/** An earlier version made guests: what is kept of one is only to move its rounds into an account. */
const GUEST_KEY = 'jigsaw.guestId';
/** An earlier version kept the user name, which was then the id too. */
const LEGACY_KEY = 'jigsaw.username';

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string | null): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* no storage: it is asked for again the next time */
  }
}

/** The id of the account that plays on this device, or null: none, or no storage. */
export const storedUserId = (): string | null => readKey(STORED_KEY) ?? readKey(LEGACY_KEY);

/** Keeps which account plays (null: nobody). */
export function rememberUserId(id: string | null): void {
  writeKey(LEGACY_KEY, null);
  writeKey(STORED_KEY, id);
}

/** The id of the account without a name that was made for this browser, or null. **It is the key to that account**: it is told to nothing else. */
export const storedAnonymousId = (): string | null => readKey(ANONYMOUS_KEY);
export const rememberAnonymousId = (id: string | null): void => writeKey(ANONYMOUS_KEY, id);

/**
 * ONLY FOR A TEST in a development build (`main.ts`): which account this browser held is forgotten, **once for each mark**, so the next visit is somebody unknown. Only what the browser remembers goes: no account is deleted,
 * and a sign-in stays.
 */
export function forgetAccountsOnce(mark: string): void {
  if (readKey('jigsaw.testFresh') === mark) return;
  for (const key of [STORED_KEY, LEGACY_KEY, ANONYMOUS_KEY, GUEST_KEY]) writeKey(key, null);
  writeKey('jigsaw.testFresh', mark);
}

/** The id of the guest an earlier version made for this browser, or null. */
export const storedGuestId = (): string | null => readKey(GUEST_KEY);
export const forgetGuestId = (): void => writeKey(GUEST_KEY, null);
