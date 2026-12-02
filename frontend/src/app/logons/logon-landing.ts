import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { clearSession } from '../core/session-storage';
import { JigsawUserService } from '../jigsaw/jigsaw-user.service';
import { forgetPlayList } from '../../play/play-list-filter';
import { LogonErrand, LogonReturn } from '../models/shared/logon';
import { AuthService } from './auth.service';
import { LogonsService } from './logons.service';

/** Where the wish to verify the login for the user is kept between pressing "Sign in to protect this user" and being signed in (an e-mail link opens in another tab, so it is on the device, not in the tab), it runs out. */
const INTENT_KEY = 'jigsaw.protectAfterLogin';
const INTENT_MS = 30 * 60_000;
/** The page of the account, where the logins of the user are: where a login that was started to verify one ends. */
const ACCOUNT_PAGE = '/play/account';
/**
 * **The one place that says what happens round a logon.** There is one sign-in (`/login`), and one page where an account is chosen (`/play/account`). What a person was doing is carried in the address of those
 * pages (`?next=`, `?lock=1`: `LogonReturn`).
 *
 * **Logging on chooses nothing**: when it is done no account plays and no admin is inside one, and the person chooses on the account page, which then goes back to where they were going. The one exception is a
 * logon that was started to lock the account that plays ("Lock this account"): that account was chosen already, so it is verified for the login, and stays.
 */
@Injectable({ providedIn: 'root' })
export class LogonLanding {
  private readonly auth = inject(AuthService);
  private readonly users = inject(JigsawUserService);
  private readonly router = inject(Router);
  private readonly logons = inject(LogonsService);

  /** What the account page that is open was asked for (`LogonReturn`); nothing on another page. */
  private errand(): LogonErrand {
    const url = this.router.url.split('#')[0];
    return LogonReturn.read(url.startsWith(`${ACCOUNT_PAGE}?`) ? this.router.parseUrl(url).queryParams : {});
  }

  /** What a link from the account page to the sign-in carries, so the logon comes back to the same errand. */
  errandQuery(): { next?: string; lock?: string } {
    return LogonReturn.query(this.errand());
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
   * "Sign in with another login": the login that is signed in is signed out and the person goes to the login page. With a user id (a user that has no login yet) the next login is verified for that user, as
   * when the person signs in from "Sign in to protect this user"; without one, the account of the login that goes is let go with it.
   */
  async switchLogin(verifyForUserId?: string): Promise<void> {
    const queryParams = this.errandQuery();
    if (verifyForUserId) this.intend(verifyForUserId);
    else this.users.leave();
    await this.auth.logout();
    await this.router.navigate(['/login'], { queryParams });
  }

  /**
   * **Signed out is signed out**: the login, the account that plays, what the home page is filtered by and what is kept for the session. The app is then loaded again on the account page, so nothing that was
   * read for the one who left stays in memory. **The account without a name of this browser stays** (its id, and the keys of the private links opened here), so the person finds what they did without a name
   * again: it is not taken up by itself, but by going on without logging on. (Choosing another account is not signing out.)
   */
  async signOut(): Promise<void> {
    this.users.leave();
    this.takeIntent();
    this.auth.forgetEmail();
    this.auth.forgetRedirect();
    forgetPlayList();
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

  /**
   * The app starts, perhaps coming back from Google (a sign-in made on this page, `AuthService.signInWithGoogle` in an installed app): it is finished as every logon is. **What played before is let go at once**,
   * before the page that is opened can use it: logging on chooses nothing. `errand`: what the sign-in page was asked for, read from the address as the app started.
   */
  async completeRedirect(errand: LogonErrand): Promise<void> {
    if (!this.auth.expectsRedirect()) return;
    this.users.leave();
    if (await this.auth.finishRedirect()) await this.go(errand);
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
    // logging on chooses nothing: what played before is let go (the account without a name stays on this device), and the person chooses
    this.users.leave();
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
