import { Component, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { MyRounds } from '../../../app/jigsaw/my-rounds/my-rounds';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { PlayCards } from '../../components/play-cards/play-cards';
import { PlayHomePanel } from '../../components/home-panel/home-panel';
import { FavoritesSwitch } from '../../../app/jigsaw/favorites-switch/favorites-switch';
import { SolvedSwitch } from '../../../app/jigsaw/solved-switch/solved-switch';
import { StarredSwitch } from '../../../app/jigsaw/starred-switch/starred-switch';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { ListView } from '../../list-view';

/**
 * The page of the route `/list`, the home page: the picture list, as the cards of the jigsaws, newest first (the component `play-cards`), with **quick choices above it, only icons: the heart that lists only the favorites (`app-favorites-switch`), the green check that lists only the solved ones (`app-solved-switch`), how much the tiles tell (`app-tile-details-switch`) and the tile size (`app-tile-size-switch`)**, and, on the top, **the band of the rounds that are going** (`app-my-rounds`: only the rounds that are
 * going, each a picture that opens its puzzle). The preferences have the switch that shows the band and takes it away (`ListView`). A press on a card opens its puzzle
 * (`/play/jigsaw/:id`), or, for a picture, the start of a round.
 */
@Component({
  selector: 'play-list',
  imports: [TranslocoDirective, PlayCards, MyRounds, PlayHomePanel, TileSizeSwitch, TileDetailsSwitch, FavoritesSwitch, SolvedSwitch, StarredSwitch],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    @if (view.ongoing.value()) {
      <app-my-rounds />
    }
    <main class="container-fluid page-margin" *transloco="let t">
      <section class="mb-4" [attr.aria-label]="t('play.jigsaws') || 'Jigsaws'">
        <!-- everybody knows these are jigsaws: the heading is only for a screen reader -->
        <h2 class="visually-hidden">{{ t('play.jigsaws') || 'Jigsaws' }}</h2>
        <!-- quick choices, only icons: which pictures (the heart and the check, while there are some), how much the tiles tell and the size of the tiles (the same choices as in the preferences).
             The room between the groups is wider than between the icons of one group, so the groups can be told apart -->
        <div class="d-flex align-items-center justify-content-end gap-4 mb-2">
          <div class="d-flex align-items-center gap-3">
            <app-favorites-switch [(only)]="view.favorites" />
            <app-solved-switch [(only)]="view.solved" />
            <app-starred-switch [(only)]="view.starred" />
          </div>
          <app-tile-details-switch />
          <app-tile-size-switch />
        </div>
        <play-cards />
      </section>
    </main>
    <!-- the preferences of this page, over it (the menu entry Preferences) -->
    <play-home-panel />
  `,
})
export class PlayList {
  protected readonly view = inject(ListView);

  constructor() {
    inject(SolvedService).refresh(); // a round may have been solved since the cards were last shown
  }
}
