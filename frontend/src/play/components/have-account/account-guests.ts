import { Component, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { OpenAccounts } from '../open-accounts/open-accounts';

/**
 * **D2, "Press your name"** (from D1, Log on with guest account): the open accounts (`play-open-accounts`); a press (`picked`) is for `play-have-account` to act on. Under the list the one line that says
 * that a guest account is open, which is true here and matters.
 */
@Component({
  selector: 'play-account-guests',
  imports: [TranslocoDirective, OpenAccounts],
  host: { class: 'd-block' },
  template: `
    <div class="vstack gap-2" *transloco="let t">
      <h2 class="h5 mb-1 text-center">{{ t('jigsawNew.pressYourName') || 'Press your name' }}</h2>
      <play-open-accounts (picked)="picked.emit($event)" />
      <p class="small mb-0 text-center"><i class="bi bi-unlock me-1" aria-hidden="true"></i>{{ t('jigsawNew.guestOpen') || 'Anybody who knows your name can use this account.' }}</p>
    </div>
  `,
})
export class AccountGuests {
  readonly picked = output<JigsawUserSpec>();
}
