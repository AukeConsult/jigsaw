import { Component, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';

/** **The map over a list, only an icon** (the home page, beside the funnel): it opens the map of where the pictures and packages are under the icons (`play-home-map`). */
@Component({
  selector: 'app-map-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    <div class="segmented" role="group">
      <input id="quick-map" type="checkbox" class="btn-check" autocomplete="off" [checked]="open()" [attr.aria-expanded]="open()" [attr.aria-label]="t('play.onTheMap') || 'Where the pictures are'" (change)="open.set($any($event.target).checked)">
      <label class="btn" for="quick-map" [title]="t('play.onTheMap') || 'Where the pictures are'"><i class="bi icon-md" [class]="open() ? 'bi-map-fill text-primary' : 'bi-map'" aria-hidden="true"></i></label>
    </div>
  </ng-container>`,
})
export class MapSwitch {
  /** the map is open */
  readonly open = model.required<boolean>();
}
