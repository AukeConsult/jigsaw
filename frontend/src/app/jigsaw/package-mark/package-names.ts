import { Injectable, inject, signal } from '@angular/core';
import { FeedItem, FeedItems } from '../../models/shared/feed-item';
import { FeedAdminService } from '../feed-admin.service';

/** how long what was read is used before it is read again (a package gets another name now and then) */
const KEEP_MS = 30_000;

/** **The packages an account may write, by their id**, for their names on the pictures that are in them (`app-package-mark`): read once for all the marks of a page. */
@Injectable({ providedIn: 'root' })
export class PackageNames {
  private readonly admin = inject(FeedAdminService);
  private readonly known = signal<ReadonlyMap<string, FeedItem>>(new Map());
  private readFor = '';
  private readAt = 0;

  of(id: string): FeedItem | undefined {
    return this.known().get(id);
  }

  /** Reads them for this account, unless that was done a moment ago. A failure (an account that writes no packages) leaves the marks without names. */
  async read(userId: string | undefined): Promise<void> {
    if (!userId || (userId === this.readFor && Date.now() - this.readAt < KEEP_MS)) return;
    if (userId !== this.readFor) this.known.set(new Map());
    this.readFor = userId;
    this.readAt = Date.now();
    try {
      const found = await this.admin.list('package', '', '');
      if (this.readFor === userId) this.known.set(new Map(found.items.map((data) => [data.id, FeedItems.of(data)])));
    } catch {
      /* no names: the marks say "Package" */
    }
  }
}
