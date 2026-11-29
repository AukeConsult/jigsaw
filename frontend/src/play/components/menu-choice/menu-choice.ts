import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { MENU_PLACES } from '../../../app/models/shared/menu-place';
import { MenuSpot } from '../../helper/menu-spot';

/** Where the menu of the app is, chosen by name (`MenuSpot`): left, right, top, bottom or floating. The preferences have it under Menu, and the panel of the home page (`play-home-panel`) too. */
@Component({
  selector: 'play-menu-choice',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<fieldset class="mb-0" *transloco="let t">
    <legend class="form-label mb-1">{{ t('play.menuPlace') || 'Menu position' }}</legend>
    <div class="choice-joined">
      @for (place of places; track place) {
        <input [id]="'menu-place-' + place" class="btn-check" type="radio" name="menu-place" autocomplete="off" [checked]="menu.place() === place" (change)="menu.choose(place)">
        <label class="btn btn-sm btn-outline-primary text-nowrap" [for]="'menu-place-' + place">{{ t('play.menuPlaces.' + place) || place }}</label>
      }
    </div>
  </fieldset>`,
})
export class PlayMenuChoice {
  protected readonly menu = inject(MenuSpot);
  protected readonly places = MENU_PLACES;
}
