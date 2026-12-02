import { Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { FeedService, HomeTile, isPicture } from '../../../app/jigsaw/feed.service';
import { FeedTile } from '../../../app/jigsaw/feed-tile/feed-tile';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawSearchRequest } from '../../../app/jigsaw/jigsaw.service';
import { LoadMore } from '../../../app/load-more/load-more';
import { PackageItem } from '../../../app/models/shared/feed-item';
import { JigsawFilter, JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { TileShapes } from '../../../app/models/shared/tile-shape';
import { ListView } from '../../list-view';
import { PlayListFilter, listQuestion } from '../../play-list-filter';
import { PlayCard } from '../play-card/play-card';

/**
 * **The home page: the service decides what is on it** (`FeedEngine`, through `FeedService.home`: found, filtered and ordered there), and this draws the tiles in the order they come. All the jigsaws, the newest first, as cards (no search, no list view and no count), filtered by what the preferences chose: the next page when the end comes into view. **The tiles keep the shapes of their
 * pictures** and lie in lines that are filled from side to side (`.tile-rows` in `styles.scss`): all a tile says here is its shape (`TileShapes`).
 */
@Component({
  selector: 'play-cards',
  imports: [TranslocoDirective, PlayCard, FeedTile, LoadMore],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawList')],
  host: { class: 'd-block' },
  templateUrl: './play-cards.html',
})
export class PlayCards implements OnInit {
  protected readonly users = inject(JigsawUserService);
  private readonly list = inject(PlayListFilter);
  private readonly feed = inject(FeedService);
  /** what the home page shows: here, whether only the favorites or only the solved are listed (the heart and the check on the top of the page) */
  protected readonly view = inject(ListView);

  /** how many jigsaws a page of the answer has */
  readonly pageSize = input(20);

  /** the tiles of the home page, as many pages as have been asked for */
  protected readonly tiles = signal<HomeTile[]>([]);
  readonly hasMore = signal(false);
  protected readonly isPicture = isPicture;
  /** some of the tiles are pictures or packages (with neither, it is said that there is no picture) */
  protected readonly hasContent = computed(() => this.tiles().some((tile) => isPicture(tile.item) || tile.item instanceof PackageItem));
  /** the width of a tile for each unit of its height: the picture's own, and the plain one for the other tiles */
  protected shapeOf({ item }: HomeTile): number {
    return isPicture(item) ? TileShapes.of(item.summary.width, item.summary.height) : TileShapes.PLAIN;
  }
  private readonly language = inject(LanguageService).lang;
  private readonly words = inject(FeedWords);
  /** the names of the packages the home page has, in the language that is chosen */
  private readonly packageNames = computed(() => new Map(this.feed.others().flatMap((tile) => (tile instanceof PackageItem ? [[tile.id, this.words.of(tile).titleFor(this.language())] as const] : []))));

  /** what the mark of a package on a picture is called: nothing for a picture that is of no package, else the name of the package ('' when the home page has it no more) */
  protected packageName(picture: JigsawSummary): string | null {
    return picture.packageId ? (this.packageNames().get(picture.packageId) ?? '') : null;
  }
  readonly loading = signal(true);
  readonly failed = signal(false);
  private page = 1;
  /** only the answer to the last question is used */
  private ticket = 0;
  private started = false;
  /** what the list is filtered by: what the preferences chose (everything, when nothing was) */
  private readonly filter = signal<JigsawFilter>(JigsawFilters.empty());
  /** something is chosen in the filter: an empty list then means no picture matches, not that there is none */
  protected readonly filtered = signal(false);

  constructor() {
    // the heart Favorites on the top of the page: the list is asked for again, from the first page
    effect(() => {
      this.view.favorites();
      this.view.solved();
      untracked(() => {
        if (this.started) void this.load(1);
      });
    });
  }

  async ngOnInit(): Promise<void> {
    await this.list.ready; // who asks is read first (what a person may see depends on it), and the filter is the user's
    this.filter.set(this.list.filter());
    this.filtered.set(JigsawFilters.isOn(this.filter()));
    this.started = true;
    void this.feed.load(); // the packages by name, for the mark on their pictures
    await this.load(1);
  }

  private async load(page: number): Promise<void> {
    const ticket = ++this.ticket;
    this.loading.set(true);
    try {
      const asked: JigsawFilter = { ...this.filter(), ...(this.view.favorites() ? { favorites: true as const } : {}), ...(this.view.solved() ? { solved: true as const } : {}) }; // only the favorites or the solved ones of the user, when the heart or the check says so (nobody plays: none, so everything)
      const found = await this.feed.home(JigsawFilters.query(listQuestion(asked, !!this.users.acting()), page, this.pageSize()) as JigsawSearchRequest);
      if (ticket !== this.ticket) return;
      this.page = page;
      this.tiles.update((now) => {
        if (page === 1) return found.tiles;
        const seen = new Set(now.map((tile) => tile.key)); // (a picture added since the page before would come twice)
        return [...now, ...found.tiles.filter((tile) => !seen.has(tile.key))];
      });
      this.hasMore.set(found.hasMore);
      this.failed.set(false);
    } catch {
      if (ticket === this.ticket) this.failed.set(true);
    } finally {
      if (ticket === this.ticket) this.loading.set(false);
    }
  }

  /** The next page of what was found is added to the end. */
  protected more(): void {
    if (this.loading() || !this.hasMore()) return;
    void this.load(this.page + 1);
  }
}
