import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * **D2, "Which account do you have?"** (from D1.A): **Log in with email or Google** (`login`: the sign-in page) or **Use my guest account** (`guest`: D2.B, press your name).
 */
@Component({
  selector: 'play-account-have',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2 text-center" *transloco="let t">
      <h2 class="h4 mb-2">{{ t('jigsawNew.whichHave') || 'Which account do you have?' }}</h2>
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary d-flex align-items-center gap-3 py-2 text-start" (click)="login.emit()"><i class="bi bi-box-arrow-in-right fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.logInWith') || 'Log in with email or Google' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" (click)="guest.emit()"><i class="bi bi-person fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.useGuest') || 'Use my guest account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
      </div>
    </div>
  `,
})
export class AccountHave {
  readonly login = output<void>();
  readonly guest = output<void>();
}
