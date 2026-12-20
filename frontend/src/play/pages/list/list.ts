import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { isBoolean, preferenceSignal } from '../../../app/core/preferences';
import { JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { MyRounds } from '../../../app/jigsaw/my-rounds/my-rounds';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { PlayCards } from '../../components/play-cards/play-cards';
import { PlayHomePanel } from '../../components/home-panel/home-panel';
import { OriginalNotice } from '../../components/original-notice/original-notice';
import { FavoritesSwitch } from '../../../app/jigsaw/favorites-switch/favorites-switch';
import { SolvedSwitch } from '../../../app/jigsaw/solved-switch/solved-switch';
import { StarredSwitch } from '../../../app/jigsaw/starred-switch/starred-switch';
import { FollowedSwitch } from '../../../app/jigsaw/followed-switch/followed-switch';
import { PackagesSwitch } from '../../../app/jigsaw/packages-switch/packages-switch';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { PackageItem } from '../../../app/models/shared/feed-item';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { PlayFilterChoices } from '../../components/filter-choices/filter-choices';
import { PlayListFilter } from '../../play-list-filter';
import { ShowingOnly } from '../../components/showing-only/showing-only';
import { Funnel } from '../../components/funnel/funnel';
import { MapSwitch } from '../../../app/jigsaw/map-switch/map-switch';
import { PlayHomeMap } from '../../components/home-map/home-map';
import { ListView } from '../../list-view';
import { DailyPicture } from '../../components/daily-picture/daily-picture';

/**
 * The page of the route `/list`, the home page: the picture list, as the cards of the jigsaws, newest first (the component `play-cards`), with **quick choices above it, only icons: the heart that lists only the favorites (`app-favorites-switch`), the green check that lists only the solved ones (`app-solved-switch`), the star (`app-starred-switch`), the bookmark that lists only what is followed (`app-followed-switch`), the box that lists only the packages (`app-packages-switch`), how much the tiles tell (`app-tile-details-switch`), the tile size (`app-tile-size-switch`), the funnel that opens the filter as a dropdown under them (`play-filter-choices`, the same choices as the Filter page; open or closed is kept on the device, `play.filterOpen`) and the map of where the pictures and packages are, opened under them the same way (`play-home-map`, `play.mapOpen`)**, and, on the top, **the band of the rounds that are going** (`app-my-rounds`: only the rounds that are
 * going, each a picture that opens its puzzle). The band is always there while the user has rounds going (it shows nothing otherwise). A press on a card opens its puzzle
 * (`/play/jigsaw/:id`), or, for a picture, the start of a round.
 */
@Component({
  selector: 'play-list',
  imports: [TranslocoDirective, DailyPicture, PlayCards, MyRounds, PlayHomePanel, OriginalNotice, TileSizeSwitch, TileDetailsSwitch, PlayFilterChoices, FavoritesSwitch, SolvedSwitch, StarredSwitch, FollowedSwitch, PackagesSwitch, ShowingOnly, Funnel, MapSwitch, PlayHomeMap],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <app-my-rounds />
    <main class="container-fluid page-margin" *transloco="let t">
      <!-- the daily picture, on top of the feed (not while a choice above the list narrows it: it is a welcome, not a part of the list) -->
      @if (!filtering()) {
        <play-daily-picture />
      }
      <section class="mb-4" [attr.aria-label]="t('play.jigsaws') || 'Jigsaws'">
        <!-- everybody knows these are jigsaws: the heading is only for a screen reader -->
        <h2 class="visually-hidden">{{ t('play.jigsaws') || 'Jigsaws' }}</h2>
        <!-- quick choices, only icons: which pictures (the funnel with the filter, the heart, the check, the star, the bookmark and the box, together in one frame that is blue while any of them is on), how much the tiles tell and the size of the tiles (the same choices as in the preferences).
             The room between the groups is wider than between the icons of one group, so the groups can be told apart; on a narrow screen the frames wrap to a second line (right-aligned) and the gaps are smaller, so nothing is cut off -->
        <div class="d-flex flex-wrap align-items-center justify-content-end gap-1 gap-sm-4 mb-2" data-tip="quick">
          <!-- everything that filters the list is in one frame: the funnel (the dropdown with the choices), the heart, the check, the star, the bookmark and the box. The frame is lit (blue) while any of them is on, the funnel itself only while a choice of the dropdown is made -->
          <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1" [class.is-lit]="filtering()">
            <play-funnel [(open)]="filterOpen" [on]="filterOn()" />
            <app-map-switch [(open)]="mapOpen" />
            <app-favorites-switch [(only)]="view.favorites" />
            <app-solved-switch [(only)]="view.solved" />
            <app-starred-switch [(only)]="view.starred" />
            <app-followed-switch [(only)]="view.followed" />
            <app-packages-switch [any]="hasPackages()" [(only)]="view.packages" />
          </div>
          <!-- how the tiles look (what they tell and how big they are) in a frame of the same kind -->
          <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1">
            <app-tile-details-switch />
            <app-tile-size-switch />
          </div>
        </div>
        <play-showing-only [chosen]="chosen()" />
        @if (filterOpen()) {
          <play-filter-choices class="mb-3" [closable]="true" (closed)="filterOpen.set(false)" />
        }
        @if (mapOpen()) {
          <play-home-map class="mb-3" (closed)="mapOpen.set(false)" />
        }
        <play-cards />
        <!-- a notice at the foot of the list: what the public pictures must be (original work of the publisher; AI-made only when it is said) -->
        <play-original-notice />
      </section>
    </main>
    <!-- the preferences of this page, over it (the menu entry Preferences) -->
    <play-home-panel />
  `,
})
export class PlayList {
  protected readonly view = inject(ListView);
  private readonly feed = inject(FeedService);
  /** the home page has a package among its tiles, so there is something for the box to list */
  protected readonly hasPackages = computed(() => this.feed.others().some((tile) => tile instanceof PackageItem));
  /** the filter is open under the quick choices (kept on the device, rule 12 of `CLAUDE.md`) */
  protected readonly filterOpen = preferenceSignal('play.filterOpen', false, isBoolean);
  /** the map is open under the quick choices (kept on the device too) */
  protected readonly mapOpen = preferenceSignal('play.mapOpen', false, isBoolean);
  /** a choice of the dropdown is made: the funnel says so even while the choices are closed */
  private readonly filter = inject(PlayListFilter);
  protected readonly filterOn = computed(() => JigsawFilters.isOn(this.filter.filter()));
  /** any of the six that filter the list is on (the dropdown, the heart, the check, the star, the bookmark, the box): the frame round them says so */
  protected readonly filtering = computed(() => this.filterOn() || this.view.favorites() || this.view.solved() || this.view.starred() || this.view.followed() || this.view.packages());

  /** the choices that are on, in the order of their icons, for the line under them */
  protected readonly chosen = computed(() =>
    [
      { key: 'filter', english: 'your filter', on: this.filterOn() },
      { key: 'favorites', english: 'favorites', on: this.view.favorites() },
      { key: 'solved', english: 'solved', on: this.view.solved() },
      { key: 'starred', english: 'two finished games or more', on: this.view.starred() },
      { key: 'followed', english: 'what you follow', on: this.view.followed() },
      { key: 'packages', english: 'packages', on: this.view.packages() },
    ].filter((c) => c.on),
  );

  constructor() {
    inject(SolvedService).refresh(); // a round may have been solved since the cards were last shown
  }
}
