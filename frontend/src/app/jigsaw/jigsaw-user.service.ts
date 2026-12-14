import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { tr } from '../core/i18n';
import { AuthService } from '../logons/auth.service';
import { LanguageService, newAccountLanguage } from '../core/language.service';
import { environment } from '../../environments/environment';
import { Anonymous } from '../models/shared/anonymous';
import { LogonAccounts } from '../models/shared/logon';
import { JigsawUserSpec, JigsawUsers, UserEdit, UserSettings } from '../models/shared/jigsaw-user';
import { UserLevel, UserLevels } from '../models/shared/user-level';
import { apiError } from '../core/api-error';
import { followsAnotherTab, forgetGuestId, AdminInto, rememberAdminInto, rememberAnonymousId, rememberOpenId, rememberUserId, storedAdminInto, storedAnonymousId, storedGuestId, storedUserId } from '../core/stored-user';
import { LogonsService } from '../logons/logons.service';
import { savesArrived } from './saves-in-flight';
import { reasonText } from '../core/reason';

/** How long the language waits before it is saved again, when the service could not be reached. */
const LANGUAGE_RETRY_MS = 5000;

/** How many numbers are tried (2, 3, …) for a user name that is taken, before it is given up. */
const ALIAS_TRIES = 50;

/** Why a request about a user failed, in words for the person (the API says why when it can). */
function reasonOf(err: unknown): string {
  const said = apiError(err);
  return said ? reasonText(said) : tr('jigsawUser.couldNotReach', 'Could not reach the server: try again.');
}

/**
 * The user who plays: a person chooses a user name and a name once ("Make a user"), or says the user name they have ("I have a user name"). There is no password:
 * knowing the user name is enough, for now. Which user is playing is kept in this browser (`localStorage`), and the user is read from the database when the page opens.
 */
