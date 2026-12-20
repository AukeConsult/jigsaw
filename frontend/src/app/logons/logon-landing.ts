import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tr } from '../core/i18n';
import { refusalText } from '../core/reason';
import { clearSession } from '../core/session-storage';
import { JigsawUserService } from '../jigsaw/jigsaw-user.service';
import { forgetPlayList } from '../../play/play-list-filter';
import { forgetFeedFilters } from '../../play/play-feed-filters';
import { LinkCodes, LogonErrand, LogonReturn } from '../models/shared/logon';
import { AuthService } from './auth.service';
import { LogonsService } from './logons.service';

/** Where the wish to verify the login for the user is kept between pressing "Sign in to protect this user" and being signed in (an e-mail link opens in another tab, so it is on the device, not in the tab), it runs out. */
const INTENT_KEY = 'jigsaw.protectAfterLogin';
const INTENT_MS = 30 * 60_000;
/** Where a link code is kept until the person is signed in (from a link, or typed on the sign-in page; on the device, as the wish above), as long as a code works. */
const CODE_KEY = 'jigsaw.linkCode';

function readHeld(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(CODE_KEY) ?? 'null') as { code?: unknown; at?: unknown } | null;
    return kept && typeof kept.code === 'string' && typeof kept.at === 'number' && Date.now() - kept.at < LinkCodes.MINUTES * 60_000 ? kept.code : null;
  } catch {
    return null;
  }
}

/** The page of the account, where the logins of the user are: where a login that was started to verify one ends. */
const ACCOUNT_PAGE = '/play/account';
/**
 * **The one place that says what happens round a logon.** There is one sign-in (`/login`), and one page where an account is chosen (`/play/account`). What a person was doing is carried in the address of those
 * pages (`?next=`, `?lock=1`: `LogonReturn`).
 *
 * **Logging on chooses only when there is something to choose**: what played before is let go, and then **a login with several accounts has none play** (no admin is inside one either): the person chooses on the
 * account page, which then goes back to where they were going. **A login with exactly one account plays it at once**, and **a login with no account has one made from it at once**
 * (`JigsawUserService.createForLogin`) and plays; the person goes where they were going. **And** a logon that was started to lock the account that plays ("Lock this account"): that account was chosen already, so it
 * is verified for the login, and stays.
 */
@Injectable({ providedIn: 'root' })
export class LogonLanding {
  private readonly auth = inject(AuthService);
  private readonly users = inject(JigsawUserService);
  private readonly router = inject(Router);
  private readonly logons = inject(LogonsService);

  /** the link code that waits to be used */
  readonly held = signal(readHeld());
  /** why the last code that was used was not taken ('' when it was) */
  readonly codeError = signal('');

  /** A code to use once the person is signed in (nothing is kept of a text that is no code). */
  holdCode(code: string): void {
    if (LinkCodes.error(code)) return this.takeCode();
    this.held.set(code);
    try {
      localStorage.setItem(CODE_KEY, JSON.stringify({ code, at: Date.now() }));
    } catch {
      /* no storage: the person types it after signing in */
    }
  }

  /** The code is used or given up. */
  takeCode(): void {
    this.held.set(null);
    try {
      localStorage.removeItem(CODE_KEY);
    } catch {
      /* nothing was kept */
    }
  }

  /** The login that is signed in is added to the account of the code, which then plays. Why not, when it is not taken ('' when it is). */
  async useCode(code: string): Promise<string> {
    this.codeError.set('');
    try {
      const { userId } = await this.logons.redeem(code);
      await this.auth.loadLinked();
      await this.users.selectById(userId);
    } catch (err) {
      this.codeError.set(refusalText(err, tr('logons.userLogins.failed', 'That did not work: try again.')));
    }
    return this.codeError();
  }

  /** What the account page that is open was asked for (`LogonReturn`); nothing on another page. */
  private errand(): LogonErrand {
    const url = this.router.url.split('#')[0];
    return LogonReturn.read(url.startsWith(`${ACCOUNT_PAGE}?`) ? this.router.parseUrl(url).queryParams : {});
  }

  /** What a link from the account page to the sign-in carries, so the logon comes back to the same errand. */
  errandQuery(): { next?: string; lock?: string } {
    return LogonReturn.query(this.errand());
  }

  /**
   * **The way of the dialogs that needs a sign-in** (`play-have-account`, D1 Log on with password and D3.B): to the sign-in page, to log in (`login`) or on creating the sign-in (`signup`, from which the account is made at once),
   * and back to `query.next` when it is done. Every page that asks the question sends the person this way, so it is here once. Without `query` it is what the account page that is open was asked for.
   */
  async toLogin(how: 'login' | 'signup', query: { next?: string; lock?: string } = this.errandQuery()): Promise<void> {
    await this.router.navigate(['/login'], { queryParams: { ...query, ...(how === 'signup' ? { signup: '1' } : {}) } });
  }

