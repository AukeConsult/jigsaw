import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { AccountBanner } from '../../components/account-banner/account-banner';
import { PlayCards } from '../../components/play-cards/play-cards';
import { RoundsLists } from '../../components/rounds/rounds';
import { ROUNDS_SCOPE } from '../../components/rounds/rounds-scope';
import { OWNER_HAS_NOTHING, OwnerPages, hasBanner } from '../../owner-pages';
import { UserLink } from '../../user-link';

/** Which page of an account: its pictures and packages, only its packages, or the games on its pictures (`data.part` of the route). */
type Part = 'list' | 'packages' | 'rounds';

/**
 * **The pages of one account, `/play/<alias>/list`, `/packages` and `/rounds`**: the home page, the packages and everybody's games, with what is that account's alone (its front page and public pictures and packages, and the games on them), the
 * same for everybody, the account itself too. Over each its banner (`play-account-banner`). The alias is looked up first; there is no such page for an alias nobody has.
 */
@Component({
  selector: 'play-owner',
  imports: [RouterLink, TranslocoDirective, AccountBanner, PlayCards, RoundsLists, TileDetailsSwitch, TileSizeSwitch],
  providers: [provideTranslocoScope('play'), { provide: ROUNDS_SCOPE, useValue: 'public' }],
  host: { class: 'd-block' },
  template: `
    <ng-container *transloco="let t">
      @if (account(); as found) {
        @for (one of [found]; track one.id) {
          @if (bannered(pages.has())) {
            <play-account-banner [account]="one" [has]="pages.has()" [page]="part" />
          }
          <main class="container-fluid page-margin" [class.page-max]="part === 'rounds'">
            @if (part === 'rounds') {
              <play-rounds [account]="one.id" />
            } @else {
              <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                <h1 class="page-title mb-0" [class.visually-hidden]="part === 'list'">{{ part === 'list' ? (t('play.pictures') || 'Pictures') : (t('play.allPackages') || 'Packages') }}</h1>
                <div class="quick-frame d-flex align-items-center gap-3 gap-sm-4 px-3 py-1 ms-auto">
                  <app-tile-details-switch />
                  <app-tile-size-switch />
                </div>
              </div>
              <play-cards [account]="one.id" [packagesOnly]="part === 'packages'" />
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
  private readonly route = inject(ActivatedRoute);

  protected readonly part = this.route.snapshot.data['part'] as Part;
  /** the account of the alias: none yet while it is looked up, null when nobody has it */
  protected readonly account = signal<JigsawUserSpec | null | undefined>(undefined);
  /** the alias asked for last: only its answer is used */
  private asked = '';

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void this.read(params.get('alias') ?? ''));
  }

  private async read(alias: string): Promise<void> {
    this.asked = alias;
    this.account.set(undefined);
    this.pages.has.set(OWNER_HAS_NOTHING);
    await this.users.load(); // who asks is known first: what they may see of games depends on it
    const found = await this.users.lookup(alias);
    if (this.asked !== alias) return;
    const account = found?.username ? found : null;
    if (found === null) this.link.gone(alias);
    // what it has is asked before the page is drawn, so nothing moves: it says which entries the menu has, and whether there is a banner
    const has = account ? await this.pages.of(account.id) : OWNER_HAS_NOTHING;
    if (this.asked !== alias) return;
    this.pages.has.set(has);
    this.account.set(account);
  }
}