@Injectable({ providedIn: 'root' })
export class JigsawUserService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService);
  private readonly logons = inject(LogonsService);

  /** the user who is playing now (null: none chosen yet) */
  readonly user = signal<JigsawUserSpec | null>(null);
  private readonly auth = inject(AuthService);
  /**
   * The user who is acting: the one who plays, when nothing more is needed. A user that needs a login (it has verified accounts) is acting only while somebody is signed in with one of them;
   * else the person can only look. Everything that is the user's own (a heart, a round, a change) goes by this, not by `user`.
   */
  readonly acting = computed(() => {
    const user = this.user();
    return user && (this.admin() || JigsawUsers.mayAct(user, this.auth.user()?.uid)) ? user : null; // an admin who has gone into the account acts as it with their own login
  });
  /** The account that plays has neither a name nor an alias yet (`models/shared/anonymous.ts`): an account like any other; the page says "give your name" where it would show one. */
  readonly anonymous = computed(() => !!this.user()?.anonymous);

  /** The person is asked to make an account of the one that plays: the card on the account page, and the notice over the user's own lists (`Anonymous.asksForAccount`). */
  readonly asksForAccount = computed(() => Anonymous.asksForAccount(this.user(), this.auth.linkedRead() ? this.auth.linked() : null));

  /** No account is chosen on this device: one without a name is made when one is needed (`ensure`). (A chosen account that needs a login it has not got is not such a visitor.) */
  mayBecomeAnonymous(): boolean {
    return !this.user() && !storedUserId();
  }

  /** Whether somebody here may have an account from before, and so is asked before a puzzle is started or a picture is saved (`play-have-account`): no account is chosen, or the one that plays has no name. */
  mayHaveAccountElsewhere(): boolean {
    return this.mayBecomeAnonymous() || this.anonymous();
  }

  /** Who rounds are shown for: the account that acts. Null: nobody (yet; a visitor gets an account when a round is started). */
  player(): string | null {
    return this.acting()?.id ?? null;
  }

  /**
   * The account something is done as that needs one (a round is started, a picture is saved): the one that acts, else, while no account is chosen, the one without a name of this browser, **made now when there is none**.
   * Null when a chosen account needs a login first. Asked for twice at once, one is made.
   */
  async ensure(): Promise<string | null> {
    await this.load();
    if (!this.mayBecomeAnonymous()) return this.acting()?.id ?? null;
    this.making ??= this.becomeAnonymous().finally(() => (this.making = null));
    return this.making;
  }
  private making: Promise<string> | null = null;

  /** The account without a name of this browser plays: the one it has, or a new one. */
  private async becomeAnonymous(): Promise<string> {
    const mine = storedAnonymousId();
    const had = mine ? await this.read(mine).catch(() => null) : null;
    const account = had ?? (await firstValueFrom(this.http.post<JigsawUserSpec>(`${environment.jigsawApi}/jigsaw-users/anonymous`, { language: newAccountLanguage() })));
    this.choose(account);
    return account.id;
  }

  /** The account without a name this browser has had plays again, when there is one and no account is chosen; none is made here (that is when one is needed, `ensure`). */
  async resumeAnonymous(): Promise<void> {
    await this.load();
    const mine = storedAnonymousId();
    if (!mine || !this.mayBecomeAnonymous()) return;
    try {
      this.choose(await this.read(mine));
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) rememberAnonymousId(null); // removed after its 30 days
    }
  }

  /** The rounds of a guest an earlier version made for this browser become those of the account without a name, which is made for them. A failure leaves it for the next visit. */
  private async takeGuestRounds(guestId: string): Promise<void> {
    try {
      const userId = await this.becomeAnonymous();
      await savesArrived(); // a move still on its way would be refused once its round is the account's
      const { kept } = await firstValueFrom(this.http.post<{ kept: number }>(`${this.url(userId)}/take-guest`, { guestId }, { headers: { 'X-Jigsaw-User': userId } }));
      if (!kept) forgetGuestId();
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) forgetGuestId(); // no such guest any more
    }
  }

  /**
   * The account of the signed-in login that is a real admin (null: the login is no admin's, or nobody is signed in). The key of an admin is the login itself: the Bearer token that every call carries, and the server
   * sees from it that the login is verified for an admin account (`createGate`). The page knows the same from the session (`AuthService.linked`, each account with its level).
   */
  private readonly adminAccount = computed(() => this.auth.linked().find((u) => UserLevels.isAdmin(UserLevels.of({ level: u.level, protected: true }))) ?? null);
  /** the account an admin chose to go into (`openAs`) and the sign-in that did, as it is kept */
  private readonly into = signal(storedAdminInto());
  /**
   * The sign-in that is there now has stepped into the account that plays, and it is not one of its own. Another sign-in (this device, another tab) never inherits the step. What belongs to the account's own
   * sign-ins is not shown while it is so (the server keeps an admin out of it, and locking the account to the admin's sign-in would take it from its owner).
   */
  readonly steppedIn = computed(() => {
    const into = this.into();
    const me = this.user();
    return !!into && !!me && into.account === me.id && into.by === this.auth.user()?.uid && !this.auth.linked().some((u) => u.id === me.id);
  });
  /** The admin who is in the account that plays (null: nobody is), by `UserLevels.adminInside`: only after choosing to go into it. Worked out each time from what is true now. */
  readonly admin = computed(() => {
    const account = UserLevels.adminInside(this.auth.linked(), this.user(), this.steppedIn() ? this.user()!.id : null);
    return account ? { id: account.id, name: account.name } : null;
  });
  /** What the user who plays may do beyond playing (`UserLevels.of`: it counts only for an account that needs a login). Only for what the page shows: the server decides what is allowed. */
  readonly level = computed<UserLevel>(() => (this.admin() ? 'admin' : UserLevels.of(this.user()))); // an admin who is in an account has the rights of an admin there
  readonly mayPublish = computed(() => UserLevels.mayPublish(this.level()));
  readonly isAdmin = computed(() => UserLevels.isAdmin(this.level()));
  /** There is no admin at all (the server says so): the first one has to be made by somebody, so the page of the levels is open to every account who plays. */
  readonly noAdmin = signal(false);
  /** The admin menu and the page of the levels are for an admin, or for every account who plays while there is no admin. */
  readonly mayOpenLevels = computed(() => this.isAdmin() || (this.noAdmin() && !!this.user()));
  private loaded: Promise<JigsawUserSpec | null> | null = null;

  /** Asks whether there is no admin (the answer is public: only a yes or a no); a failure is a no. */
  async readNoAdmin(): Promise<void> {
    try {
      this.noAdmin.set((await firstValueFrom(this.http.get<{ open: boolean }>(`${environment.jigsawApi}/jigsaw-levels/open`))).open);
    } catch {
      this.noAdmin.set(false);
    }
  }

  private url(id: string): string {
    return `${environment.jigsawApi}/jigsaw-users/${encodeURIComponent(id)}`;
  }

  /** the account with this id, as the database has it now */
  private read(id: string): Promise<JigsawUserSpec> {
    return firstValueFrom(this.http.get<JigsawUserSpec>(this.url(id)));
  }

  /** The account as it is told itself (what is private with it: the country, the filters of the feeds), whoever was chosen before. */
  own(id: string): Promise<JigsawUserSpec> {
    return firstValueFrom(this.http.get<JigsawUserSpec>(this.url(id), { headers: { 'X-Jigsaw-User': id } }));
  }

  /** the account with this alias */
  private readByAlias(username: string): Promise<JigsawUserSpec> {
    return firstValueFrom(this.http.get<JigsawUserSpec>(`${environment.jigsawApi}/jigsaw-users/by-username/${encodeURIComponent(JigsawUsers.normalised(username))}`));
  }

  /**
   * The account that plays on this device (once): the one that played here last, or, for somebody back still signed in with no account with a name, the only one of the sign-in (`takeUpSignInAccount`). Null:
   * none was chosen, or the user is gone.
   */
  load(): Promise<JigsawUserSpec | null> {
    this.loaded ??= (async () => {
      const follows = followsAnotherTab();
      await this.readStored();
      if (!follows) await this.takeUpSignInAccount();
      return this.user();
    })();
    return this.loaded;
  }

  /**
   * **A sign-in with only one account plays it, also when the person is just back and not logging on** (`LogonAccounts.toTakeUp`; right after a logon it is `LogonLanding.go` that chooses). Nothing is done for
   * somebody not signed in, while an account with a name is acting, or for an admin inside an account.
   */
  async takeUpSignInAccount(): Promise<void> {
    await this.auth.ready;
    if (!this.auth.user() || (this.acting() && !this.anonymous())) return;
    await this.auth.loadLinked();
    const id = this.steppedIn() ? null : LogonAccounts.toTakeUp(this.auth.linked(), this.acting());
    if (id) await this.selectById(id);
  }

  /** The user who played here last, read from the database. */
  private async readStored(): Promise<void> {
    const noAdmin = this.readNoAdmin(); // asked at the same time as the user is read
    try {
      // the account chosen here. The one without a name this browser has is not taken up by itself once it has been left (a sign-out, another account chosen): it is when it is needed (`ensure`), or when the
      // person goes on without logging on (`resumeAnonymous`)
      const id = storedUserId();
      if (!id) {
        const guest = storedGuestId();
        if (guest && !storedAnonymousId()) await this.takeGuestRounds(guest);
        return;
      }
      try {
        const user = await this.read(id);
        rememberUserId(user.id);
        this.show(user);
        this.useLanguageOf(user); // the app is shown in the language of the user
        if (user.anonymous) void firstValueFrom(this.http.post(`${this.url(user.id)}/used`, {})).catch(() => undefined); // it is still used: not to be removed
      } catch (err) {
        // the account is gone (deleted, or one without a name that was not used for long): choose again
        if (err instanceof HttpErrorResponse && err.status === 404) {
          rememberUserId(null);
          if (id === storedAnonymousId()) rememberAnonymousId(null);
        }
      }
    } finally {
      await noAdmin;
    }
  }

  /**
   * Makes a user from only a name, and plays as them: the user name is the name itself (`JigsawUsers.usernameFrom`). When the server says it is taken (409) nothing is made and
   * `takenUsername` says which user name it was, so the page can show who has it and let the person choose between that user and a new one. **A number is added only when it is needed**
   * (`withDigits`): 2, then 3, and so on until the user name is free (`ALIAS_TRIES` at most), so the number is as small as it can be. Any other trouble is given back at once.
   */
  async createFromName(name: string, language?: string, withDigits = false, linkLogon = false): Promise<{ error: string; takenUsername: string }> {
    let reason = '';
    // an account is made with the language of the browser (kept on it from then on, changed in its edit form); an account without a name that has none gets it now
    const chosen = language ?? newAccountLanguage();
    for (let attempt = 0; attempt < (withDigits ? ALIAS_TRIES : 1); attempt++) {
      const username = JigsawUsers.usernameFrom(name, withDigits ? String(attempt + 2) : '');
      const error = JigsawUsers.error({ username, name, language: chosen });
      if (error) return { error: reasonText(error), takenUsername: '' };
      try {
        // a visitor without a name gives one to the account they have (the same UID, so what is theirs stays theirs); anybody else makes a new account
        const had = this.anonymous() ? this.user()! : null;
        const made = had
          ? await firstValueFrom(this.http.put<JigsawUserSpec>(this.url(had.id), { username, name, ...(had.language ? {} : { language: chosen }) }))
          : await firstValueFrom(this.http.post<JigsawUserSpec>(`${environment.jigsawApi}/jigsaw-users`, { username, name, language: chosen, ...(linkLogon ? { linkLogon: true } : {}) })); // `linkLogon`: the user is verified for the login that is signed in
        if (had) {
          rememberAnonymousId(null);
          if (linkLogon) await this.logons.link(made.id);
        }
        this.choose(had && linkLogon ? await this.read(made.id) : made);
        return { error: '', takenUsername: '' };
      } catch (err) {
        if (!(err instanceof HttpErrorResponse && err.status === 409)) return { error: reasonOf(err), takenUsername: '' };
        if (!withDigits) return { error: reasonOf(err), takenUsername: username };
        reason = reasonOf(err);
      }
    }
    return { error: reason, takenUsername: '' };
  }

  /**
   * **The account of a login that has none** (`JigsawUsers.nameFromLogin`: the name of the login, else its address before the `@`): it is made at once, verified for the login, in the language of the browser, and it is
   * the account that plays. The account without a name this browser has is the one that gets the name (the same UID: what was done without a name stays), and the alias is made from the name, with a number only when
   * it is taken. The reason when it could not be made, or ''. Only one is made, however many calls ask at once.
   */
  async createForLogin(): Promise<string> {
    this.makingForLogin ??= this.makeForLogin().finally(() => (this.makingForLogin = null));
    return this.makingForLogin;
  }
  private makingForLogin: Promise<string> | null = null;

  private async makeForLogin(): Promise<string> {
    const name = JigsawUsers.nameFromLogin(this.auth.user());
    await this.resumeAnonymous(); // the first account of a login takes over what was done without a name on this device
    let made = await this.createFromName(name, undefined, false, true);
    if (made.takenUsername) made = await this.createFromName(name, undefined, true, true);
    await this.auth.loadLinked();
    return made.error;
  }

  /** The user who has this user name (without the e-mail), or null when there is none or it could not be read. Does not change who plays. */
  async lookup(username: string): Promise<JigsawUserSpec | null> {
    try {
      return await this.readByAlias(username);
    } catch {
      return null;
    }
  }

  /** The users to choose from (without their e-mail addresses), by name. */
  list(): Promise<JigsawUserSpec[]> {
    return firstValueFrom(this.http.get<JigsawUserSpec[]>(`${environment.jigsawApi}/jigsaw-users`));
  }

  /** Only these accounts, by their ids (at most `JigsawUsers.BY_ID_MAX` at a time): who is behind what a page shows, without reading every account. */
  byIds(ids: readonly string[]): Promise<JigsawUserSpec[]> {
    return firstValueFrom(this.http.get<JigsawUserSpec[]>(`${environment.jigsawApi}/jigsaw-users`, { params: { ids: ids.join(',') } }));
  }

  /** Changes the name or the alias of another account (an admin does it): the account as it is then, or the reason it was refused (the alias is taken, ...). */
  async changeAccount(id: string, change: { name?: string; username?: string }): Promise<{ user: JigsawUserSpec } | { error: string }> {
    try {
      const user = await firstValueFrom(this.http.put<JigsawUserSpec>(this.url(id), change));
      if (user.id === this.user()?.id) this.show(user);
      return { user };
    } catch (err) {
      return { error: reasonOf(err) };
    }
  }

  /**
   * An admin goes into an account: from now on the app is that account (its jigsaws, rounds and settings, seen and changed as it), with no login of its own; the calls say who the admin is
   * (the Bearer token of the admin's own login, which every call carries) and the server lets that login act as the account, except for the account's logins. The reason when it is not allowed, or ''.
   */
  async openAs(id: string): Promise<string> {
    // only a login that is an admin's goes into an account: the page plays as the account and keeps that this was chosen; every call carries the admin's own login
    if (!this.adminAccount()) return tr('userLevels.into.notAllowed', 'Only an admin can go into an account.');
    try {
      const account = await this.read(id);
      this.goneInto({ account: account.id, by: this.auth.user()!.uid });
      rememberUserId(account.id);
      this.show(account);
      this.loaded = Promise.resolve(account);
      return '';
    } catch (err) {
      return reasonOf(err);
    }
  }

  /** The admin comes out of the account and is the admin account again. */
  async backToAdmin(): Promise<string> {
    const admin = this.admin();
    if (!admin) return '';
    return this.selectById(admin.id);
  }

  /** Gives an account a level (an admin does it): the account as it is then, or the reason it was refused (the last admin cannot step down). */
  async setLevel(id: string, level: UserLevel): Promise<{ user: JigsawUserSpec } | { error: string }> {
    try {
      const user = await firstValueFrom(this.http.put<JigsawUserSpec>(`${environment.jigsawApi}/jigsaw-levels/${encodeURIComponent(id)}`, { level }));
      if (user.id === this.user()?.id) this.show(user); // an admin who changes their own level is told at once
      void this.readNoAdmin(); // the first admin may have been made
      void this.auth.loadLinked(); // the levels of the accounts of this login: a login that has just become an admin's is one at once
      return { user };
    } catch (err) {
      return { error: reasonOf(err) };
    }
  }

  /**
   * The person picks an account from a list: **one rule for the pages that have such a list**. An open account is played at once. One that needs a login is played with a login that is verified for it, or with an
   * **admin's**: an admin goes into any account, the same as with Open on the page of the levels (the server allows it). Checked before anything is switched: `logon` (nobody is signed in) and `blocked` (this login
   * may not) leave things as they are.
   */
  async playAs(account: JigsawUserSpec): Promise<'playing' | 'logon' | 'blocked'> {
    if (account.protected) {
      if (!this.auth.user()) return 'logon';
      await this.auth.loadLinked(); // read again, so a login added elsewhere counts
      if (!this.auth.linked().some((u) => u.id === account.id)) return this.adminAccount() && !(await this.openAs(account.id)) ? 'playing' : 'blocked';
    }
    this.choose(account);
    return 'playing';
  }

  /** Plays as the user with this UID (one that a login is verified for): the user is read first, since the list of a login has only the name. The reason when it could not be read, or ''. */
  async selectById(id: string): Promise<string> {
    try {
      this.choose(await this.read(id));
      return '';
    } catch (err) {
      return reasonOf(err);
    }
  }

  /** Reads the user who plays again (it was changed on the server, say a login was added), without changing who plays. */
  async refresh(): Promise<void> {
    const me = this.user();
    if (!me) return;
    try {
      const found = await this.read(me.id);
      if (this.user()?.id === me.id) this.show(found); // (not after Switch account)
    } catch {
      /* it is read again at the next visit */
    }
  }

  /**
   * Changes the user who plays: only what is given (an e-mail address that is null is taken away; the address is private and is never read back). The reason when it could
   * not be changed (the user name is taken, a field is not allowed).
   */
  async update(change: UserEdit): Promise<string> {
    const me = this.user();
    if (!me) return tr('jigsawUser.chooseFirst', 'Choose an account first.');
    try {
      const saved = await firstValueFrom(this.http.put<JigsawUserSpec>(this.url(me.id), change));
      if (this.user()?.id !== me.id) return ''; // saved, and another account plays by now
      this.show(saved);
      this.useLanguageOf(saved);
      return '';
    } catch (err) {
      return reasonOf(err);
    }
  }

  /** The app is shown in the language of an account: its own, else the one its country gives (once the service has told the countries), else it stays as it is. */
  private useLanguageOf(user: Pick<JigsawUserSpec, 'language' | 'country'>): void {
    if (user.language) return this.language.use(user.language);
    if (!user.country) return;
    void this.language.ready().then(() => {
      const given = this.language.languageOf(user.country);
      const now = this.user(); // still this account, and still with no language of its own
      if (given && now && now.country === user.country && !now.language) this.language.use(given);
    });
  }

  /** The language is chosen in the menu or the preferences: **the app is shown in it at once**, and it is kept as the language of the user who plays in the background (nothing is kept for nobody: the choice stays on this device). */
  async changeLanguage(code: string): Promise<void> {
    this.language.use(code);
    const me = this.user();
    if (me && me.language !== code) void this.keepLanguage(code);
  }

  /** Saves the language for the account without making anybody wait: when the service cannot be reached it is tried once more after a pause, unless another language was chosen meanwhile. */
  private async keepLanguage(code: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (this.language.lang() !== code) return;
      if (!(await this.update({ language: code }))) return;
      await new Promise((resolve) => setTimeout(resolve, LANGUAGE_RETRY_MS));
    }
  }

  /** A choice of the player (how they look for jigsaws, the play area, the text, the sizes...) is kept with the account that plays, so it is the same on every device. Nothing is kept for nobody; a failure is not told (the device keeps it). */
  async keep(choice: UserSettings): Promise<void> {
    if (this.user()) await this.update(choice);
  }

  /** Deletes an account for good, with all it has; the server says why when it may not be. One that played here is let go, also as this browser's account without a name. */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(this.url(id)));
    if (storedAnonymousId() === id) rememberAnonymousId(null);
    if (this.user()?.id === id) this.leave();
    await this.auth.loadLinked(); // it is not an account of the sign-in any more
  }

  /** Every change of the active account goes through here: it also keeps whether that account needs no sign-in, so none is sent with its calls (`LoginSent`). */
  private show(user: JigsawUserSpec | null): void {
    rememberOpenId(user && !user.protected ? user.id : null);
    this.user.set(user);
    // the list of the accounts of the sign-in says what the account says now (its alias or name was changed in the edit form)
    if (user) this.auth.linked.update((list) => LogonAccounts.refreshed(list, user));
  }

  private goneInto(into: AdminInto | null): void {
    rememberAdminInto(into);
    this.into.set(into);
  }

  /** Stops playing as this user (the user stays in the database). */
  leave(): void {
    this.goneInto(null);
    rememberUserId(null);
    this.show(null);
    this.loaded = Promise.resolve(null);
  }

  private choose(user: JigsawUserSpec): void {
    this.goneInto(null);
    rememberUserId(user.id);
    if (user.anonymous) rememberAnonymousId(user.id);
    // the account was chosen: the lists put it first the next time (a failure is not worth telling the person about)
    void firstValueFrom(this.http.post(`${this.url(user.id)}/used`, {})).catch(() => undefined);
    this.show(user);
    this.useLanguageOf(user); // the app is shown in the language of the user
    this.loaded = Promise.resolve(user);
  }
}
