import { Component, input, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/** **The funnel over a list, only an icon** (the home page and the feed of an account): it opens the choices of the filter under the icons (`play-filter-choices`), and is filled while a choice is made there. */
@Component({
  selector: 'play-funnel',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    <div class="segmented" role="group">
      <input id="quick-filter" type="checkbox" class="btn-check" autocomplete="off" [checked]="open()" [attr.aria-expanded]="open()" [attr.aria-label]="t('play.picturePreferences') || 'Filter'" (change)="open.set($any($event.target).checked)">
      <label class="btn" for="quick-filter" [title]="t('play.picturePreferences') || 'Filter'"><i class="bi icon-md" [class]="on() ? 'bi-funnel-fill text-primary' : 'bi-funnel'" aria-hidden="true"></i></label>
    </div>
  </ng-container>`,
})
export class Funnel {
  /** the choices are open */
  readonly open = model.required<boolean>();
  /** a choice is made */
  readonly on = input.required<boolean>();
}
