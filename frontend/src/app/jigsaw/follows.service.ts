import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { FollowKind } from '../models/shared/follow';
import { JigsawSummary } from '../models/shared/jigsaw-search';
import { JigsawUserSpec } from '../models/shared/jigsaw-user';
import { ActingIds } from './acting-ids';

/** What the page Following lists: the accounts and the pictures followed that can still be seen. */
export interface FollowedShown {
  accounts: Pick<JigsawUserSpec, 'id' | 'name' | 'username' | 'pictureAt'>[];
  pictures: JigsawSummary[];
}

/**
 * What the account that plays follows, accounts and single pictures (`models/shared/follow.ts`), read once for each account that plays. A follow changes at once and is put back if the server could not keep it.
 * Each is held as `<kind>:<id>`. Nobody: nothing is followed.
 */
@Injectable({ providedIn: 'root' })
export class FollowsService extends ActingIds {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.jigsawApi}/jigsaw-follows`;

  protected async fetch(): Promise<string[]> {
    const found = await firstValueFrom(this.http.get<{ accounts: string[]; pictures: string[] }>(this.url));
    return [...found.accounts.map((id) => `account:${id}`), ...found.pictures.map((id) => `picture:${id}`)];
  }

  follows(kind: FollowKind, id: string): boolean {
    return this.ids().has(`${kind}:${id}`);
  }

  /** Follows, or stops following. Nothing happens for nobody. */
  async set(kind: FollowKind, id: string, on: boolean): Promise<void> {
    if (!this.users.acting()) return;
    this.hold(`${kind}:${id}`, on);
    try {
      const url = `${this.url}/${kind}/${encodeURIComponent(id)}`;
      await firstValueFrom(on ? this.http.put(url, null) : this.http.delete(url));
      this.hold(`${kind}:${id}`, on); // (an account just made is read while this is on its way, and that answer may be older)
    } catch {
      this.hold(`${kind}:${id}`, !on); // it was not kept
    }
  }

  shown(): Promise<FollowedShown> {
    return firstValueFrom(this.http.get<FollowedShown>(`${this.url}/shown`));
  }

  private hold(key: string, on: boolean): void {
    this.ids.update((now) => {
      const next = new Set(now);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}
