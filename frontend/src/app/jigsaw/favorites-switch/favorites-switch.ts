import { Component, computed, inject, model } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FavoritesService } from '../favorites.service';

/**
 * **The heart that lists only the favorites, only an icon** (on the top of the home page, of the feed of an account and of My pictures, beside the tile size): the switch the menu of the helper had (`[(only)]`: each page keeps its own, the home page in `ListView.favorites`, the feed of an account in its address, My pictures in `jigsaw.userFavorites`). **It is shown only while the user has favorites, or while the list is
 * only the favorites** (or there would be no way back from an empty list).
 */
@Component({
  selector: 'app-favorites-switch',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  template: `<ng-container *transloco="let t">
    @if (shown()) {
      <div class="segmented" role="group">
        <input id="quick-favorites" type="checkbox" class="btn-check" autocomplete="off" [checked]="only()" [attr.aria-label]="t('play.myFavorites') || 'Favorites'" (change)="only.set($any($event.target).checked)">
        <label class="btn" for="quick-favorites" [title]="t('play.myFavorites') || 'Favorites'"><i class="bi icon-md" [class]="only() ? 'bi-heart-fill text-danger' : 'bi-heart'" aria-hidden="true"></i></label>
      </div>
    }
  </ng-container>`,
})
export class FavoritesSwitch {
  /** only the favorites are listed */
  readonly only = model.required<boolean>();
  private readonly favorites = inject(FavoritesService);
  protected readonly shown = computed(() => this.favorites.ids().size > 0 || this.only());
}
