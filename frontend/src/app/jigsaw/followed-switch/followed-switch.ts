import { Component, computed, inject, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FollowsService } from '../follows.service';

/**
 * **The bookmark that lists only what the user follows, only an icon** (on the top of the home page, beside the star): the pictures and packages of the accounts followed, and the pictures followed by
 * themselves (`Follows.isFrom`; `[(only)]`: the home page keeps it in `ListView.followed`). **It is shown only while the user follows something, or while the list is only what is followed** (as the heart).
 */
@Component({
  selector: 'app-followed-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    @if (shown()) {
      <div class="segmented" role="group">
        <input id="quick-followed" type="checkbox" class="btn-check" autocomplete="off" [checked]="only()" [attr.aria-label]="t('play.onlyFollowed') || 'Only what you follow'" (change)="only.set($any($event.target).checked)">
        <label class="btn" for="quick-followed" [title]="t('play.onlyFollowed') || 'Only what you follow'"><i class="bi icon-md" [class]="only() ? 'bi-bookmark-check-fill text-primary' : 'bi-bookmark-check'" aria-hidden="true"></i></label>
      </div>
    }
  </ng-container>`,
})
export class FollowedSwitch {
  /** only what is followed is listed */
  readonly only = model.required<boolean>();
  private readonly follows = inject(FollowsService);
  protected readonly shown = computed(() => this.follows.ids().size > 0 || this.only());
}
