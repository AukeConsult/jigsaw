import { Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * **D1** (the first screen of `play-have-account`; changed 2026-12-20: "Do you have an account?" was a question nobody wanted asked, and the screen "Which account do you have?" after Log on was taken away):
 * the ways in, one under the other: **Log on with password** (`login`: the sign-in page), **Log on with guest account** (`guest`: D2, press your name), **Create an account** (`none`, to D3) and a fourth.
 * **The fourth is Continue anonymously** (`anonymous`) where it goes on with something (a round, a picture: `mayContinue`), **else Cancel** (`cancelled`) where the page has somewhere to go back to
 * (`mayCancel`, the account page), else none (Share and Challenge: an account without a name is no use there). The title is for a screen reader only.
 */
@Component({
  selector: 'play-account-start',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2 text-center" *transloco="let t">
      <h2 class="visually-hidden">{{ t('jigsawNew.haveTitle') || 'Log on or create an account' }}</h2>
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="login.emit()"><i class="bi bi-box-arrow-in-right fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveLogin') || 'Log on with password' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="guest.emit()"><i class="bi bi-person fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveGuest') || 'Log on with guest account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="none.emit()"><i class="bi bi-person-plus fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveNo') || 'Create an account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        @if (mayContinue()) {
          <button type="button" class="btn btn-outline-secondary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="anonymous.emit()"><i class="bi bi-incognito fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveAnonymous') || 'Continue anonymously' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        } @else if (mayCancel()) {
          <button type="button" class="btn btn-outline-secondary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="cancelled.emit()"><i class="bi bi-x-lg fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.cancel') || 'Cancel' }}</span></button>
        }
      </div>
    </div>
  `,
})
export class AccountStart {
  readonly busy = input(false);
  /** whether Continue anonymously is offered */
  readonly mayContinue = input(true);
  /** whether Cancel is the last button when Continue anonymously is not */
  readonly mayCancel = input(false);
  readonly login = output<void>();
  readonly guest = output<void>();
  readonly none = output<void>();
  readonly anonymous = output<void>();
  readonly cancelled = output<void>();
}
