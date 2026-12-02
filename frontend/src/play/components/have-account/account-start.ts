import { Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * **D1, "Do you have an account?"** (the first screen of `play-have-account`): three buttons and nothing else. It never offers a kind of account; that comes after. **I have an account** (`have`) goes to
 * D2, **I have no account** (`none`) to D3, **Continue anonymously** (`anonymous`) goes on with the account without a name. **Where that account is no use** (it shares nothing, so Share and Challenge ask for an account: `mayContinue` is false) the third button is not there.
 */
@Component({
  selector: 'play-account-start',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2 text-center" *transloco="let t">
      <h2 class="h4 mb-2">{{ t('jigsawNew.haveTitle') || 'Do you have an account?' }}</h2>
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="have.emit()"><i class="bi bi-person-check fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveYes') || 'I have an account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="none.emit()"><i class="bi bi-person-plus fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveNo') || 'I have no account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        @if (mayContinue()) {
          <button type="button" class="btn btn-outline-secondary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="anonymous.emit()"><i class="bi bi-person fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveAnonymous') || 'Continue anonymously' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        }
      </div>
    </div>
  `,
})
export class AccountStart {
  readonly busy = input(false);
  /** whether Continue anonymously is offered */
  readonly mayContinue = input(true);
  readonly have = output<void>();
  readonly none = output<void>();
  readonly anonymous = output<void>();
}
