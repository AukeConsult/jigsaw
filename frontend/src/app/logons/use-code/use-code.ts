import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LinkCodes } from '../../models/shared/logon';
import { AuthService } from '../auth.service';
import { LogonLanding } from '../logon-landing';

/**
 * **A link code, used**: the field for a code from another account and Add that account, for somebody signed in. The code is all that is asked: it says which account it is. A code that came with a link is filled
 * in already, so it is one press. Somebody not signed in who has a code (from a link) is told to sign in, and the account is added when that is done (`LogonLanding.go`).
 */
@Component({
  selector: 'app-use-code',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('logons')],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (auth.user()) {
        <form (submit)="$event.preventDefault(); use()">
          <label class="form-label fw-semibold" for="use-code" [class.visually-hidden]="!labelled()">{{ t('logons.code.have') || 'Have a code from another account?' }}</label>
          <div class="d-flex flex-wrap gap-2">
            <input id="use-code" name="code" class="form-control font-monospace flex-grow-1 w-auto" type="text" autocapitalize="characters" spellcheck="false" autocomplete="off" placeholder="ABCDE-FGHJK" [value]="code()" (input)="code.set($any($event.target).value)">
            <button type="submit" class="btn btn-framed" [disabled]="busy() || !valid()"><i class="bi bi-check-lg" aria-hidden="true"></i>{{ t('logons.code.add') || 'Add that account' }}</button>
          </div>
        </form>
      } @else if (landing.held()) {
        <p class="mb-2">{{ t('logons.code.signInFirst') || 'Sign in, and the account of your code is added.' }}</p>
        <div class="toolbar">
          <button type="button" class="btn btn-primary" (click)="signIn()"><i class="bi bi-box-arrow-in-right" aria-hidden="true"></i>{{ t('logons.login.signIn') || 'Sign in' }}</button>
          <button type="button" class="link-action" (click)="landing.takeCode()">{{ t('logons.userLogins.cancel') || 'Cancel' }}</button>
        </div>
      }
      @if (landing.codeError()) {
        <div class="alert alert-warning py-2 small mt-2 mb-0" role="alert">{{ landing.codeError() }}</div>
      }
    </ng-container>
  `,
})
export class UseCode {
  /** whether the question is written over the field: not where the button that opened it has said it (it is still read out) */
  readonly labelled = input(true);
  protected readonly auth = inject(AuthService);
  protected readonly landing = inject(LogonLanding);
  protected readonly code = signal(this.landing.held() ?? '');
  protected readonly valid = computed(() => !LinkCodes.error(this.code()));
  protected readonly busy = signal(false);

  constructor() {
    // why a code was not taken belongs to the box that showed it: it does not follow the person to the account they then press
    inject(DestroyRef).onDestroy(() => this.landing.codeError.set(''));
  }

  protected async use(): Promise<void> {
    this.busy.set(true);
    this.landing.takeCode();
    if (!(await this.landing.useCode(this.code()))) this.code.set('');
    this.busy.set(false);
  }

  protected signIn(): void {
    void this.landing.toLogin('login');
  }
}
