import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { goBack } from '../../play/go-back';
import { pageBeforeInfo } from '../../play/last-page';

/**
 * **Back**: the quiet link on top of every page but the home page (where one starts), to the page the person came from; the home page when the visit began on this page. From the info pages it leaves the info in one press, however
 * many of them were opened. A page that goes back to one fixed place has a link that names it instead (**Back to the list**, **Back to the package**). The puzzle has none: it fills the screen, and its menu has the way home.
 */
@Component({
  selector: 'app-back-link',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<button *transloco="let t" type="button" class="link-action" (click)="back()"><i class="bi bi-arrow-left" aria-hidden="true"></i>{{ t('play.infoBack') || 'Back' }}</button>`,
})
export class BackLink {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  protected back(): void {
    if (/^\/play\/info(\/|$)/.test(this.router.url)) void this.router.navigateByUrl(pageBeforeInfo(), { replaceUrl: true });
    else goBack(this.location, this.router);
  }
}
