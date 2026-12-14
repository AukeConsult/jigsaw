import { Component, computed, input, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/**
 * **The box that lists only the packages, only an icon** (on the top of the home page, beside the bookmark, and of the feed of an account): it takes the place of a page and a menu entry of their own
 * (`[(only)]`: the home page keeps it in `ListView.packages`, the feed of an account in its address). **It is shown only while there is a package to show (`any`, which the page says), or while the list is only the packages** (as the heart).
 */
@Component({
  selector: 'app-packages-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    @if (shown()) {
      <div class="segmented" role="group">
        <input id="quick-packages" type="checkbox" class="btn-check" autocomplete="off" [checked]="only()" [attr.aria-label]="t('play.onlyPackages') || 'Only packages'" (change)="only.set($any($event.target).checked)">
        <label class="btn" for="quick-packages" [title]="t('play.onlyPackages') || 'Only packages'"><i class="bi icon-md" [class]="only() ? 'bi-box-seam-fill text-primary' : 'bi-box-seam'" aria-hidden="true"></i></label>
      </div>
    }
  </ng-container>`,
})
export class PackagesSwitch {
  /** only the packages are listed */
  readonly only = model.required<boolean>();
  /** there is a package to show on this page */
  readonly any = input.required<boolean>();
  protected readonly shown = computed(() => this.only() || this.any());
}
