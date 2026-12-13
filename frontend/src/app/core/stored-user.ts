import { isBoolean, readSession, writeSession } from './session-storage';

// Which account is playing is kept in this browser (its id; the account itself is in the database). The service of the account keeps it, and the header every call carries is read from here too.

const STORED_KEY = 'jigsaw.userId';
/** the account of this browser's visitor who has not given a name (it stays here when another account is chosen and through a sign-out, to come back to) */
const ANONYMOUS_KEY = 'jigsaw.anonId';
/** the account an admin chose to go into and the sign-in that did, as `<account> <uid>` (it stays through a reload, until another account is chosen or this one is left) */
const ADMIN_INTO_KEY = 'jigsaw.adminInto';
/** the active account, when it needs no sign-in (then none is sent with its calls, `LoginSent`) */
const OPEN_KEY = 'jigsaw.openId';
/** An earlier version made guests: what is kept of one is only to move its rounds into an account. */
const GUEST_KEY = 'jigsaw.guestId';
/** An earlier version kept the user name, which was then the id too. */
const LEGACY_KEY = 'jigsaw.username';
/** kept in the tab while it is loaded again because another tab changed the account */
const FOLLOWS_KEY = 'jigsaw.followsTab';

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

/** An admin's step into an account belongs to the sign-in that took it: another sign-in on this device never has it. */
export interface AdminInto {
  account: string;
  by: string;
}

export function storedAdminInto(): AdminInto | null {
  const [account, by] = (readKey(ADMIN_INTO_KEY) ?? '').split(' ');
  return account && by ? { account, by } : null;
}

export const rememberAdminInto = (into: AdminInto | null): void => writeKey(ADMIN_INTO_KEY, into ? `${into.account} ${into.by}` : null);

export const rememberOpenId = (id: string | null): void => writeKey(OPEN_KEY, id);

/** The active account as far as the sign-in `uid` of a call goes (`LoginSent`). One that is not known to need no sign-in is taken to need it. */
export function activeForLogin(uid: string | null): { id: string | null; open: boolean; entered: boolean } {
  const id = storedUserId();
  const into = storedAdminInto();
  return { id, open: !!id && readKey(OPEN_KEY) === id, entered: !!id && into?.account === id && into.by === uid };
}

/** The id of the guest an earlier version made for this browser, or null. */
export const storedGuestId = (): string | null => readKey(GUEST_KEY);
export const forgetGuestId = (): void => writeKey(GUEST_KEY, null);

/**
 * **Which account is active is one thing for the whole browser**: it is kept on the device and every call goes by what is kept, so a tab that still shows the one before would act as another than it says.
 * `changed` is called when **another** tab changes the account, or an admin's step into it (the browser tells the `storage` event to the other tabs only).
 */
export function onAccountChangedElsewhere(changed: () => void, win: Window = window): void {
  win.addEventListener('storage', (event) => {
    if (event.key !== STORED_KEY && event.key !== ADMIN_INTO_KEY) return;
    writeSession(FOLLOWS_KEY, true);
    changed();
  });
}

/**
 * Whether this tab was loaded again to follow another one, told once. Such a tab takes what is kept and no account by itself: else Switch account in one tab would be undone by the next, which would take up the
 * account of the sign-in again.
 */
export function followsAnotherTab(): boolean {
  const follows = readSession(FOLLOWS_KEY, false, isBoolean);
  if (follows) writeSession(FOLLOWS_KEY, false);
  return follows;
}

