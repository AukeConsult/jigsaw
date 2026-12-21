import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { PageInfo } from '../../../app/core/page-info';
import { AccountAliases } from '../../../app/jigsaw/account-aliases';
import { AdminClassify } from '../../../app/jigsaw/admin-classify/admin-classify';
import { BoughtService } from '../../../app/jigsaw/bought.service';
import { CategoryTags } from '../../../app/jigsaw/category-tags/category-tags';
import { LocationTags } from '../../../app/jigsaw/location-tags/location-tags';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { AccountLimits } from '../../../app/models/shared/account-limits';
import { BoughtPackages } from '../../../app/models/shared/bought-package';
import { FeedItemData, FeedItems, PackageItem } from '../../../app/models/shared/feed-item';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';
import { TileShapes } from '../../../app/models/shared/tile-shape';
import { TileSizeSwitch } from '../../../app/jigsaw/tile-size-switch/tile-size-switch';
import { TileDetailsSwitch } from '../../../app/jigsaw/tile-details-switch/tile-details-switch';
import { LoadMore } from '../../../app/load-more/load-more';
import { Revealed } from '../../../app/load-more/revealed';
import { PlayCard } from '../../components/play-card/play-card';
import { AccountBanner } from '../../components/account-banner/account-banner';
import { JigsawUserSpec } from '../../../app/models/shared/jigsaw-user';
import { priceText } from '../../../app/payments/price-text';
import { FEED_PATHS } from '../feed/feed-kind';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';

/**
 * The page of the route `/play/package/:id`, where a package tile leads: **a package**, with its words in the language that is chosen, whether it is free or what it costs, who published it, and its pictures as cards. **Its owner has a button on top to edit it** (an admin too, unless they have added it: then they look as a buyer does). On top is also the
 * button that **adds it to my pictures (free) or buys it** (nothing is charged: payment is not built): it is then kept under the account (`bought-packages`), its pictures are in the account's search and the cards open the start of
 * a round. Until then the cards are only looked at (a lock on each). Its owner and an admin may open the pictures without having got it. **Whoever has added it and did not make it can leave it again** (Leave package next to the mark In my pictures, asked
 * first; for a priced package it says nothing is refunded): the page is then as before it was added, and the rounds played are kept. A link leads to all the packages.
 *
 * **Shared from the feed of an account, `/play/<alias>/packageview/:id`** (the route says `feed`), it has the banner of that account on top, which leads to the rest of the feed.
 */
