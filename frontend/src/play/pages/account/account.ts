import { Location } from '@angular/common';
import { goBack } from '../../go-back';
import { HaveAccount } from '../../components/have-account/have-account';
import { OpenAccounts } from '../../components/open-accounts/open-accounts';
import { Component, OnDestroy, OnInit, effect, inject, signal, untracked, computed } from '@angular/core';
import { DeleteAccount } from '../../../app/jigsaw/delete-account/delete-account';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { AccountAvatar } from '../../../app/jigsaw/account-avatar/account-avatar';
import { LanguageField } from '../../../app/jigsaw/language-field/language-field';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { LanguageService } from '../../../app/core/language.service';
import { AuthService } from '../../../app/logons/auth.service';
import { LogonLanding } from '../../../app/logons/logon-landing';
import { MyLogonUsers } from '../../../app/logons/my-logon-users/my-logon-users';
import { UserLogins } from '../../../app/logons/user-logins/user-logins';
import { JigsawUserSpec, USERNAME_MAX, USERNAME_MIN, USER_BIO_MAX, USER_NAME_MAX } from '../../../app/models/shared/jigsaw-user';
import { AccountEdit } from '../../../app/jigsaw/account-edit';
import { SOCIAL_LINKS_MAX, SOCIAL_LINK_MAX, SocialLinks } from '../../../app/models/shared/social-links';
import { LicenseCard } from '../../../app/payments/license-card/license-card';
import { LogonReturn } from '../../../app/models/shared/logon';
import { UseCode } from '../../../app/logons/use-code/use-code';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';
import { SocialIcons } from '../../../app/jigsaw/social-icons/social-icons';
import { LinkIcon } from '../../../app/jigsaw/social-icons/link-icon';

/**
 * The page of the route `/play/account`, who is on and everything about the user's account: **the app's own page, made of the real shared components** (`app-my-logon-users`, what a signed-in login can do about the accounts: play as one, make a new one, delete one, add the
 * login to one with a link code; `app-user-logins`, the logins verified for the account that plays; and `app-account-avatar`) An account that plays is a column of
 * cards: who plays (with Switch account beside it), the profile and the language and country (which save by themselves: nothing is pressed to open them), the sign-in (with Sign out) and what more there is.
 */
@Component({
  selector: 'play-account',
  imports: [TranslocoDirective, RouterLink, AccountAvatar, LanguageField, MyLogonUsers, UserLogins, HaveAccount, OpenAccounts, DeleteAccount, LicenseCard, UseCode, AccountLink, SocialIcons, LinkIcon],
  providers: [provideTranslocoScope('play', 'userLevels'), AccountEdit],
  host: { class: 'd-block' },
  templateUrl: './account.html',
})
export class PlayAccount implements OnInit, OnDestroy {
  protected readonly auth = inject(AuthService);
  protected readonly landing = inject(LogonLanding);
  protected readonly users = inject(JigsawUserService);
  /** the account that plays when it has a name (a visitor without one sees the page of choosing and making an account) */
  protected readonly named = computed(() => (this.users.anonymous() ? null : this.users.user()));
  /** whether the page is a white card: an account that plays, or a sign-in; the question of somebody who is not signed in has no frame */
  protected readonly framed = computed(() => !!this.named() || !!this.auth.user());
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  protected readonly edit = inject(AccountEdit);
  protected readonly language = inject(LanguageService);
  /** the countries by name, in the language the app is shown in (read from the service; none until it has answered) */
  protected readonly countries = computed(() => this.language.namedCountries());
  protected readonly usernameMin = USERNAME_MIN;
  protected readonly usernameMax = USERNAME_MAX;

  /** the list of the guest accounts is shown, for somebody signed in who has asked for it */
  protected readonly guestsShown = signal(false);

  protected readonly ready = signal(false);
  /** `start`: a new person says their name (or, signed in, has the box of the accounts of the login); `choose`: the list of the accounts */
  protected readonly mode = signal<'start' | 'choose'>('start');
  /** the accounts the signed-in login is verified for: not in the list to press a name in (they are in their own box) */
  protected readonly mineIds = computed(() => this.auth.linked().map((u) => u.id));
  protected readonly nameMax = USER_NAME_MAX;
  protected readonly bioMax = USER_BIO_MAX;
  protected readonly linksMax = SOCIAL_LINKS_MAX;
  protected readonly linkMax = SOCIAL_LINK_MAX;
  /** the address others are given for the account (`/play/<alias>`), as it is read */
  protected readonly publicAddress = (alias: string) => `${window.location.host}/play/${alias}`;
  protected readonly facebookMe = SocialLinks.FACEBOOK_ME;
  /** the account has a link to Facebook already: the way to find the address is not offered then */
  protected readonly hasFacebook = (me: JigsawUserSpec) => (me.links ?? []).some((link) => SocialLinks.service(link).name === 'Facebook');
  /** An account the person chose but cannot play as, and why: nobody is signed in, or the login that is signed in is not verified for it. Nothing was switched. */
  protected readonly blocked = signal<{ name: string } | null>(null);

