import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { isBoolean, preferenceSignal } from '../../../app/core/preferences';
import { JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { MyRounds } from '../../../app/jigsaw/my-rounds/my-rounds';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { PlayCards } from '../../components/play-cards/play-cards';
import { PlayHomePanel } from '../../components/home-panel/home-panel';
import { FavoritesSwitch } from '../../../app/jigsaw/favorites-switch/favorites-switch';
import { SolvedSwitch } from '../../../app/jigsaw/solved-switch/solved-switch';
import { StarredSwitch } from '../../../app/jigsaw/starred-switch/starred-switch';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { PlayFilterChoices } from '../../components/filter-choices/filter-choices';
import { PlayListFilter } from '../../play-list-filter';
import { ListView } from '../../list-view';

/**
 * The page of the route `/list`, the home page: the picture list, as the cards of the jigsaws, newest first (the component `play-cards`), with **quick choices above it, only icons: the heart that lists only the favorites (`app-favorites-switch`), the green check that lists only the solved ones (`app-solved-switch`), how much the tiles tell (`app-tile-details-switch`), the tile size (`app-tile-size-switch`) and the funnel that opens the filter as a dropdown under them (`play-filter-choices`, the same choices as the Filter page; open or closed is kept on the device, `play.filterOpen`)**, and, on the top, **the band of the rounds that are going** (`app-my-rounds`: only the rounds that are
 * going, each a picture that opens its puzzle). The band is always there while the user has rounds going (it shows nothing otherwise). A press on a card opens its puzzle
 * (`/play/jigsaw/:id`), or, for a picture, the start of a round.
 */
@Component({
  selector: 'play-list',
  imports: [TranslocoDirective, PlayCards, MyRounds, PlayHomePanel, TileSizeSwitch, TileDetailsSwitch, PlayFilterChoices, FavoritesSwitch, SolvedSwitch, StarredSwitch],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <app-my-rounds />
    <main class="container-fluid page-margin" *transloco="let t">
      <section class="mb-4" [attr.aria-label]="t('play.jigsaws') || 'Jigsaws'">
        <!-- everybody knows these are jigsaws: the heading is only for a screen reader -->
        <h2 class="visually-hidden">{{ t('play.jigsaws') || 'Jigsaws' }}</h2>
        <!-- quick choices, only icons: which pictures (the funnel with the filter, the heart, the check and the star, together in one frame that is blue while any of them is on), how much the tiles tell and the size of the tiles (the same choices as in the preferences).
             The room between the groups is wider than between the icons of one group, so the groups can be told apart; on a narrow screen the frames wrap to a second line (right-aligned) and the gaps are smaller, so nothing is cut off -->
        <div class="d-flex flex-wrap align-items-center justify-content-end gap-1 gap-sm-4 mb-2" data-tip="quick">
          <!-- everything that filters the list is in one frame: the funnel (the dropdown with the choices), the heart, the check and the star. The frame is lit (blue) while any of them is on, the funnel itself only while a choice of the dropdown is made -->
          <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1" [class.is-lit]="filtering()">
            <div class="segmented" role="group">
              <input id="quick-filter" type="checkbox" class="btn-check" autocomplete="off" [checked]="filterOpen()" [attr.aria-expanded]="filterOpen()" [attr.aria-label]="t('play.picturePreferences') || 'Filter'" (change)="filterOpen.set($any($event.target).checked)">
              <label class="btn" for="quick-filter" [title]="t('play.picturePreferences') || 'Filter'"><i class="bi icon-md" [class]="filterOn() ? 'bi-funnel-fill text-primary' : 'bi-funnel'" aria-hidden="true"></i></label>
            </div>
            <app-favorites-switch [(only)]="view.favorites" />
            <app-solved-switch [(only)]="view.solved" />
            <app-starred-switch [(only)]="view.starred" />
          </div>
          <!-- how the tiles look (what they tell and how big they are) in a frame of the same kind -->
          <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1">
            <app-tile-details-switch />
            <app-tile-size-switch />
          </div>
        </div>
        @if (filterOpen()) {
          <play-filter-choices class="mb-3" idPrefix="home" [closable]="true" (closed)="filterOpen.set(false)" />
        }
        <play-cards />
        <!-- a quiet notice at the foot of the list: what the public pictures must be (original work of the publisher; AI-made only when it is said) -->
        <p class="tiny text-body-secondary text-center mt-4 mb-0">{{ t('play.originalNotice') || "All public pictures in Karin's jigsaw must be the publisher's own original work. AI-generated pictures are allowed only when this is clearly stated." }}</p>
      </section>
    </main>
    <!-- the preferences of this page, over it (the menu entry Preferences) -->
    <play-home-panel />
  `,
})
export class PlayList {
  protected readonly view = inject(ListView);
  /** the filter is open under the quick choices (kept on the device, rule 12 of `CLAUDE.md`) */
  protected readonly filterOpen = preferenceSignal('play.filterOpen', false, isBoolean);
  /** a choice of the dropdown is made: the funnel says so even while the choices are closed */
  private readonly filter = inject(PlayListFilter);
  protected readonly filterOn = computed(() => JigsawFilters.isOn(this.filter.filter()));
  /** any of the four that filter the list is on (the dropdown, the heart, the check, the star): the frame round them says so */
  protected readonly filtering = computed(() => this.filterOn() || this.view.favorites() || this.view.solved() || this.view.starred());

  constructor() {
    inject(SolvedService).refresh(); // a round may have been solved since the cards were last shown
  }
}
