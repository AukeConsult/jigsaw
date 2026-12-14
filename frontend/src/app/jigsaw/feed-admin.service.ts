import { JigsawVisibility } from '../models/shared/jigsaw-settings';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { FeedItemData } from '../models/shared/feed-item';
import { PostBody } from '../models/shared/post-body';
import { PackageChange } from '../models/shared/field-change';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { GeoPoint } from '../models/shared/location';

/** The kinds a publisher or an admin writes: each has its own collection and routes. */
export type FeedAdminKind = 'info' | 'offer' | 'package';

/** How the translation of a save went (the tile is saved in every case). */
export type TranslationResult = 'none' | 'done' | 'unavailable' | 'failed';

/** How the translation of the text of a post went (`bodyTranslation` of a save that sent a text): `partial` is some languages made and the rest left for later. */
export type BodyTranslation = TranslationResult | 'partial';

/** What a save answers: the tile as it is kept, how its words were translated and, when a text was sent, how the text was. */
export interface SavedTile {
  item: FeedItemData;
  translation: TranslationResult;
  bodyTranslation?: BodyTranslation;
}

/** What an author sends: the words in the master language, where it leads and when it is shown. */
export interface FeedBody {
  masterLanguage: string;
  title: string;
  /** the words of an offer or a package; a blog post sends none: its tile's words are made from its text (`markdown`) by the service */
  text?: string;
  label?: string;
  route?: string;
  link?: string;
  from?: number;
  to?: number;
  slot?: number;
  /** the class of information and of an offer: A, B or C (C takes it away) */
  grade?: string;
  /** who sees it on the home page: `everyone`, `owner` (private: only its owner, with a banner) or `hidden` */
  visibility?: JigsawVisibility;
  /** a package: what it costs in cents (nothing: free) and the currency */
  price?: number;
  currency?: string;
  /** a package: its categories */
  categories?: string[];
  /** a package: where it is from (`Locations`; none sent: it says nothing) */
  location?: string;
  place?: string;
  point?: GeoPoint;
  /** a post (an information): its text in Markdown, in the master language; none sent leaves the text as it is, an empty one takes it away */
  markdown?: string;
  /** a post: the id of the image that is its icon on the tile (an empty one takes it away; none sent leaves it) */
  icon?: string;
}

/** One image that belongs to a post, and when it was stored. */
export interface PostImage {
  id: string;
}

/**
 * The tiles of the home page that a publisher or an admin writes (`/jigsaw-info`, `/jigsaw-offers`): the list with a search and a status, one tile, and add, change and delete. A publisher has their own, an admin
 * every tile. The server has the AI make the words of the other languages when a tile is saved.
 */
@Injectable({ providedIn: 'root' })
export class FeedAdminService {
  private readonly http = inject(HttpClient);

  private base(kind: FeedAdminKind): string {
    return `${environment.jigsawApi}/${kind === 'info' ? 'jigsaw-info' : kind === 'offer' ? 'jigsaw-offers' : 'jigsaw-packages'}`;
  }

  list(kind: FeedAdminKind, search: string, status: string): Promise<{ items: FeedItemData[]; now: number }> {
    const params: Record<string, string> = {};
    if (search.trim()) params['search'] = search.trim();
    if (status) params['status'] = status;
    return firstValueFrom(this.http.get<{ items: FeedItemData[]; now: number }>(this.base(kind), { params }));
  }

  get(kind: FeedAdminKind, id: string): Promise<{ item: FeedItemData; now: number }> {
    return firstValueFrom(this.http.get<{ item: FeedItemData; now: number }>(`${this.base(kind)}/${encodeURIComponent(id)}`));
  }

  create(kind: FeedAdminKind, body: FeedBody): Promise<SavedTile> {
    return firstValueFrom(this.http.post<SavedTile>(this.base(kind), body));
  }

  /** saves the tile; `translate` false leaves the other languages as they are (what the editor's own saving does) */
  update(kind: FeedAdminKind, id: string, body: FeedBody, translate = true): Promise<SavedTile> {
    return firstValueFrom(this.http.put<SavedTile>(`${this.base(kind)}/${encodeURIComponent(id)}`, body, translate ? {} : { params: { translate: 'no' } }));
  }

  /** saves only these fields of a package (`PackageFieldChange`); a new title is translated anew */
  patchPackage(id: string, change: PackageChange): Promise<SavedTile> {
    return firstValueFrom(this.http.patch<SavedTile>(`${this.base('package')}/${encodeURIComponent(id)}`, change));
  }

  /** the text of a post in every language there is one (the editor's: whoever may change the post) */
  async bodies(id: string): Promise<PostBody[]> {
    return (await firstValueFrom(this.http.get<{ bodies: PostBody[] }>(`${this.base('info')}/${encodeURIComponent(id)}/body`))).bodies;
  }

  /** the text of a post in another language, corrected by hand (it is then the author's) */
  async correctBody(id: string, language: string, markdown: string): Promise<PostBody> {
    return (await firstValueFrom(this.http.put<{ body: PostBody }>(`${this.base('info')}/${encodeURIComponent(id)}/body/${encodeURIComponent(language)}`, { markdown }))).body;
  }

  /** gives a language of a post back to the AI: its text is taken away and made again when it is needed */
  resetBody(id: string, language: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base('info')}/${encodeURIComponent(id)}/body/${encodeURIComponent(language)}`));
  }

  /** the images that belong to a post */
  async images(id: string): Promise<PostImage[]> {
    return (await firstValueFrom(this.http.get<{ images: PostImage[] }>(`${this.base('info')}/${encodeURIComponent(id)}/images`))).images;
  }

  /** sends an image to a post (the file is the request body; the service finds out what it is); gives its id */
  async uploadImage(id: string, file: Blob): Promise<string> {
    return (await firstValueFrom(this.http.post<{ id: string }>(`${this.base('info')}/${encodeURIComponent(id)}/images`, file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }))).id;
  }

  removeImage(id: string, image: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base('info')}/${encodeURIComponent(id)}/images/${encodeURIComponent(image)}`));
  }

  /** the pictures of a package (its owner, or an admin) */
  async pictures(id: string): Promise<JigsawSummary[]> {
    return (await firstValueFrom(this.http.get<{ pictures: JigsawSummary[] }>(`${this.base('package')}/${encodeURIComponent(id)}/pictures`))).pictures;
  }

  remove(kind: FeedAdminKind, id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base(kind)}/${encodeURIComponent(id)}`));
  }
}
