import { Component, input } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/** **What is switched on over a list, in words**, under the icons (the home page and the feed of an account): the icons alone do not say it. Every one of them narrows the list further. Nothing while none is on. */
@Component({
  selector: 'play-showing-only',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<ng-container *transloco="let t">
    @if (chosen().length) {
      <p class="tiny text-body-secondary text-end mb-2" role="status">{{ t('play.showing.only') || 'Showing only:' }}
        @for (c of chosen(); track c.key; let last = $last) {
          <span class="text-nowrap">{{ t('play.showing.' + c.key) || c.english }}@if (!last) {<span class="mx-1" aria-hidden="true">·</span>}</span>
        }
      </p>
    }
  </ng-container>`,
})
export class ShowingOnly {
  /** each with the key of its words (`play.showing.<key>`) and the English of them */
  readonly chosen = input.required<readonly { key: string; english: string }[]>();
}
