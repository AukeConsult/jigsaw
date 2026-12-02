import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FeedTile } from '../../../app/jigsaw/feed-tile/feed-tile';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { FeedItem, PackageItem } from '../../../app/models/shared/feed-item';
import { BackLink } from '../../../app/back-link/back-link';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { LoadMore } from '../../../app/load-more/load-more';
import { Revealed } from '../../../app/load-more/revealed';

/**
 * The page of the route `/play/packages`: **every package there is to get, as tiles** (the same tile as on the home page: a picture of it, its title and words, free or its price), so a person can find one. The ones the
 * account has already got are marked (the home page does not list those). A press on a tile opens the package, where it is got or bought. It is what `GET /jigsaw-feed` gives of packages: the active ones the person may see.
 */
@Component({
  selector: 'play-packages',
  imports: [TranslocoDirective, FeedTile, BackLink, LoadMore, TileSizeSwitch],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  template: `
    <main class="container-fluid page-margin" *transloco="let t">
      <app-back-link class="mb-2" />
      <h1 class="page-title mb-3"><i class="bi bi-box-seam me-2" aria-hidden="true"></i>{{ t('play.allPackages') || 'Packages' }}</h1>
      @if (loading()) {
        <div class="text-center py-4"><span class="spinner-border" role="presentation" aria-hidden="true"></span></div>
      } @else if (!packages().length) {
        <p class="text-body-secondary text-center py-4">{{ t('play.feed.noPackages') || 'There are no packages yet.' }}</p>
      } @else {
        <div class="d-flex justify-content-end mb-2"><app-tile-size-switch /></div>
        <div class="row tile-grid row-cols-3 row-cols-sm-4 row-cols-lg-5 row-cols-xxl-6 g-2 g-sm-3">
          @for (pack of revealed.shown(); track pack.id) {
            <div class="col"><app-feed-tile [item]="pack" [had]="pack.had" /></div>
          }
        </div>
        @if (revealed.hasMore()) {
          <app-load-more [loading]="false" [read]="revealed.shown()" (more)="revealed.more()" />
        }
      }
    </main>
  `,
})
export class PlayPackages {
  private readonly feed = inject(FeedService);
  private readonly users = inject(JigsawUserService);
  protected readonly loading = signal(true);
  protected readonly packages = computed(() => this.feed.others().filter((tile: FeedItem): tile is PackageItem => tile.kind === 'package'));

  /** the packages are drawn a part at a time, the next part as the end of the list comes near */
  protected readonly revealed = new Revealed(() => this.packages());

  constructor() {
    void this.read();
  }

  private async read(): Promise<void> {
    await this.users.load();
    await this.feed.load();
    this.loading.set(false);
  }
}
