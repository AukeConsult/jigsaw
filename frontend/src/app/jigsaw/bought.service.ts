import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { BoughtPackages } from '../models/shared/bought-package';
import { PackageItem } from '../models/shared/feed-item';
import { JigsawSpec } from '../models/shared/jigsaw-settings';
import { FeedService } from './feed.service';
import { holdsLink } from './share-keys';

/** The packages an account has got or bought (`/jigsaw-users/:id/bought-packages`). Only the account itself asks. Nothing is charged: payment is not built. */
@Injectable({ providedIn: 'root' })
export class BoughtService {
  private readonly http = inject(HttpClient);
  private readonly feed = inject(FeedService);

  private base(userId: string): string {
    return `${environment.jigsawApi}/jigsaw-users/${encodeURIComponent(userId)}/bought-packages`;
  }

  /** the ids of the packages the account has */
  async ids(userId: string): Promise<ReadonlySet<string>> {
    return new Set((await firstValueFrom(this.http.get<{ packageIds: string[] }>(this.base(userId)))).packageIds);
  }

  /** Whether the account may start a round of the picture. The same rule as the server's: it has the package of the picture, owns the picture, or owns the package (to try it out). A picture in no package is for anybody. **A link to the picture opens it too** (its key, or the round of a challenge, kept on the device). */
  async mayStart(jigsaw: JigsawSpec, account: string): Promise<boolean> {
    if (holdsLink(jigsaw.id)) return true;
    if (BoughtPackages.mayUse(jigsaw, account, await this.ids(account).catch(() => new Set<string>()))) return true;
    const found = await this.feed.package(jigsaw.packageId!).catch(() => null);
    return BoughtPackages.mayUse(jigsaw, account, new Set(), (found?.item as PackageItem | undefined)?.data.ownerUid);
  }

  /** gets (a free one) or buys the package */
  async get(userId: string, packageId: string): Promise<void> {
    await firstValueFrom(this.http.put(`${this.base(userId)}/${encodeURIComponent(packageId)}`, {}));
  }

  /** leaves the package again: it is as it was before it was added (the rounds already played are kept) */
  async leave(userId: string, packageId: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${this.base(userId)}/${encodeURIComponent(packageId)}`));
  }
}
