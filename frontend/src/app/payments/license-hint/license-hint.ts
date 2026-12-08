import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { LICENSE_PRIVATE_PICTURES } from '../../models/shared/account-limits';
import { AccountLicense } from '../account-license';
import { mayOffer } from '../payments.service';

/**
 * **Where a limit stops somebody**: what the license gives there, with the way to it (`mayOffer`; nothing while it cannot be bought). For making a picture public, an account that has the license is
 * told its one a day, or from when the next is. The page that frames it reads the license (`AccountLicense.refresh`).
 */
@Component({
  selector: 'app-license-hint',
  imports: [TranslocoDirective, RouterLink],
  providers: [provideTranslocoScope('payments')],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (what() === 'publish' && license.licensed()) {
        <div class="small text-body-secondary mt-1" role="status">
          @if (again(); as at) {
            {{ t('payments.publishFrom', { time: at }) || 'You can make your next picture public from ' + at + '.' }}
          } @else {
            {{ t('payments.publishOne') || 'With your license you can make one picture public a day.' }}
          }
        </div>
      } @else if (offered()) {
        <a class="d-inline-block small mt-1" routerLink="/play/license" [target]="newTab() ? '_blank' : undefined">
          <i class="bi bi-patch-check me-1" aria-hidden="true"></i>
          @if (what() === 'publish') {
            {{ t('payments.hintPublish') || 'With the full license you can make one picture a day public' }}
          } @else {
            {{ t('payments.hintPrivate', { count: privatePictures }) || 'With the full license you have room for ' + privatePictures + ' private pictures' }}
          }
        </a>
      }
    </ng-container>
  `,
})
export class LicenseHint {
  /** the limit that stops: the pictures that are not public, or making one public */
  readonly what = input.required<'private' | 'publish'>();
  /** the license page opens beside this one, which would lose a picture that is chosen and not saved */
  readonly newTab = input(false);

  protected readonly license = inject(AccountLicense);
  private readonly language = inject(LanguageService);
  protected readonly privatePictures = LICENSE_PRIVATE_PICTURES;
  protected readonly offered = computed(() => {
    const offer = this.license.offer();
    return !!offer && mayOffer(offer);
  });
  protected readonly again = computed(() => {
    const at = this.license.offer()?.publishAgainAt;
    return at ? new Intl.DateTimeFormat(this.language.lang(), { dateStyle: 'medium', timeStyle: 'short' }).format(at) : null;
  });
}
