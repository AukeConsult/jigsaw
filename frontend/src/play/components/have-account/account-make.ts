import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * **D3, "Which account do you want to make?"** (from D1.B): **Make a guest account** (`guest`: D4, a name) or **Make an account with a login** (`login`: the sign-in page on creating the sign-in; the
 * account is made from the login at once).
 */
@Component({
  selector: 'play-account-make',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2 text-center" *transloco="let t">
      <h2 class="h4 mb-2">{{ t('jigsawNew.whichMake') || 'Which account do you want to make?' }}</h2>
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary d-flex align-items-center gap-3 py-2 text-start" (click)="login.emit()"><i class="bi bi-shield-lock fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.makeLogin') || 'Make an account with a login' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" (click)="guest.emit()"><i class="bi bi-person-plus fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.makeGuest') || 'Make a guest account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
      </div>
    </div>
  `,
})
export class AccountMake {
  readonly guest = output<void>();
  readonly login = output<void>();
}
