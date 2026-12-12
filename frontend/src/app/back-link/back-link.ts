import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { goBack } from '../../play/go-back';

/**
 * **Back** as a quiet link on a page that has no menu, the sign-in page: to the page the person came from; the home page when the visit began on it. Every other page has Back in the menu (`play/helper/menus.ts`).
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
    goBack(this.location, this.router);
  }
}
