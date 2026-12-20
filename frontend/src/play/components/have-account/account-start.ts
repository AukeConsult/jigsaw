import { Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

/**
 * **D1** (the first screen of `play-have-account`; changed 2026-12-20: "Do you have an account?" was a question nobody wanted asked): three buttons and nothing else, **Log on** (`have`, to D2), **Create an
 * account** (`none`, to D3) and a third. It never offers a kind of account; that comes after. **The third is Continue anonymously** (`anonymous`) where it goes on with something (a round, a picture: `mayContinue`),
 * **else Cancel** (`cancelled`) where the page has somewhere to go back to (`mayCancel`, the account page), else none (Share and Challenge: an account without a name is no use there). The title is for a screen reader only.
 */
@Component({
  selector: 'play-account-start',
  imports: [TranslocoDirective],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2 text-center" *transloco="let t">
      <h2 class="visually-hidden">{{ t('jigsawNew.haveTitle') || 'Log on or create an account' }}</h2>
      <div class="d-grid gap-2">
        <button type="button" class="btn btn-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="have.emit()"><i class="bi bi-person-check fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveYes') || 'Log on' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        <button type="button" class="btn btn-outline-primary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="none.emit()"><i class="bi bi-person-plus fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveNo') || 'Create an account' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        @if (mayContinue()) {
          <button type="button" class="btn btn-outline-secondary d-flex align-items-center gap-3 py-2 text-start" [disabled]="busy()" (click)="anonymous.emit()"><i class="bi bi-person fs-5" aria-hidden="true"></i><span class="flex-grow-1">{{ t('jigsawNew.haveAnonymous') || 'Continue anonymously' }}</span><i class="bi bi-arrow-right" aria-hidden="true"></i></button>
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
  /** whether Cancel is the third button when Continue anonymously is not */
  readonly mayCancel = input(false);
  readonly have = output<void>();
  readonly none = output<void>();
  readonly anonymous = output<void>();
  readonly cancelled = output<void>();
}
