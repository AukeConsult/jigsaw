// **An anonymous account** is the account of a visitor who has not said who they are: made by the server when the visitor first needs one (a round, a picture of their own), with a UID the database makes like for any account,
// and kept on that device. **It is an ordinary account that is not verified, with the same rights and limits; its name and its alias are just empty** (which is what says it is one). Giving it a name and an alias is the
// same change as for any account, under the same UID. Two things differ, because there is nobody to show: it is not in the list of accounts to choose from, and one that is not used for a long time is removed with all it has.

/** An anonymous account that has not been used for this long is removed, with all it has (milliseconds: 30 days). */
export const ANONYMOUS_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export class Anonymous {
  /** Neither a name nor an alias has been given. */
  static is(account: { name?: string; username?: string } | null | undefined): boolean {
    return !!account && account.name === '' && account.username === '';
  }

  /** How long an unused one is kept (milliseconds): `ANONYMOUS_KEEP_MS`, or what a test says in seconds (the setting `ANONYMOUS_KEEP_SECONDS`, never set where people use the app). */
  static keepMs(testSeconds?: string): number {
    const seconds = Number(testSeconds);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : ANONYMOUS_KEEP_MS;
  }

  /** An account last used before this time is to be removed. */
  static unusedBefore(now: number, keepMs = ANONYMOUS_KEEP_MS): number {
    return now - keepMs;
  }
}
