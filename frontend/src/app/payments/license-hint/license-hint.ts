import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LICENSE_PRIVATE_PICTURES } from '../../models/shared/account-limits';
import { AccountLicense } from '../account-license';
import { mayOffer } from '../payments.service';

/** **Where the limit on pictures stops somebody**: what the license gives there, with the way to it (`mayOffer`; nothing while it cannot be bought). The page that frames it reads the license (`AccountLicense.refresh`). */
@Component({
  selector: 'app-license-hint',
  imports: [TranslocoDirective, RouterLink],
  providers: [provideTranslocoScope('payments')],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (offered()) {
        <!-- (in a tab of its own: leaving this page would lose the picture that is chosen) -->
        <a class="d-inline-block small mt-1" routerLink="/play/license" target="_blank">
          <i class="bi bi-patch-check me-1" aria-hidden="true"></i>{{ t('payments.hintPrivate', { count: pictures }) || 'With the full license you have room for ' + pictures + ' pictures' }}
        </a>
      }
    </ng-container>
  `,
})
export class LicenseHint {
  private readonly license = inject(AccountLicense);
  protected readonly pictures = LICENSE_PRIVATE_PICTURES;
  protected readonly offered = computed(() => {
    const offer = this.license.offer();
    return !!offer && mayOffer(offer);
  });
}
