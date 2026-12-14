import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { FeedFilter, FeedFilters, FeedIcon } from '../app/models/shared/feed-filter';
import { JigsawFilter, JigsawFilters } from '../app/models/shared/jigsaw-filter';
import { ContinentOf, Located } from '../app/models/shared/location';
import { JigsawUserService } from '../app/jigsaw/jigsaw-user.service';
import { forgetPreference, readPreference, writePreference } from '../app/core/preferences';

/** Where the app keeps what the feeds of accounts are narrowed to, on the device (rule 12 of `CLAUDE.md`): it works when nobody plays. */
const FEEDS_KEY = 'play.feedFilters';

/** They are forgotten on this device (a sign-out): they were the choices of the one who left. */
export const forgetFeedFilters = (): void => forgetPreference(FEEDS_KEY);

/** how long after the last choice it is kept with the account (one choice after another is one save) */
const SAVE_PAUSE_MS = 800;

/**
 * **What the person has narrowed each account's feed to** (`FeedFilters`: the choices of the filter and the icons that are on): kept on the device at once and, for an account that acts, with it, so it is the same on every
 * device. Which list it is goes by who acts, as for the home page's filter (`PlayListFilter`): the account's own, at the start the device's when the account has none. **The account is read by itself** (only it is told
 * the list), and nothing is kept with it before it has been read, or a list that could not be read would be written over.
 */
@Injectable({ providedIn: 'root' })
export class PlayFeedFilters {
  private readonly users = inject(JigsawUserService);

  /** every feed that is narrowed, the last changed first */
  readonly all = signal<FeedFilter[]>(readPreference<FeedFilter[]>(FEEDS_KEY, [], FeedFilters.is));
  /** the user has been read, and what belongs to the user is taken: ask this before asking for a feed */
  readonly ready: Promise<void>;

  /** whose list this is: undefined until the user has been read, then the id of the account (null: nobody) */
  private owner: string | null | undefined;
  /** the account's own list has been read, so it may be written */
  private synced = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.ready = this.users.load().then(() => this.adopt());
    effect(() => {
      const id = this.users.acting()?.id ?? null;
      untracked(() => {
        if (this.owner !== undefined && id !== this.owner) void this.adopt();
      });
    });
  }

  /** The feed of this account is narrowed like this from now on. Nothing happens when it is what it is already. */
  set(account: string, filter: JigsawFilter, only: FeedIcon[]): void {
    if (filter === FeedFilters.filterOf(this.all(), account) && only === FeedFilters.onlyOf(this.all(), account)) return;
    this.keep(FeedFilters.with(this.all(), account, filter, only));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keepWithUser(), SAVE_PAUSE_MS);
  }

  /** An icon over this account's feed is pressed. */
  toggle(account: string, icon: FeedIcon, on: boolean): void {
    const only = FeedFilters.onlyOf(this.all(), account).filter((other) => other !== icon);
    this.set(account, FeedFilters.filterOf(this.all(), account), on ? [...only, icon] : only);
  }

  /** A picture was made: on the maker's own feed, its categories and where it is from are added to the filter, so it is not left out (as on the home page, `PlayListFilter.addPicture`). */
  async addPicture(categories: readonly string[], located: Located, continentOf?: ContinentOf): Promise<void> {
    await this.ready;
    const me = this.users.acting()?.id;
    if (!me) return;
    const filter = FeedFilters.filterOf(this.all(), me);
    this.set(me, JigsawFilters.withLocation(JigsawFilters.withCategories(filter, categories), located, continentOf), FeedFilters.onlyOf(this.all(), me));
  }

  private async keepWithUser(): Promise<void> {
    this.timer = undefined;
    if (this.synced) await this.users.keep({ feedFilters: this.all() }).catch(() => undefined);
  }

  /** Takes what belongs to whoever acts: the account's own list; at the start the device's when the account has none. */
  private async adopt(): Promise<void> {
    const id = this.users.acting()?.id ?? null;
    const first = this.owner === undefined;
    clearTimeout(this.timer); // a choice not kept yet belonged to the one who made it
    this.timer = undefined;
    this.owner = id;
    this.synced = false;
    const own = id ? await this.users.own(id).catch(() => null) : null;
    if (this.owner !== id) return; // another account acts by now
    this.synced = !!own;
    if (own?.feedFilters) this.keep(own.feedFilters);
    else if (!first && (!id || own)) this.keep([]);
  }

  private keep(all: FeedFilter[]): void {
    this.all.set(all);
    writePreference(FEEDS_KEY, all);
  }
}