  /** the account that is asked about before it is deleted (kept here, not read from who plays: the question stays while the account goes) */
  protected readonly deleting = signal<JigsawUserSpec | null>(null);
  protected readonly saveWaiting = () => this.edit.flush();
  /** what the person was sent here for, as the address says it now (the page stays when only the query changes) */
  protected readonly errand = toSignal(inject(ActivatedRoute).queryParams.pipe(map((query) => LogonReturn.read(query))), { initialValue: LogonReturn.read({}) });

  constructor() {
    // a link with a code (`LinkCodes.path`): the code is kept until it is used, also over a sign-in
    const code = inject(ActivatedRoute).snapshot.queryParamMap.get('code');
    if (code) {
      this.landing.holdCode(code);
      // it is kept now, so it goes out of the address: a reload or Back does not bring a used code back
      void this.router.navigate([], { queryParams: { code: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    // sent here from a page, to log on or to lock the account (`LogonReturn`): back there as soon as that is done, which takes a choice here. In place of this page, so Back there does not come here to be sent on
    effect(() => {
      const back = LogonReturn.back(this.errand(), this.users.acting());
      if (back) untracked(() => void this.router.navigateByUrl(back, { replaceUrl: true }));
    });
    // the edit page of the account that plays is open as soon as there is one (and again for another account)
    let editedId: string | null = null;
    effect(() => {
      const id = this.named()?.id ?? null;
      if (id === editedId) return;
      editedId = id;
      untracked(() => (id ? this.edit.open() : this.edit.editing.set(false)));
    });
  }

  /** What is waiting in the edit page is saved when the page is left (there is no Close to press). */
  ngOnDestroy(): void {
    void this.edit.close();
  }

  async ngOnInit(): Promise<void> {
    try {
      await this.auth.ready;
      // a locked account nobody is signed in with is let go: the page is then that of somebody who is signed out
      await this.users.load();
      if (!this.auth.user() && this.users.user() && !this.users.acting()) this.users.leave();
      // a person who is not signed in sees the accounts to choose from; a signed-in person sees the box of their accounts first
      if (!this.auth.user()) this.mode.set('choose');
    } catch {
      /* the page is shown as for somebody signed out */
    } finally {
      this.ready.set(true);
    }
  }

  /**
   * An account was picked from the list: the person plays as it (`JigsawUserService.playAs` says who may: an open account, one the login is verified for, or any for an admin). A person who is not signed in is sent to the
   * login page, and comes back here; one whose login may not is told so (`blocked`) and stays as they are.
   */
  protected async pick(user: JigsawUserSpec): Promise<void> {
    this.blocked.set(null);
    const result = await this.users.playAs(user);
    if (result === 'logon') await this.router.navigate(['/login'], { queryParams: { ...this.landing.errandQuery(), notice: 'needlogin' } }); // the login page says the account is locked, and the person comes back to this page
    else if (result === 'blocked') this.blocked.set({ name: user.name });
  }

  /** The account is deleted: nothing of it is left to show, so home. */
  protected async deleted(): Promise<void> {
    this.deleting.set(null);
    await this.router.navigateByUrl('/');
  }

  /** Stop playing as this account, to choose another (the account stays, with its rounds and jigsaws). */
  protected leave(): void {
    this.deleting.set(null);
    this.users.leave();
    this.edit.editing.set(false);
    this.mode.set('choose');
  }

  /**
   * The question was answered with a way that needs no sign-in (`play-have-account`). **Play anonymously**: the account without a name this browser had plays again, with what was done with it, and the person goes
   * on (`next`, else home). **A guest account was made, or an open account chosen** (an account with a name plays now): the person goes to `next`, or stays, and the page shows the account.
   */
  protected async continued(): Promise<void> {
    await this.users.resumeAnonymous();
    const next = this.errand().next;
    if (next && !next.startsWith('/jigsaw')) return void (await this.router.navigateByUrl(next)); // (not a page of the admin: that needs an account)
    if (this.users.anonymous() || !this.users.user()) await this.router.navigateByUrl('/');
  }

  /** Cancel on the question (D1): back to the page the person came from, with no account made (the account page of somebody who is not signed in has no Continue anonymously: it was only a way home). */
  protected cancel(): void {
    goBack(this.location, this.router);
  }

  /** The way that needs a sign-in (`play-have-account`): the sign-in page, on creating one or to log in, and back here with what the page was asked for. */
  protected toLogin(how: 'login' | 'signup'): Promise<void> {
    return this.landing.toLogin(how);
  }

  /**
   * "Add a password" of the warning at the top of an account with none. Somebody signed in: down to the card Sign-in, which has the buttons for their login. Nobody signed in: the card is not there, so the sign-in page
   * (and back here with what the page was asked for).
   */
  protected addPassword(me: JigsawUserSpec): void {
    if (this.auth.user()) return void document.getElementById('sign-in')?.scrollIntoView({ behavior: 'smooth' });
    this.landing.intend(me.id);
    void this.router.navigate(['/login'], { queryParams: this.landing.errandQuery() });
  }

  /** Whether the account will have a picture: a new one chosen, or the one it has and that is not taken away. */
  protected hasPicture(me: JigsawUserSpec): boolean {
    const chosen = this.edit.picture();
    return chosen === undefined ? !!me.pictureAt : !!chosen;
  }

  /** Sign out (`LogonLanding.signOut`): what is waiting in the edit page is saved first, as the account it belongs to. */
  protected async logout(): Promise<void> {
    await this.edit.close();
    await this.landing.signOut();
  }
}