  /** The person is about to sign in to have the login verified for this user (the one who plays now): `go` does it once they are signed in. */
  intend(userId: string): void {
    try {
      localStorage.setItem(INTENT_KEY, JSON.stringify({ userId, at: Date.now() }));
    } catch {
      /* no storage: the person presses Protect after signing in */
    }
  }

  /**
   * "Use another sign-in" on an account that no login locks yet: the login that is signed in is signed out and the person goes to the login page; the next login is verified for that account, as when the
   * person signs in from "Add a password".
   */
  async switchLogin(verifyForUserId: string): Promise<void> {
    const queryParams = this.errandQuery();
    this.intend(verifyForUserId);
    await this.auth.logout();
    await this.router.navigate(['/login'], { queryParams });
  }

  /**
   * **Signed out is signed out**: the login, the account that plays, what the home page is filtered by and what is kept for the session. The app is then loaded again on the account page, so nothing that was
   * read for the one who left stays in memory. **The account without a name of this browser stays** (its id, and the keys of the private links opened here), so the person finds what they did without a name
   * again, **and a sign-out falls back to it** (decided 2026-12-02: by definition a person who signs out is the visitor without a name again; when this browser has none, nobody plays and none is made until one is needed). (Choosing another account is not signing out.)
   */
  async signOut(): Promise<void> {
    this.users.leave();
    await this.users.resumeAnonymous(); // by definition a person who signs out falls back to the account without a name this browser has (none is made for it: that is when one is needed)
    this.takeIntent();
    this.takeCode();
    this.auth.forgetEmail();
    forgetPlayList();
    forgetFeedFilters();
    clearSession();
    await this.auth.logout();
    location.replace(ACCOUNT_PAGE);
  }

  /** The user the person wanted to protect, once (it is forgotten as it is read), or null when there is none or it has run out. */
  private takeIntent(): string | null {
    try {
      const raw = localStorage.getItem(INTENT_KEY);
      localStorage.removeItem(INTENT_KEY);
      const wish = raw ? (JSON.parse(raw) as { userId?: unknown; at?: unknown }) : null;
      return wish && typeof wish.userId === 'string' && typeof wish.at === 'number' && Date.now() - wish.at < INTENT_MS ? wish.userId : null;
    } catch {
      return null;
    }
  }

  /** A logon is done: what happens now (see the head of this class). `errand`: what the sign-in page was asked for. */
  async go(errand: LogonErrand): Promise<void> {
    const active = await this.users.load();
    // in place of the login page, so Back from where the person lands does not come to it
    const account = async (queryParams: Record<string, string>) => void (await this.router.navigate([ACCOUNT_PAGE], { queryParams, replaceUrl: true }));
    // a login that was started to verify the user (the one the person has chosen on this device: a link from outside cannot make a login verified for another user): it is verified for the user when nothing
    // protects it yet. Locked, the person goes where they were going; else to the account page, which says how it stands
    const wish = this.takeIntent();
    if (active && wish === active.id) {
      const locked = active.protected || (await this.verify(active.id));
      if (locked && errand.next) return void (await this.router.navigateByUrl(errand.next, { replaceUrl: true }));
      return account(LogonReturn.query(errand));
    }
    // a code that waits is used first, so no account is made for a login that is to be added to one: the account of the code plays. A code that is not taken is said on the account page, and no account is made
    const code = this.held();
    if (code) {
      this.takeCode();
      this.users.leave();
      if (!(await this.useCode(code)) && errand.next) return void (await this.router.navigateByUrl(errand.next, { replaceUrl: true }));
      return account(LogonReturn.query(errand));
    }
    // what played before is let go (the account without a name stays on this device); then the login gives the account, or the person chooses when there are several
    this.users.leave();
    // **the one exception besides locking: a login that has no account gets one at once**, made from the login (its name, the language of the browser), verified for it, and it plays: the person goes where they were going.
    // When it could not be made the person is on the account page, which has the way to make it by hand
    if (!this.auth.linked().length && !(await this.users.createForLogin()) && errand.next) return void (await this.router.navigateByUrl(errand.next, { replaceUrl: true }));
    // **a login with exactly one account plays it at once**: there is nothing to choose, so the person goes where they were going (or sees the account, with no next)
    const only = this.auth.linked();
    if (only.length === 1 && !(await this.users.selectById(only[0].id)) && errand.next) return void (await this.router.navigateByUrl(errand.next, { replaceUrl: true }));
    await account(LogonReturn.query(errand));
  }

  /** Verifies the login that is signed in for the user. False when it could not be done (the person can press Protect on the page). */
  private async verify(userId: string): Promise<boolean> {
    try {
      await this.logons.link(userId);
      await this.users.refresh();
      await this.auth.loadLinked();
      return true;
    } catch {
      return false;
    }
  }
}
