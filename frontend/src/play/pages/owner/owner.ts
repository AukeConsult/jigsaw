import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { PageInfo } from '../../../app/core/page-info';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { PackagesSwitch } from '../../../app/jigsaw/packages-switch/packages-switch';
import { FavoritesSwitch } from '../../../app/jigsaw/favorites-switch/favorites-switch';
import { SolvedSwitch } from '../../../app/jigsaw/solved-switch/solved-switch';
import { StarredSwitch } from '../../../app/jigsaw/starred-switch/starred-switch';
import { SolvedService } from '../../../app/jigsaw/solved.service';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { AccountLimits } from '../../../app/models/shared/account-limits';
import { AccountBanner } from '../../components/account-banner/account-banner';
import { PlayCards } from '../../components/play-cards/play-cards';
import { RoundsLists } from '../../components/rounds/rounds';
import { ROUNDS_SCOPE } from '../../components/rounds/rounds-scope';
import { OWNER_HAS_NOTHING, OwnerPages, hasBanner } from '../../owner-pages';
import { UserLink } from '../../user-link';
import { isBoolean, preferenceSignal } from '../../../app/core/preferences';
import { FeedFilters } from '../../../app/models/shared/feed-filter';
import { JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { Funnel } from '../../components/funnel/funnel';
import { PlayFilterChoices } from '../../components/filter-choices/filter-choices';
import { PlayFeedFilters } from '../../play-feed-filters';
import { ShowingOnly } from '../../components/showing-only/showing-only';

/** Which page of an account: its feed of pictures and packages, or the games on its pictures (`data.part` of the route). */
type Part = 'list' | 'rounds';

/**
 * **The pages of one account, `/play/<alias>/list` and `/rounds`**: the home page and everybody's games, with what is that account's alone (its front page and public pictures and packages, and the games on them), the
 * same for everybody, the account itself too. **Over the feed are the funnel and the icons that narrow it**: the heart, the check and the star, which are those of whoever looks, and the box for its packages, which have no page of
 * their own. **What the person chooses is kept for each feed by itself** (`PlayFeedFilters`), so each account's feed is as they left it. Over each its banner (`play-account-banner`). The alias is looked up first; there is no such page for an alias nobody has, or for an account without a logon (`AccountLimits.hasFeed`).
 */
@Component({
  selector: 'play-owner',
  imports: [RouterLink, TranslocoDirective, AccountBanner, PlayCards, RoundsLists, TileDetailsSwitch, TileSizeSwitch, Funnel, PlayFilterChoices, FavoritesSwitch, SolvedSwitch, StarredSwitch, PackagesSwitch, ShowingOnly],
  providers: [provideTranslocoScope('play'), { provide: ROUNDS_SCOPE, useValue: 'public' }],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (account(); as found) {
        @for (one of [found]; track one.id) {
          @if (bannered(pages.has())) {
            <play-account-banner [account]="one" />
          }
          <main class="container-fluid page-margin" [class.page-max]="part === 'rounds'">
            @if (part === 'rounds') {
              <play-rounds [account]="one.id" />
            } @else {
              <h1 class="visually-hidden">{{ t('play.pictures') || 'Pictures' }}</h1>
              <div class="d-flex flex-wrap align-items-center justify-content-end gap-1 gap-sm-4 mb-2">
                <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1" [class.is-lit]="chosen().length">
                  <play-funnel [(open)]="filterOpen" [on]="filtered()" />
                  <app-favorites-switch [only]="only().includes('favorites')" (onlyChange)="feeds.toggle(one.id, 'favorites', $event)" />
                  <app-solved-switch [only]="only().includes('solved')" (onlyChange)="feeds.toggle(one.id, 'solved', $event)" />
                  <app-starred-switch [only]="only().includes('starred')" (onlyChange)="feeds.toggle(one.id, 'starred', $event)" />
                  <app-packages-switch [any]="pages.has().packages" [only]="only().includes('packages')" (onlyChange)="feeds.toggle(one.id, 'packages', $event)" />
                </div>
                <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1">
                  <app-tile-details-switch />
                  <app-tile-size-switch />
                </div>
              </div>
              <play-showing-only [chosen]="chosen()" />
              @if (filterOpen()) {
                <play-filter-choices class="mb-3" [feed]="one" [closable]="true" (closed)="filterOpen.set(false)" />
              }
              <play-cards [account]="one.id" />
            }
          </main>
        }
      } @else if (account() === null) {
        <main class="container-fluid page-margin text-center py-5">
          <p class="subsection-title">{{ t('play.owner.none') || 'There is no such page.' }}</p>
          <a class="btn btn-main btn-primary" routerLink="/">{{ t('play.owner.home') || 'Show home page' }}</a>
        </main>
      } @else {
        <div class="text-center py-5"><span class="spinner-border" role="presentation" aria-hidden="true"></span></div>
      }
    </ng-container>
  `,
})
export class PlayOwner {
  private readonly users = inject(JigsawUserService);
  protected readonly pages = inject(OwnerPages);
  private readonly link = inject(UserLink);
  protected readonly bannered = hasBanner;
  private readonly info = inject(PageInfo);
  /** the page is told to a search engine by the name of the account and what it wrote about itself */
  private readonly titled = effect(() => {
    const account = this.account();
    if (account) this.info.about(account.name || account.username, account.bio);
  });
  private readonly route = inject(ActivatedRoute);
  protected readonly feeds = inject(PlayFeedFilters);

  protected readonly part = this.route.snapshot.data['part'] as Part;
  /** the account of the alias: none yet while it is looked up, null when nobody has it */
  protected readonly account = signal<JigsawUserSpec | null | undefined>(undefined);
  /** the choices of the filter are open under the icons (kept on the device, rule 12 of `CLAUDE.md`) */
  protected readonly filterOpen = preferenceSignal('play.feedFilterOpen', false, isBoolean);
  /** what this feed is narrowed to */
  private readonly filter = computed(() => FeedFilters.filterOf(this.feeds.all(), this.account()?.id ?? ''));
  protected readonly only = computed(() => FeedFilters.onlyOf(this.feeds.all(), this.account()?.id ?? ''));
  protected readonly filtered = computed(() => JigsawFilters.isOn(this.filter()));
  /** the same in words, for the line under the icons */
  protected readonly chosen = computed(() => [...(this.filtered() ? [{ key: 'filter', english: 'your filter' }] : []), ...this.only().map((key) => ({ key, english: key }))]);
  /** the alias asked for last: only its answer is used */
  private asked = '';

  constructor() {
    inject(SolvedService).refresh(); // a round may have been solved since the cards were last shown
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void this.read(params.get('alias') ?? ''));
  }

  private async read(alias: string): Promise<void> {
    this.asked = alias;
    this.account.set(undefined);
    this.pages.has.set(OWNER_HAS_NOTHING);
    await this.users.load(); // who asks is known first: what they may see of games depends on it
    const found = await this.users.lookup(alias);
    if (this.asked !== alias) return;
    const account = found?.username && AccountLimits.hasFeed(found) ? found : null;
    if (found !== undefined && !account) this.link.gone(alias);
    // what it has is asked before the page is drawn, so nothing moves: it says which entries the menu has, and whether there is a banner
    const has = account ? await this.pages.of(account.id) : OWNER_HAS_NOTHING;
    if (this.asked !== alias) return;
    this.pages.has.set(has);
    this.account.set(account);
  }
}
