import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { AccountAvatar } from '../../jigsaw/account-avatar/account-avatar';
import { DeleteAccount } from '../../jigsaw/delete-account/delete-account';
import { JigsawUserService } from '../../jigsaw/jigsaw-user.service';
import { JigsawUsers } from '../../models/shared/jigsaw-user';
import { LinkedUser } from '../../models/shared/logon';
import { AuthService } from '../auth.service';
import { LogonLanding } from '../logon-landing';
import { UseCode } from '../use-code/use-code';
import { refusalText } from '../../core/reason';

/**
 * What the login that is signed in can do about the users, for a person who has chosen no user yet (or wants another): play as one of the users that the login is verified for, make a new user
 * with the login (its name is the name of the login, to begin with), or add the login to a user with a link code that another login of that user made (`app-use-code`). Without a login signed in it shows only the
 * notice of why the person was sent here (the way to sign in is the question of the account page, `play-have-account`).
 */
@Component({
  selector: 'app-my-logon-users',
  imports: [TranslocoDirective, AccountAvatar, DeleteAccount, UseCode],
  providers: [provideTranslocoScope('logons')],
  host: { class: 'd-block' },
  templateUrl: './my-logon-users.html',
})
export class MyLogonUsers {
  protected readonly auth = inject(AuthService);
  private readonly users = inject(JigsawUserService);
  private readonly landing = inject(LogonLanding);
  /** why the person was sent here, when they were (`?logon=`): the user they had belongs to other logins (`wrong`) or needs a login (`needlogin`); it is read as the address changes, since the page may already be open */
  protected readonly notice = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((q) => q.get('logon'))), { initialValue: null });


  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal('');
  /** the name that shows who is signed in: the name of the login, else its address */
  protected readonly who = computed(() => this.auth.user()?.displayName || this.auth.user()?.email || '');

  /** Signs out (`LogonLanding.signOut`): the page is then that of somebody who is signed out. */
  protected async signOut(): Promise<void> {
    await this.landing.signOut();
  }

  protected async play(id: string): Promise<void> {
    await this.run(async () => {
      const error = await this.users.selectById(id);
      if (error) throw new Error(error);
    });
  }

  /** the name of the new account that is asked about before it is made */
  protected readonly newUser = signal<string | null>(null);
  /** the user that is asked about before it is deleted */
  protected readonly deleting = signal<LinkedUser | null>(null);

  /** Asks, with the name it would get, so the person says yes before anything is made. */
  protected askNew(): void {
    this.deleting.set(null);
    this.newUser.set(JigsawUsers.nameFromLogin(this.auth.user()));
  }

  /** The person said yes: a new account, verified for the login from the start (`JigsawUserService.createForLogin`: the name of the login, the alias made from it, the language of the browser). */
  protected async makeNew(): Promise<void> {
    if (!this.auth.user()) return;
    this.newUser.set(null);
    await this.run(async () => {
      const error = await this.users.createForLogin();
      if (error) throw new Error(error);
    });
  }

  /** An account of the sign-in was deleted (`app-delete-account` asks and does it): said. */
  protected deleted(user: LinkedUser): void {
    this.deleting.set(null);
    this.error.set('');
    this.message.set(tr('logons.myUsers.deleted', '{{ name }} is deleted.', { name: user.name }));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      await action();
    } catch (err) {
      this.error.set(err instanceof Error && !(err instanceof HttpErrorResponse) ? err.message : refusalText(err, tr('logons.userLogins.failed', 'That did not work: try again.')));
    } finally {
      this.busy.set(false);
    }
  }
}
