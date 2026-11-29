import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { TextLook } from '../../../app/jigsaw/text-look';
import { TEXT_SIZES } from '../../../app/models/shared/text-look';

/** How big the text of the app is (`TextLook`), chosen in the preferences and in the panel of the home page. */
@Component({
  selector: 'play-text-size-choice',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<fieldset *transloco="let t" class="mb-3">
    <legend class="form-label mb-1">{{ t('play.textSize') || 'Text size' }}</legend>
    <div class="choice-joined">
      @for (size of sizes; track size) {
        <input [id]="'text-size-' + size" class="btn-check" type="radio" name="text-size" autocomplete="off" [checked]="text.value().size === size" (change)="text.set({ size })">
        <label class="btn btn-sm btn-outline-primary text-nowrap" [for]="'text-size-' + size">{{ t('play.textSizes.' + size) || size }}</label>
      }
    </div>
  </fieldset>`,
})
export class PlayTextSizeChoice {
  protected readonly text = inject(TextLook);
  protected readonly sizes = TEXT_SIZES;
}
