import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { FeedItem, FeedItemData, FeedItems, FeedStatus, FeedText, PictureItem } from '../models/shared/feed-item';
import { PostBody } from '../models/shared/post-body';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { storedUserId } from '../core/stored-user';
import { LanguageService } from '../core/language.service';
import { homeCache, keepFor } from './home-cache';
import { JigsawSearchRequest } from './jigsaw.service';

/** One tile of the home page, with a key of its own. */
export interface HomeTile {
  key: string;
  item: FeedItem;
}

/** What the page of a post is given (`GET /jigsaw-feed/post/:id`): `mine` says the account may change it, and then `status` is told too. */
export interface PostRead {
  item: FeedItemData;
  body: Pick<PostBody, 'language' | 'markdown' | 'by'>;
  mine: boolean;
  status?: FeedStatus;
}

/**
 * The tiles of the home page that are not pictures (information, offers, packages), read from the API (`GET /jigsaw-feed`), and the pages of the home page as the service
 * orders them (`home`). The pages of the packages find their tiles here. Tiles of the app's own (made in the frontend, `source: 'local'`) would be added
 * to `others` here too.
 */
@Injectable({ providedIn: 'root' })
export class FeedService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService).lang;

  /** the tiles that are not pictures, as the objects */
  readonly others = signal<FeedItem[]>([]);

  /** Reads the tiles again (the home page asks when it opens). Tiles that cannot be read leave the list as it is: the pictures are the page. */
  async load(): Promise<void> {
    try {
      const key = `feed:${storedUserId() ?? ''}`;
      const kept = homeCache.get(key) as { items: FeedItemData[] } | undefined; // (kept for a minute: `homeCache`)
      const asked = homeCache.generation();
      const found = kept ?? (await firstValueFrom(this.http.get<{ items: FeedItemData[] }>(`${environment.jigsawApi}/jigsaw-feed`)));
      if (!kept) homeCache.set(key, found, asked);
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
  async package(id: string, pictures?: number): Promise<{ item: FeedItem; pictures: JigsawSummary[]; bought: boolean; expired: boolean } | null> {
    try {
      const found = await firstValueFrom(this.http.get<{ item: FeedItemData; pictures: JigsawSummary[]; bought: boolean; expired?: boolean }>(`${environment.jigsawApi}/jigsaw-feed/package/${encodeURIComponent(id)}${pictures === undefined ? '' : `?pictures=${pictures}`}`));
      return { item: FeedItems.of(found.item), pictures: found.pictures, bought: found.bought, expired: !!found.expired };
    } catch {
      return null;
    }
  }

  /** A post for its page: the tile, the body in the language (else the master's: its `language` says which) and whether the account may change it (then also its status); null when it is not found. */
  async post(id: string, language: string): Promise<PostRead | null> {
    try {
      return await firstValueFrom(this.http.get<PostRead>(`${environment.jigsawApi}/jigsaw-feed/post/${encodeURIComponent(id)}`, { params: { language } }));
    } catch {
      return null;
    }
  }

  /** The body of a post in one language, made by the service now (asked when the reader's language has none); null when it cannot be done. */
  async translatePost(id: string, language: string): Promise<PostBody | null> {
    try {
      return (await firstValueFrom(this.http.post<{ body: PostBody }>(`${environment.jigsawApi}/jigsaw-feed/${encodeURIComponent(id)}/body/translate`, { language }))).body;
    } catch {
      return null;
    }
  }

  /** where an image that belongs to a post is read */
  postImageUrl(postId: string, imageId: string): string {
    return `${environment.jigsawApi}/jigsaw-feed/${encodeURIComponent(postId)}/images/${encodeURIComponent(imageId)}`;
  }

  /** The words of a tile in every language, the missing ones made by the service now (asked when a reader's language is lacking; fails when it cannot be done). */
  async translate(id: string): Promise<FeedText[]> {
    return (await firstValueFrom(this.http.post<{ texts: FeedText[] }>(`${environment.jigsawApi}/jigsaw-feed/${encodeURIComponent(id)}/translate`, {}))).texts;
  }

  /**
   * **A page of the home page, as the service made it** (`FeedEngine`: what is found, filtered and ordered is all decided there; the page only draws it, in this order). Each tile has a key of its own.
   */
  async home(request: JigsawSearchRequest): Promise<{ tiles: HomeTile[]; hasMore: boolean }> {
    let params = new HttpParams();
    let question = new HttpParams(); // (the same, without the page)
    // the words are sent only in the language that is chosen (and the one they were written in): a change of language asks again
    for (const [name, value] of Object.entries({ ...request, language: this.language() })) {
      if (value === null || value === undefined) continue;
      const text = Array.isArray(value) ? value.join(',') : String(value);
      params = params.set(name, text);
      if (name !== 'page') question = question.set(name, text);
    }
    // the same question by the same account, within a minute: the answer that was kept; **any change of the filter or the choice drops all that was kept** (`homeCache`, `keepFor`)
    // (the page of one account is not kept, and leaves what is kept of the home page as it is)
    if (!request.account) keepFor(`${storedUserId() ?? ''}:${question.toString()}`);
    const key = `home:${storedUserId() ?? ''}:${params.toString()}`;
    const kept = request.account ? undefined : (homeCache.get(key) as { tiles: HomeTile[]; hasMore: boolean } | undefined);
    if (kept) return kept;
    const asked = homeCache.generation();
    const found = await firstValueFrom(this.http.get<{ entries: ({ picture: JigsawSummary } | { tile: FeedItemData; at: number })[]; hasMore: boolean }>(`${environment.jigsawApi}/jigsaw-search/home`, { params }));
    const tiles = found.entries.map((entry) => ('picture' in entry ? { key: `picture:${entry.picture.id}`, item: PictureItem.from(entry.picture) } : { key: entry.tile.id, item: FeedItems.of(entry.tile) }));
    const answer = { tiles, hasMore: found.hasMore };
    if (!request.account) homeCache.set(key, answer, asked); // (not kept when a write cleared the cache while this was on its way)
    return answer;
  }
}

/** A tile that is a picture (the page draws it as a card). */
export const isPicture = (tile: FeedItem): tile is PictureItem => tile instanceof PictureItem;
