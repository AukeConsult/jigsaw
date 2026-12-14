import { Component, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/**
 * **The star that lists only the pictures that have been played in two rounds or more**, only an icon (on the top of the home page and of the feed of an account, beside the heart and the check): the same star the tiles of those pictures have
 * (`play-rounds-star`; `[(only)]`: the home page keeps it in `ListView.starred`, the feed of an account in its address, and the service finds them: `starred` of the search, `HomeFeed.ROUNDS_MARKED`). It is always shown: which pictures are played so
 * is not known here before the list is read.
 */
@Component({
  selector: 'app-starred-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    <div class="segmented" role="group">
      <input id="quick-starred" type="checkbox" class="btn-check" autocomplete="off" [checked]="only()" [attr.aria-label]="t('play.onlyStarred') || 'Only pictures with two finished games or more'" (change)="only.set($any($event.target).checked)">
      <label class="btn" for="quick-starred" [title]="t('play.onlyStarred') || 'Only pictures with two finished games or more'"><i class="bi icon-md" [class]="only() ? 'bi-star-fill text-warning' : 'bi-star'" aria-hidden="true"></i></label>
    </div>
  </ng-container>`,
})
export class StarredSwitch {
  /** only the pictures with the star are listed */
  readonly only = model.required<boolean>();
}
