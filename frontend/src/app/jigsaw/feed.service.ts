import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { FeedItem, FeedItemData, FeedItems, PictureItem } from '../models/shared/feed-item';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { JigsawSearchRequest } from './jigsaw.service';

/** One tile of the home page, with a key of its own. */
export interface HomeTile {
  key: string;
  item: FeedItem;
}

/**
 * The tiles of the home page that are not pictures (information, offers, packages), read from the API (`GET /jigsaw-feed`), and the pages of the home page as the service
 * mixes them (`home`). The pages of the packages find their tiles here. Tiles of the app's own (made in the frontend, `source: 'local'`) would be added
 * to `others` here too.
 */
@Injectable({ providedIn: 'root' })
export class FeedService {
  private readonly http = inject(HttpClient);

  /** the tiles that are not pictures, as the objects */
  readonly others = signal<FeedItem[]>([]);

  /** Reads the tiles again (the home page asks when it opens). Tiles that cannot be read leave the list as it is: the pictures are the page. */
  async load(): Promise<void> {
    try {
      const found = await firstValueFrom(this.http.get<{ items: FeedItemData[] }>(`${environment.jigsawApi}/jigsaw-feed`));
      this.others.set(found.items.map((data) => FeedItems.of(data)));
    } catch {
      /* no tiles: only the pictures */
    }
  }

  /** The packages the account that plays has got, also those that are not on the home page any more (none when they cannot be read). */
  async mine(): Promise<FeedItem[]> {
    try {
      const found = await firstValueFrom(this.http.get<{ items: FeedItemData[] }>(`${environment.jigsawApi}/jigsaw-feed/mine`));
      return found.items.map((data) => FeedItems.of(data));
    } catch {
      return [];
    }
  }

  /** A package with all its public pictures, whether the account has got it and may play them (for its page); null when there is no such package. */
  async package(id: string): Promise<{ item: FeedItem; pictures: JigsawSummary[]; bought: boolean } | null> {
    try {
      const found = await firstValueFrom(this.http.get<{ item: FeedItemData; pictures: JigsawSummary[]; bought: boolean }>(`${environment.jigsawApi}/jigsaw-feed/package/${encodeURIComponent(id)}`));
      return { item: FeedItems.of(found.item), pictures: found.pictures, bought: found.bought };
    } catch {
      return null;
    }
  }

  /**
   * **A page of the home page, as the service made it** (`FeedEngine`: what is found, filtered and mixed is all decided there; the page only draws it, in this order). `seed` is the visit's number, the same on every
   * page. Each tile has a key of its own, since a package comes more than once.
   */
  async home(request: JigsawSearchRequest, seed: number): Promise<{ tiles: HomeTile[]; hasMore: boolean }> {
    let params = new HttpParams().set('seed', seed);
    for (const [name, value] of Object.entries(request)) if (value !== null && value !== undefined) params = params.set(name, Array.isArray(value) ? value.join(',') : String(value));
    const found = await firstValueFrom(this.http.get<{ entries: ({ picture: JigsawSummary } | { tile: FeedItemData; at: number })[]; hasMore: boolean }>(`${environment.jigsawApi}/jigsaw-search/home`, { params }));
    const tiles = found.entries.map((entry) => ('picture' in entry ? { key: `picture:${entry.picture.id}`, item: PictureItem.from(entry.picture) } : { key: `${entry.tile.id}@${entry.at}`, item: FeedItems.of(entry.tile) }));
    return { tiles, hasMore: found.hasMore };
  }
}

/** A tile that is a picture (the page draws it as a card). */
export const isPicture = (tile: FeedItem): tile is PictureItem => tile instanceof PictureItem;
