import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { LogonLanding } from '../../../app/logons/logon-landing';
import { HaveAccount } from '../have-account/have-account';

/**
 * Over the lists of the user's own (My pictures, My rounds), **for an account without a name** (`models/shared/anonymous.ts`): what is there is kept for this browser only and is removed after 30 days without use, unless an
 * account is made. **Making one happens right there** (`play-have-account`, the same dialogs as everywhere, **without Continue anonymously**: a guest account is the same account, with all it has, given a name; or the sign-in page). Logging on to another account moves nothing there, and that is said. Nothing for anybody else, nor for somebody signed in with a login verified for an account (`Anonymous.asksForAccount`).
 */
@Component({
  selector: 'play-keep-notice',
  imports: [TranslocoDirective, HaveAccount],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    @if (users.asksForAccount()) {
      <div class="alert alert-info" role="status" *transloco="let t">
        <p class="mb-1"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>{{ t('play.keep.notice') || 'These are kept for this browser only, and deleted after 30 days without use. Make an account to keep them.' }}</p>
        <p class="small mb-2">{{ t('play.keep.logon') || 'Logging on to an account you already have does not move them there.' }}</p>
        @if (making()) {
          <play-have-account class="form-card" [bringIntoView]="false" [mayContinue]="false" (continued)="making.set(false)" (account)="toLogin($event)" />
          <button type="button" class="btn btn-sm btn-link px-0 mt-1" (click)="making.set(false)">{{ t('play.close') || 'Close' }}</button>
        } @else {
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" class="btn btn-primary" (click)="making.set(true)"><i class="bi bi-person-plus me-1" aria-hidden="true"></i>{{ t('play.keep.button') || 'Make an account' }}</button>
          </div>
        }
      </div>
    }
  `,
})
export class KeepNotice {
  protected readonly users = inject(JigsawUserService);
  /** the page the notice is on: where logging on comes back to */
  private readonly router = inject(Router);
  private readonly landing = inject(LogonLanding);

  /** The way of the question that needs a sign-in: to the sign-in page, and back to this page when it is done. */
  protected toLogin(how: 'login' | 'signup'): Promise<void> {
    return this.landing.toLogin(how, { next: this.router.url });
  }
  /** the form of the account is open */
  protected readonly making = signal(false);
}
