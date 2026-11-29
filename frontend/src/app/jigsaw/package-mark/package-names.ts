import { Injectable, inject, signal } from '@angular/core';
import { BoughtPackages } from '../../models/shared/bought-package';
import { FeedItem, FeedItems } from '../../models/shared/feed-item';
import { BoughtService } from '../bought.service';
import { FeedAdminService } from '../feed-admin.service';

/** how long what was read is used before it is read again (a package gets another name now and then) */
const KEEP_MS = 30_000;

/** **The packages an account may write, by their id**, for their names on the pictures that are in them (`app-package-mark`): read once for all the marks of a page. */
@Injectable({ providedIn: 'root' })
export class PackageNames {
  private readonly admin = inject(FeedAdminService);
  private readonly bought = inject(BoughtService);
  private readonly known = signal<ReadonlyMap<string, FeedItem>>(new Map());
  /** the packages the account has added */
  private readonly had = signal<ReadonlySet<string>>(new Set());
  private readFor = '';
  private readAt = 0;

  of(id: string): FeedItem | undefined {
    return this.known().get(id);
  }

  /** whether the account may be led to the editor of the package: it is one it may write, and it does not look at it as who bought it (`BoughtPackages.asBuyer`) */
  editable(id: string, me: string | undefined): boolean {
    const item = this.known().get(id);
    return !!item && !BoughtPackages.asBuyer(this.had().has(id), (item as { data?: { ownerUid?: string } }).data?.ownerUid, me);
  }

  /** Reads them for this account, unless that was done a moment ago. A failure (an account that writes no packages) leaves the marks without names. */
  async read(userId: string | undefined): Promise<void> {
    if (!userId || (userId === this.readFor && Date.now() - this.readAt < KEEP_MS)) return;
    if (userId !== this.readFor) {
      this.known.set(new Map());
      this.had.set(new Set());
    }
    this.readFor = userId;
    this.readAt = Date.now();
    try {
      const [found, had] = await Promise.all([this.admin.list('package', '', ''), this.bought.ids(userId).catch(() => new Set<string>())]);
      if (this.readFor !== userId) return;
      this.had.set(had);
      this.known.set(new Map(found.items.map((data) => [data.id, FeedItems.of(data)])));
    } catch {
      /* no names: the marks say "Package" */
    }
  }
}
