import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { FeedItemData } from '../../models/shared/feed-item';
import { JigsawSummary } from '../../models/shared/jigsaw-search';

/** A page of what the editors look at, and how many of all of it wait: owner public, not on the front page. */
export interface Reviewed<T> {
  items: T[];
  total: number;
  hasMore: boolean;
  waiting: number;
  /** the accounts that have something in what is shown, and how much */
  owners: { id: string; count: number }[];
}

/** What the editors look at (`/jigsaw-review`, an admin's): the public and the owner public pictures and packages. Putting one on the front page is a save of the one field, by the services of pictures and packages. */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly http = inject(HttpClient);

  /** `owner`: one account's alone ('': everybody's) */
  pictures(page: number, waitingOnly: boolean, owner: string): Promise<Reviewed<JigsawSummary>> {
    return this.read<JigsawSummary>('pictures', { page, ...this.narrowed(waitingOnly, owner) });
  }

  packages(waitingOnly: boolean, owner: string): Promise<Reviewed<FeedItemData>> {
    return this.read<FeedItemData>('packages', this.narrowed(waitingOnly, owner));
  }

  private narrowed(waitingOnly: boolean, owner: string): Record<string, string | number> {
    return { ...(waitingOnly ? { waiting: 1 } : {}), ...(owner ? { owner } : {}) };
  }

  private read<T>(what: string, params: Record<string, string | number>): Promise<Reviewed<T>> {
    return firstValueFrom(this.http.get<Reviewed<T>>(`${environment.jigsawApi}/jigsaw-review/${what}`, { params }));
  }
}
