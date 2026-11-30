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
 * Where a person goes when a login is done. A person who signed in from "Sign in to protect this user" has this login verified for that user at once (they asked for it by pressing that), and goes to the
 * page they were going to, or the account page, where the list of the verified logins is. A person who plays as a user already goes on, and keeps that user (the server says at the first call whether this login may use it). A person who
 * plays as nobody, or as an account without a name (who logs on has an account of their own), and whose login is verified for exactly one user plays as that user; with several, or none, they go to the account page to choose, or to make one with the login.
 */
@Injectable({ providedIn: 'root' })
export class LogonLanding {
  private readonly auth = inject(AuthService);
  private readonly users = inject(JigsawUserService);
  private readonly router = inject(Router);
  private readonly logons = inject(LogonsService);

  /** What the person is on the account page for, as its address says (`LogonReturn`); nothing on another page. */
  private errand(): LogonErrand {
    const url = this.router.url.split('#')[0];
    return LogonReturn.read(url.startsWith(`${ACCOUNT_PAGE}?`) ? this.router.parseUrl(url).queryParams : {});
  }

  /**
   * Where a login that is started here comes back to. A login page is left out: it goes home. **On the account page that a person was sent to on their way somewhere (`?next=`) it is that place**, not the account page:
   * the login goes where the person was going (unless the account is to be locked first: then it is the account page, where that is done).
   */
  here(): string {
    const url = this.router.url.split('#')[0];
    if (url.startsWith('/login')) return '/';
    const { next, lock } = this.errand();
    return next && !lock ? next : url;
  }

  /** The page of the account, where the logins of the user are. */
  accountPage(): string {
    return ACCOUNT_PAGE;
  }

  /** The person is about to sign in to have the login verified for this user (the one who plays now): `go` does it once they are signed in, and goes on to where they were going, else to the account page. */
  intend(userId: string): void {
    try {
      localStorage.setItem(INTENT_KEY, JSON.stringify({ userId, back: this.errand().next, at: Date.now() }));
    } catch {
      /* no storage: the person presses Protect after signing in */
    }
  }

  /**
   * "Sign in with another login": the login that is signed in is signed out and the person goes to the login page. With a user id (a user that has no login yet) the next login is verified for that user, as
   * when the person signs in from "Sign in to protect this user", and whatever comes of the login they are then at the account page or where they were going (`go`). Without one, the
   * person comes back to the page they pressed it on.
   */
  async switchLogin(verifyForUserId?: string): Promise<void> {
    const next = verifyForUserId ? this.accountPage() : this.here();
    if (verifyForUserId) this.intend(verifyForUserId);
    else this.users.leave(); // the account of the login that goes is let go with it
    await this.auth.logout();
    await this.router.navigate(['/login'], { queryParams: { next } });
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
    forgetPlayList();
    clearSession();
    await this.auth.logout();
    location.replace(ACCOUNT_PAGE);
  }

  /** The user the person wanted to protect and where they were going, once (it is forgotten as it is read), or null when there is none or it has run out. */
  private takeIntent(): { userId: string; back: string | null } | null {
    try {
      const raw = localStorage.getItem(INTENT_KEY);
      localStorage.removeItem(INTENT_KEY);
      const wish = raw ? (JSON.parse(raw) as { userId?: unknown; back?: unknown; at?: unknown }) : null;
      if (!wish || typeof wish.userId !== 'string' || typeof wish.at !== 'number' || Date.now() - wish.at >= INTENT_MS) return null;
      return { userId: wish.userId, back: LogonReturn.isLocalPath(wish.back) ? wish.back : null };
    } catch {
      return null;
    }
  }

  async go(next: string | null): Promise<void> {
    const active = await this.users.load();
    // in place of the login page, so Back from where the person lands does not come to it
    const to = async (url: string, queryParams: Record<string, string | number> = {}) => void (await this.router.navigate([url], { queryParams, replaceUrl: true }));
    const onward = async (url: string) => void (await this.router.navigateByUrl(url, { replaceUrl: true }));
    // a login that was started to verify the user (the one the person has chosen on this device: a link from outside cannot make a login verified for another user): it is verified for the user when nothing
    // protects it yet. Locked, the person goes where they were going; else to the account page, which says how it stands (and still knows where they were going)
    const wish = this.takeIntent();
    if (active && wish?.userId === active.id) {
      const locked = active.protected || (await this.verify(active.id));
      if (!wish.back) return to(ACCOUNT_PAGE);
      return locked ? onward(wish.back) : to(ACCOUNT_PAGE, { next: wish.back, lock: 1 });
    }
    const linked = this.auth.linked();
    // nobody, or an account without a name: not what somebody who logs on came for, so the account of the login takes its place (nothing is moved to it, and the one without a name stays on this device)
    const nobody = !active || !!active.anonymous;
    if (nobody && linked.length === 1 && !(await this.users.selectById(linked[0].id))) return onward(this.auth.landingPath(next));
    // to the account page, where the accounts are chosen (it goes on to `next` once one plays)
    if (nobody && linked.length !== 1) return to(ACCOUNT_PAGE, next ? { next } : {});
    await onward(this.auth.landingPath(next));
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
