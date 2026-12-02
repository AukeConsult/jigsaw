import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { TileDetails } from '../tile-details';
import { TILE_DETAILS, TileDetail } from '../../models/shared/tile-details';

/** the icon of each level: the more it tells, the more text */
const ICONS: Record<TileDetail, string> = { none: 'bi-image', short: 'bi-card-heading', details: 'bi-card-text', full: 'bi-text-paragraph' };

/**
 * **A quick choice of how much the picture tiles tell, only icons** (on the top of the home page, beside the tile size): the same choice as Details on the picture tiles in the preferences (`TileDetails`: on the device and with the account),
 * so the two always agree. The words of each level are the title and the label for a screen reader.
 */
@Component({
  selector: 'app-tile-details-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-flex justify-content-end' },
  template: `<ng-container *transloco="let t">
    <div class="segmented" role="group" [attr.aria-label]="t('play.tileDetails') || 'Details on the picture tiles'">
      @for (level of levels; track level) {
        <input [id]="'quick-tile-details-' + level" type="radio" class="btn-check" name="quick-tile-details" autocomplete="off" [checked]="details.value() === level" [attr.aria-label]="t('play.detailLevels.' + level) || level" (change)="details.set(level)">
        <label class="btn" [for]="'quick-tile-details-' + level" [title]="t('play.detailLevels.' + level) || level"><i class="bi icon-md" [class]="icons[level]" aria-hidden="true"></i></label>
      }
    </div>
  </ng-container>`,
})
export class TileDetailsSwitch {
  protected readonly details = inject(TileDetails);
  protected readonly levels = TILE_DETAILS;
  protected readonly icons = ICONS;
}
