import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FeedAdminService } from '../../../app/jigsaw/feed-admin.service';
import { FeedTile } from '../../../app/jigsaw/feed-tile/feed-tile';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { FeedItem, FeedItemData, FeedItems } from '../../../app/models/shared/feed-item';
import { BackLink } from '../../../app/back-link/back-link';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { LoadMore } from '../../../app/load-more/load-more';
import { Revealed } from '../../../app/load-more/revealed';

/**
 * The page of the route `/play/mine/my-packages`, **My packages** of the user menu: the packages as tiles (the same tile as on the home page), which open them. **The ones the user has added or bought**, and for a
 * publisher or an admin **the ones they have made** (all of their own, also private, hidden and expired ones; they are changed under Publish packages, or with Edit the package on the package's page).
 */
@Component({
  selector: 'play-my-packages',
  imports: [TranslocoDirective, RouterLink, FeedTile, BackLink, LoadMore, TileSizeSwitch],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `<main class="container-fluid page-margin" *transloco="let t">
    <app-back-link class="mb-2" />
    <h1 class="page-title mb-3"><i class="bi bi-box-seam me-2" aria-hidden="true"></i>{{ t('play.myPackages') || 'My packages' }}</h1>
    @if (got() === null) {
      <div class="text-center py-4"><span class="spinner-border" role="presentation" aria-hidden="true"></span></div>
    } @else {
      <div class="d-flex justify-content-end mb-2"><app-tile-size-switch /></div>
      @for (part of shownParts(); track part.key) {
        <section class="mb-4">
          <h2 class="subsection-title">{{ t(part.key) || part.english }}</h2>
          <div class="row tile-grid row-cols-3 row-cols-sm-4 row-cols-lg-5 row-cols-xxl-6 g-2 g-sm-3">
            @for (pack of part.packages; track pack.id) {
              <div class="col"><app-feed-tile [item]="pack" /></div>
            }
          </div>
        </section>
      } @empty {
        <p class="text-body-secondary text-center py-4 mb-0">{{ t('play.feed.noneMine') || 'You have no packages yet.' }}</p>
      }
      @if (revealed.hasMore()) {
        <app-load-more [loading]="false" [read]="revealed.shown()" (more)="revealed.more()" />
      }
      <div class="text-center"><a class="btn btn-outline-primary" routerLink="/play/packages"><i class="bi bi-box-seam me-1" aria-hidden="true"></i>{{ t('play.allPackages') || 'Packages' }}</a></div>
    }
  </main>`,
})
export class PlayMyPackages {
  private readonly feed = inject(FeedService);
  private readonly admin = inject(FeedAdminService);
  private readonly users = inject(JigsawUserService);

  /** the packages the account has added or bought (null: not read yet) */
  protected readonly got = signal<FeedItem[] | null>(null);
  /** the packages the account has made */
  private readonly made = signal<FeedItem[]>([]);

  /** what is shown, each under its heading: a part with nothing in it is left out */
  protected readonly parts = computed(() =>
    [
      { key: 'play.feed.iHave', english: 'Packages I have', packages: this.got() ?? [] },
      { key: 'play.feed.iMade', english: 'Packages I made', packages: this.made() },
    ].filter((part) => part.packages.length),
  );

  /** the packages of both parts are drawn a part at a time, the next part as the end of the page comes near */
  protected readonly revealed = new Revealed(() => this.parts().flatMap((part) => part.packages));
  protected readonly shownParts = computed(() => {
    let room = this.revealed.shown().length;
    return this.parts().flatMap((part) => {
      const packages = part.packages.slice(0, room);
      room -= packages.length;
      return packages.length ? [{ ...part, packages }] : [];
    });
  });

  constructor() {
    // read when the page is opened, and again when another account plays
    effect(() => {
      const me = this.users.acting()?.id;
      const publishes = this.users.mayPublish();
      untracked(() => void this.read(me, publishes));
    });
  }

  private ticket = 0;

  private async read(me: string | undefined, publishes: boolean): Promise<void> {
    const ticket = ++this.ticket;
    this.got.set(null);
    this.made.set([]);
    if (!me) return void this.got.set([]);
    const [got, written] = await Promise.all([
      this.feed.mine(),
      publishes ? this.admin.list('package', '', '').then((found) => found.items.filter((d: FeedItemData) => d.ownerUid === me), () => []) : Promise.resolve([]),
      this.feed.load(), // the tiles of the home page know a few pictures of each package, to show one
    ]);
    if (ticket !== this.ticket) return;
    this.made.set(written.map((data) => this.feed.others().find((tile) => tile.id === data.id) ?? FeedItems.of(data)));
    this.got.set(got);
  }
}
