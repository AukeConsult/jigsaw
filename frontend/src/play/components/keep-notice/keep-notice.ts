import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { NameAccount } from '../name-account/name-account';

/**
 * Over the lists of the user's own (My pictures, My rounds), **for an account without a name** (`models/shared/anonymous.ts`): what is there is kept for this browser only and is removed after 30 days without use, unless an
 * account is made. **Making one happens right there** (`play-name-account`: a name and an alias, and the same account, with all it has, is an account like any other). Logging on to another account moves nothing there, and that is said. Nothing for anybody else, nor for somebody signed in with a login verified for an account (`Anonymous.asksForAccount`).
 */
@Component({
  selector: 'play-keep-notice',
  imports: [RouterLink, TranslocoDirective, NameAccount],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    @if (users.asksForAccount()) {
      <div class="alert alert-info" role="status" *transloco="let t">
        <p class="mb-1"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>{{ t('play.keep.notice') || 'These are kept for this browser only, and deleted after 30 days without use. Make an account to keep them.' }}</p>
        <p class="small mb-2">{{ t('play.keep.logon') || 'Logging on to an account you already have does not move them there.' }}</p>
        @if (making()) {
          <play-name-account class="form-card" />
          <button type="button" class="btn btn-sm btn-link px-0 mt-1" (click)="making.set(false)">{{ t('play.close') || 'Close' }}</button>
        } @else {
          <div class="d-flex flex-wrap align-items-center gap-2">
            <button type="button" class="btn btn-primary" (click)="making.set(true)"><i class="bi bi-person-plus me-1" aria-hidden="true"></i>{{ t('play.keep.button') || 'Make an account' }}</button>
            <a class="btn btn-link" routerLink="/play/account" [queryParams]="{ next: router.url }">{{ t('play.logon') || 'Logon' }}</a>
          </div>
        }
      </div>
    }
  `,
})
export class KeepNotice {
  protected readonly users = inject(JigsawUserService);
  /** the page the notice is on: where logging on comes back to */
  protected readonly router = inject(Router);
  /** the form of the account is open */
  protected readonly making = signal(false);
}
