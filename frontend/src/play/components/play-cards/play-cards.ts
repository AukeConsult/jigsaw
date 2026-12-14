import { WorkingBar } from '../../../app/jigsaw/working-bar/working-bar';
import { Component, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { NavigationTrigger } from '../../../app/core/navigation-trigger';
import { readPreference, writePreference } from '../../../app/core/preferences';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { ReadAgain } from '../../../app/jigsaw/read-again';
import { FeedService, HomeTile, isPicture } from '../../../app/jigsaw/feed.service';
import { FeedTile } from '../../../app/jigsaw/feed-tile/feed-tile';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawSearchRequest } from '../../../app/jigsaw/jigsaw.service';
import { LoadMore } from '../../../app/load-more/load-more';
import { PackageItem } from '../../../app/models/shared/feed-item';
import { readSession, writeSession } from '../../../app/core/session-storage';
import { HomeFeed } from '../../../app/models/shared/home-feed';
import { HomeShake } from '../../../app/models/shared/home-shake';
import { JigsawFilter, JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { TileShapes } from '../../../app/models/shared/tile-shape';
import { ListView } from '../../list-view';
import { PlayFeedFilters } from '../../play-feed-filters';
import { FeedFilters } from '../../../app/models/shared/feed-filter';
import { PlayListFilter, listQuestion } from '../../play-list-filter';
import { PlayCard } from '../play-card/play-card';

/** how many pages are read on at most to find the tile that was pressed last */
const FIND_PAGES = 40;
const LAST_TILE = 'play.lastTile';
/** the seed of the last opening of the home page, kept for the session (`core/session-storage.ts`) */
const HOME_SEED = 'play.homeSeed';

/**
 * **The home page: the service decides what is on it** (`FeedEngine`, through `FeedService.home`: found, filtered and ordered there), and this draws the tiles in the order they come. All the jigsaws, the newest first, as cards (no search, no list view and no count), filtered by what the preferences chose: the next page when the end comes into view. **The tiles keep the shapes of their
 * pictures** and lie in lines that are filled from side to side (`.tile-rows` in `styles.scss`): all a tile says here is its shape (`TileShapes`).
 * **The tile that was pressed last is kept as a preference (`play.lastTile`, the key of the tile), and when the person comes back to the home page by going back (Back, or the back of the browser: a visit by the logo or the menu starts at the top)
 * the pages are read on until that tile is there, and it is scrolled to the middle, focused and lit for a moment; when it is not there at the end, the page is at its top** (`showTile`).
 */
@Component({
  selector: 'play-cards',
  imports: [TranslocoDirective, PlayCard, FeedTile, LoadMore, WorkingBar],
  providers: [provideTranslocoScope('play'), provideTranslocoScope('jigsawList')],
  host: { class: 'd-block' },
  templateUrl: './play-cards.html',
})
export class PlayCards implements OnInit {
  protected readonly users = inject(JigsawUserService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** the page is opened by going back (not by a press on the logo or in the menu): the tile that was pressed last is found again */
  private readonly returning = inject(NavigationTrigger).wentBack;
  /** the tile pressed last, by its key (kept on the device: `play.lastTile`; read when the page is made) */
  private readonly lastTile = readPreference<string>(LAST_TILE, '', (v): v is string => typeof v === 'string');

  private readonly list = inject(PlayListFilter);
  private readonly again = inject(ReadAgain);
  private readonly feed = inject(FeedService);
  /** what the home page shows: here, whether only the favorites or only the solved are listed (the heart and the check on the top of the page) */
  protected readonly view = inject(ListView);

  /** the page of one account (`/play/<alias>/…`): what is its own alone, with none of the person's choices of the home page */
  readonly account = input<string>();
  /** what that feed is narrowed to, as it is kept for it (the funnel and the icons over it) */
  private readonly feeds = inject(PlayFeedFilters);
  private readonly keptFilter = computed(() => FeedFilters.filterOf(this.feeds.all(), this.account() ?? ''));
  private readonly keptOnly = computed(() => FeedFilters.onlyOf(this.feeds.all(), this.account() ?? ''));
  /** the feed is narrowed: an empty list then means nothing matches */
  protected readonly narrowed = computed(() => !!this.account() && (this.keptOnly().length > 0 || JigsawFilters.isOn(this.keptFilter())));

  /** how many jigsaws a page of the answer has */
  private readonly pageSize = 20;

  /** the tiles of the home page, as many pages as have been asked for */
  protected readonly tiles = signal<HomeTile[]>([]);
  readonly hasMore = signal(false);
  protected readonly isPicture = isPicture;
  /** the first tile that is a picture: the tips point at it (`data-tip="card"`) */
  protected readonly firstPicture = computed(() => this.tiles().find((tile) => isPicture(tile.item))?.key);
  /** some of the tiles are pictures or packages (with neither, it is said that there is no picture) */
  protected readonly hasContent = computed(() => this.tiles().some((tile) => isPicture(tile.item) || tile.item instanceof PackageItem));
  /** the seed of this opening of the home page: the order is shaken a little by it (`HomeShake`), and so are the gaps between the pictures with the word Play. A new one each time the page is opened; going back to the page keeps the one it had (so the tile that was pressed last is where it was) */
  private opened?: number;
  /** (none for the page of one account: it is the newest first, and the seed of the home page is left as it is) */
  private get seed(): number | undefined {
    return this.account() ? undefined : (this.opened ??= this.openSeed());
  }
  private openSeed(): number {
    const kept = this.returning ? readSession<number>(HOME_SEED, 0, (v): v is number => HomeShake.isSeed(v)) : 0;
    const seed = kept || HomeShake.newSeed();
    writeSession(HOME_SEED, seed);
    return seed;
  }
  /** the keys of the pictures that have the word Play written over them: 2, 3 or 4 pictures apart, by chance, the other tiles not counted (`HomeFeed.playPlaces`) */
  protected readonly playMarked = computed(() => {
    const pictures = this.tiles().filter((tile) => isPicture(tile.item));
    return new Set(HomeFeed.playPlaces(pictures.length, this.seed).map((place) => pictures[place].key));
  });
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
  /** the first page is read again while the tiles of the last answer are still shown (not the first time, which has its own wait, and not the next page, which `app-load-more` shows) */
  protected readonly reloading = computed(() => this.loading() && this.page1() && this.tiles().length > 0);
  private readonly page1 = signal(true);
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
    // A tile was pressed: its key is kept before the press is handled. The press may open the next page at once and take this list away, so a listener on the tile itself (or a write by an effect) would come too late; this one is on the way down to the tile (capture).
    const remember = (event: Event) => {
      const key = (event.target as Element).closest('[data-tile]')?.getAttribute('data-tile');
      if (key) writePreference(LAST_TILE, key);
    };
    this.host.nativeElement.addEventListener('click', remember, true);
    inject(DestroyRef).onDestroy(() => this.host.nativeElement.removeEventListener('click', remember, true));
    // the filter changes while the page is open (a choice in the dropdown over the tiles, or another account's filter): the list is asked for again, from the first page, with the new filter
    effect(() => {
      const chosen = this.list.filter();
      untracked(() => {
        if (!this.started || this.account() || chosen === this.filter()) return;
        this.filter.set(chosen);
        this.filtered.set(JigsawFilters.isOn(chosen));
        void this.load(1);
      });
    });
    // Refresh was pressed: the names of the packages and the first page are read again (the tiles stay until the answer is there)
    effect(() => {
      this.again.asked();
      untracked(() => {
        if (!this.started) return;
        void this.feed.load();
        void this.load(1);
      });
    });
    // a switch on the top of the page (the heart, the check, the star, the bookmark, the box): the list is asked for again, from the first page
    effect(() => {
      this.view.favorites();
      this.view.solved();
      this.view.starred();
      this.view.followed();
      this.view.packages();
      this.keptFilter();
      this.keptOnly();
      this.language(); // (the words come only in the language that is chosen: another language asks for the page again)
      untracked(() => {
        if (this.started) void this.load(1);
      });
    });
  }

  async ngOnInit(): Promise<void> {
    await this.list.ready; // who asks is read first (what a person may see depends on it), and the filter is the user's
    if (this.account()) await this.feeds.ready;
    this.filter.set(this.list.filter());
    this.filtered.set(!this.account() && JigsawFilters.isOn(this.filter()));
    this.started = true;
    void this.feed.load(); // the packages by name, for the mark on their pictures
    await this.load(1);
    if (this.returning && this.lastTile) await this.showTile(this.lastTile);
  }

  /** Reads the pages on until the tile is there (at most `FIND_PAGES` of them, and not when it is gone), then scrolls to it, focuses it and lights it for a moment; a tile that is not there after the pages are read leaves the page at its top. */
  private async showTile(key: string): Promise<void> {
    for (let more = 0; more < FIND_PAGES && !this.tiles().some((tile) => tile.key === key) && this.hasMore() && !this.failed(); more++) await this.load(this.page + 1);
    if (!this.tiles().some((tile) => tile.key === key)) {
      // it is not there (gone, hidden, or not among what is asked for now): the page is at its top
      const box = this.host.nativeElement.closest('.play-scroll') ?? document.scrollingElement;
      return box?.scrollTo({ top: 0 });
    }
    const tile = () => this.host.nativeElement.querySelector<HTMLElement>(`[data-tile="${CSS.escape(key)}"]`);
    const reveal = () => tile()?.scrollIntoView({ block: 'center' });
    setTimeout(() => {
      const found = tile();
      if (!found) return;
      reveal();
      found.focus({ preventScroll: true });
      found.classList.add('tile-returned');
      setTimeout(() => found.classList.remove('tile-returned'), 2600);
    }, 50); // (after the tiles are drawn)
    setTimeout(() => {
      // what is above the tiles may have grown meanwhile (the band of the rounds that are going is read after the page is drawn): once more, when the tile is not in the middle of the window any more
      const rect = tile()?.getBoundingClientRect();
      if (rect && (rect.bottom < 0 || rect.top > window.innerHeight)) reveal();
    }, 700);
  }

  private async load(page: number): Promise<void> {
    const ticket = ++this.ticket;
    this.page1.set(page === 1);
    this.loading.set(true);
    try {
      const account = this.account();
      // the feed of an account is narrowed by what is kept for it, the home page by its filter and its icons (nobody plays: the heart, the check and the bookmark ask for nothing)
      const home = (): JigsawFilter => {
        const asked: JigsawFilter = { ...this.filter(), ...(this.view.favorites() ? { favorites: true as const } : {}), ...(this.view.solved() ? { solved: true as const } : {}), ...(this.view.starred() ? { starred: true as const } : {}), ...(this.view.followed() ? { followed: true as const } : {}) };
        return this.view.packages() ? JigsawFilters.packagesOnly(asked) : asked;
      };
      const question = account ? FeedFilters.question(this.keptFilter(), this.keptOnly()) : home();
      const found = await this.feed.home({
        ...(JigsawFilters.query(listQuestion(question, !!this.users.acting()), page, this.pageSize) as JigsawSearchRequest),
        ...(account ? { account } : { seed: this.seed }),
      });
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
