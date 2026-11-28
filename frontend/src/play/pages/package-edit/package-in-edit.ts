import { Injectable, signal } from '@angular/core';
import { FeedItemData, FeedItems, PackageItem } from '../../../app/models/shared/feed-item';

/** What the page of a package and the contents of its two tabs share: the package as it is kept, and how many pictures are in it. The page provides it. */
@Injectable()
export class PackageInEdit {
  /** the package (null: a new one, or not read yet) */
  readonly item = signal<PackageItem | null>(null);
  /** how many pictures are in it (null: not read) */
  readonly pictureCount = signal<number | null>(null);
  /** the form is being saved on the way to the pictures: the tab says so */
  readonly moving = signal(false);
  /** the person comes straight from saving a new package: the pictures say it, once */
  arrived = false;

  keep(data: FeedItemData): void {
    this.item.set(FeedItems.of(data) as PackageItem);
  }
}