@Component({
  selector: 'play-package',
  imports: [TranslocoDirective, RouterLink, PlayCard, CategoryTags, LocationTags, AdminClassify, LoadMore, TileSizeSwitch, TileDetailsSwitch, AccountBanner, AccountLink],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './package.html',
})
export class PlayPackage {
  private readonly address = inject(ActivatedRoute).snapshot;
  private readonly id = this.address.paramMap.get('id') ?? '';
  /** the account whose feed it was shared from, when the package is its own */
  protected readonly feedOf = signal<JigsawUserSpec | null>(null);
  private readonly feed = inject(FeedService);
  /** the words of the package in the language that is chosen, made now when it lacks them */
  protected readonly words = inject(FeedWords);
  private readonly bought = inject(BoughtService);
  private readonly accounts = inject(AccountAliases);
  protected readonly users = inject(JigsawUserService);
  protected readonly language = inject(LanguageService).lang;
  protected readonly item = signal<PackageItem | null>(null);
  private readonly info = inject(PageInfo);
  /** the page is told to a search engine by the name and the words of its package, in the reader's language */
  private readonly titled = effect(() => {
    const pack = this.item();
    if (pack) this.info.about(this.words.of(pack).titleFor(this.language()), this.words.of(pack).textFor(this.language()));
  });
  protected readonly packagesPath = FEED_PATHS.package;
  /** the owner has a button to its form, and an admin who has not added it (`BoughtPackages.asBuyer`): who has added it only looks; only a publisher may open that page */
  protected readonly mayEdit = computed(() => {
    const pack = this.item();
    const me = this.users.acting();
    return !!pack && !!me && this.users.mayPublish() && FeedItems.mayChange(pack.data, me.id, this.users.isAdmin()) && !BoughtPackages.asBuyer(this.had(), pack.data.ownerUid, me.id);
  });
  /** the time of the package is past (its owner, an admin and who has got it open it all the same): said on top, as the server says it */
  protected readonly expired = signal(false);
  /** who has published it: the name of its owner's account, or '' */
  protected readonly publisher = computed(() => this.accounts.nameOf(this.item()?.data.ownerUid));
  protected readonly pictures = signal<JigsawSummary[]>([]);
  /** the pictures are drawn a part at a time, the next part as the end of the list comes near */
  protected readonly revealed = new Revealed(() => this.pictures());
  /** the width of a picture's tile for each unit of its height */
  protected shapeOf(picture: JigsawSummary): number {
    return TileShapes.of(picture.width, picture.height);
  }
  /** the account has got the package */
  protected readonly had = signal(false);
  /** the account has added the package and did not make it, so it may leave it again (`BoughtPackages.asBuyer`: the maker's package is theirs, there is nothing to leave) */
  protected readonly mayLeave = computed(() => BoughtPackages.asBuyer(this.had(), this.item()?.data.ownerUid, this.users.acting()?.id));
  /** Leave package was pressed: the question is shown, with Yes and Cancel */
  protected readonly asking = signal(false);
  /** nobody plays, or the account that plays has no name: kind 1 of `logon-walkthrough.md`. It is asked to log on or make an account (the account page asks the dialogs), not to lock one it has not made. */
  protected readonly visitor = computed(() => !this.users.acting() || this.users.anonymous());
  /** a picture was pressed by somebody who cannot play it yet: the popup says to log on or make an account (a visitor), or to add a password to the account (a guest account) */
  protected readonly logonAsk = signal(false);
  /** the account that plays cannot add packages: it is not verified (an admin is not stopped) */
  protected readonly unverified = computed(() => {
    const me = this.users.acting();
    return !!me && !this.users.isAdmin() && !!AccountLimits.packageError(me);
  });
  /** a press on a picture of the package asks for a login first: a visitor, or a guest account that has not added the package (it cannot until it has a password) */
  protected readonly pressAsks = computed(() => this.visitor() || (this.unverified() && !this.had() && !this.owns()));
  /** the account that plays owns the package: a press on a picture opens it to be looked at and changed, not the start of a round */
  protected readonly owns = computed(() => !!this.users.acting() && this.item()?.data.ownerUid === this.users.acting()!.id);
  /** whether no round of this picture can be started by who plays (`BoughtPackages.mayUse`, the rule the server starts rounds by: it has not added the package, and owns neither the package nor the picture; an admin neither) */
  protected locked(picture: JigsawSummary): boolean {
    const pack = this.item();
    return !BoughtPackages.mayUse(picture, this.users.acting()?.id, new Set(pack && this.had() ? [pack.id] : []), pack?.data.ownerUid);
  }
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    void this.users.load().then(() => this.read());
  }

  private async read(): Promise<void> {
    const found = await this.feed.package(this.id);
    if (found) {
      this.item.set(found.item as PackageItem);
      this.pictures.set(found.pictures);
      this.had.set(found.bought);
      this.expired.set(found.expired);
      if (this.address.data['feed']) {
        const owner = await this.users.lookup(this.address.paramMap.get('alias') ?? '').catch(() => null);
        this.feedOf.set(owner?.username && owner.id === (found.item as PackageItem).data.ownerUid ? owner : null);
      }
    }
    this.loading.set(false);
  }

  /** An admin changed the package: what was saved is shown (what is only sent, such as the pictures of its tile, stays). */
  protected saved(data: FeedItemData): void {
    const now = this.item();
    if (now) this.item.set(FeedItems.of({ ...now.data, texts: data.texts, categories: data.categories, grade: data.grade, visibility: data.visibility }) as PackageItem);
  }

  /** Gets or buys the package, and reads the page again: the pictures can be opened. */
  protected async get(): Promise<void> {
    const me = this.users.acting();
    if (!me || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.bought.get(me.id, this.id);
      await this.read();
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  /** Leaves the package (after the question), and reads the page again: it is as it was before it was added, its pictures locked. */
  protected async leave(): Promise<void> {
    const me = this.users.acting();
    if (!me || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.bought.leave(me.id, this.id);
      this.asking.set(false);
      await this.read();
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected price(item: PackageItem): string {
    return item.isFree ? '' : priceText(item.price, item.currency, this.language());
  }
}
