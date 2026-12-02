/** What a Share or Challenge button noted before it sent the person to the sign-in page: the page they were on and which button it was. */
export interface ShareWish {
  /** the address of the page (`router.url`) the sign-in comes back to */
  page: string;
  /** the button on that page (its words: Share, Challenge) */
  button: string;
  at: number;
}

/**
 * **A Share or Challenge button goes on by itself when the person comes back from the sign-in page** (decided 2026-12-02): pressing it without an account asks for one (`play-have-account`), and when
 * the person logs in or makes a login there, they come back to the page (`next`) and the share opens at once, with no second press. The button notes the wish on the device before it leaves
 * (`ShareAfterLogin.wish`) and the same button on the same page takes it once the account has a name and there is something to send. **A wish runs out** (`TTL_MS`), so a person who gave up does not meet
 * a share they did not ask for later.
 */
export class ShareAfterLogin {
  static readonly TTL_MS = 10 * 60_000;

  static wish(page: string, button: string, now = Date.now()): ShareWish {
    return { page, button, at: now };
  }

  /** a stored value that is a wish */
  static isWish(value: unknown): value is ShareWish {
    const w = value as Partial<ShareWish> | null;
    return !!w && typeof w === 'object' && typeof w.page === 'string' && typeof w.button === 'string' && typeof w.at === 'number';
  }

  /** whether this button on this page is the one the wish was for, and it has not run out */
  static isFor(wish: ShareWish | null, page: string, button: string, now = Date.now()): boolean {
    return !!wish && wish.page === page && wish.button === button && now - wish.at >= 0 && now - wish.at < ShareAfterLogin.TTL_MS;
  }
}
