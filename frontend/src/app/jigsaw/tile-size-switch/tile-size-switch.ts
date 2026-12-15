import { Component, inject, input, output } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PartSizeChoice } from '../part-sizes';
import { PART_SIZES, PartSize } from '../../models/shared/part-size';

/** the icon of each size: the more tiles in a row, the more squares */
const ICONS: Record<PartSize, string> = { small: 'bi-grid-3x3-gap-fill', medium: 'bi-grid-fill', large: 'bi-square-fill' };

/**
 * **A quick choice of the size of the picture tiles, only icons** (on the top of the home page and of My pictures): the same choice as Tile size in the preferences (`PartSizeChoice`: on the device and with the account), so the two always agree. Another size also turns the words on the tiles on (`PartSizeChoice.choose`).
 * A press on a size also says so (`picked`), also on the size that is chosen already: where a list can be rows or tiles, a size means tiles (My pictures), and `active` is false while it is rows, so no size is marked. The words of each size are the title and the label for a screen reader.
 */
@Component({
  selector: 'app-tile-size-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-flex justify-content-end' },
  template: `<ng-container *transloco="let t">
    <div class="segmented" role="group" [attr.aria-label]="t('play.tileSize') || 'Tile size'">
      @for (size of sizes; track size) {
        <input [id]="'quick-tile-size-' + size" type="radio" class="btn-check" name="quick-tile-size" autocomplete="off" [checked]="active() && chosen.tileSize.value() === size" [attr.aria-label]="t('play.sizes.' + size) || size" (click)="chosen.choose(size); picked.emit()">
        <label class="btn" [for]="'quick-tile-size-' + size" [title]="t('play.sizes.' + size) || size"><i class="bi icon-md" [class]="icons[size]" aria-hidden="true"></i></label>
      }
    </div>
  </ng-container>`,
})
export class TileSizeSwitch {
  /** a size is marked (false: the list is not shown as tiles now) */
  readonly active = input(true);
  /** a size was pressed */
  readonly picked = output<void>();
  protected readonly chosen = inject(PartSizeChoice);
  protected readonly sizes = PART_SIZES;
  protected readonly icons = ICONS;
}
