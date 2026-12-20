import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../core/language.service';
import { AccountAliases } from '../account-aliases';
import { FeedService } from '../feed.service';
import { FeedWords } from '../feed-words.service';
import { JigsawImageService } from '../jigsaw-image.service';
import { FEED_TEXT_MAX, FeedAction, FeedItem, InfoItem, KeptItem, OfferItem, PackageItem } from '../../models/shared/feed-item';
import { ArrivingPicture } from '../../core/arriving-picture';
import { SharePage } from '../../models/shared/share-page';
import { ShareButton } from '../share-button/share-button';
import { JigsawUserService } from '../jigsaw-user.service';
import { renderMarkdown } from '../../core/markdown';
import { PostBodies } from '../../models/shared/post-body';
import { PartSizes } from '../../models/shared/part-size';
import { PartSizeChoice } from '../part-sizes';
import { AccountLink } from '../account-link/account-link';

/**
 * A tile of the home page that is not a picture: information, an offer or a package, each in its own form but in the same frame as a card, so the grid stays in line. It is shared by the list of the home page, My packages
 * and the page of all the packages. The words are in the language that is chosen (`titleFor`, `textFor` and `labelFor`: the master's where a language has none). **A package has the alias of the account it is from stamped on it.** A press does what the tile's `action()` says (a page of the site, another site, or nothing); a tile with nothing to do is not pressed.
 */
@Component({
  selector: 'app-feed-tile',
  imports: [TranslocoDirective, ArrivingPicture, ShareButton, AccountLink],
  providers: [provideTranslocoScope('play')],
  templateUrl: './feed-tile.html',
  host: { class: 'd-block h-100' },
})
export class FeedTile {
  private readonly router = inject(Router);
  protected readonly users = inject(JigsawUserService);
  /** the words are shown in the language that is chosen, and change with it */
  protected readonly language = inject(LanguageService).lang;

  private readonly images = inject(JigsawImageService);
  private readonly aliases = inject(AccountAliases);
  private readonly words = inject(FeedWords);
  private readonly feed = inject(FeedService);
  private readonly tileSize = inject(PartSizeChoice).tileSize;

  readonly item = input.required<FeedItem>();
  /** a package: a small Share over the lower left corner of its picture (the pages of an account) */
  readonly share = input(false);
  /** the tile is on the page of an account: a package that is on the front page has its own border (as a picture card, `PlayCard.frontMark`) */
  readonly frontMark = input(false);
  protected readonly front = computed(() => {
    const item = this.item();
    return this.frontMark() && item instanceof PackageItem && item.isOnFrontPage;
  });
  /** what Share sends: the preview of the package, which leads to it under its account */
  protected readonly shareLink = computed(() => SharePage.packageLink(window.location.origin, this.item().id));

  /** the tile with its words in the language that is chosen (made now when it lacks them, `FeedWords`) */
  private readonly shown = computed(() => this.words.of(this.item()));
  protected readonly info = computed(() => (this.shown() instanceof InfoItem ? (this.shown() as InfoItem) : null));
  protected readonly offer = computed(() => (this.shown() instanceof OfferItem ? (this.shown() as OfferItem) : null));
  protected readonly pack = computed(() => (this.shown() instanceof PackageItem ? (this.shown() as PackageItem) : null));
  protected readonly action = computed<FeedAction>(() => this.item().action());
  /** the words of the tile in the chosen language, drawn as Markdown (a post's start is plain words, an older information or an offer may have lists and marks) */
  protected readonly textHtml = computed(() => {
    const words = this.info() ?? this.offer() ?? this.pack();
    const text = words?.textFor(this.language()) ?? '';
    // a post's text is kept for the largest tile; a smaller tile carries fewer of its letters (`PartSizes.ingressChars`)
    return renderMarkdown(this.info()?.data.hasBody ? PostBodies.ingressOf(text, FEED_TEXT_MAX, '', PartSizes.ingressChars(this.tileSize.value())) : text);
  });
  /** the alias of the account a package is from, or '' */
  protected readonly alias = computed(() => this.aliases.of(this.pack()?.data.ownerUid));
  /** the time of the tile is past (its owner is shown it all the same, in the list of what they made): a red border says so */
  protected readonly expired = computed(() => {
    const item = this.item();
    return item instanceof KeptItem && item.status(Date.now()) === 'expired';
  });
  /** the tile is private: only its owner sees it, and a banner says so */
  protected readonly private = computed(() => {
    const item = this.item();
    return item instanceof KeptItem && item.isPrivate;
  });

  /** A post with an icon: the small picture beside its title, read through the API (the image of the post, its small copy). Not shown when it could not be read. */
  protected readonly icon = computed(() => {
    const item = this.item();
    const data = item instanceof KeptItem ? item.data : null;
    return data?.kind === 'info' && data.icon && !this.noIcon() ? `${this.feed.postImageUrl(data.id, data.icon)}/thumb` : null;
  });
  protected readonly noIcon = signal(false);

  /** A package: one picture of its collection, chosen at random (the answer names a few: a tile shows another one each time the page is opened), and its address. */
  protected readonly cover = computed(() => {
    const item = this.item(); // (not the shown one: words that come later do not change the picture)
    const ids = item instanceof PackageItem ? (item.data.coverIds ?? []) : [];
    return ids.length ? this.images.thumbUrl({ id: ids[Math.floor(Math.random() * ids.length)] }) : null;
  });
  /** the package has no picture, or the picture could not be read: the box is empty */
  protected readonly noCover = signal(false);
  /** what a package costs, written for the language and the currency; nothing for a free one */
  protected readonly price = computed(() => {
    const k = this.pack();
    if (!k || k.isFree) return '';
    try {
      return new Intl.NumberFormat(this.language(), { style: 'currency', currency: k.currency }).format(k.price / 100);
    } catch {
      return `${(k.price / 100).toFixed(2)} ${k.currency}`;
    }
  });
  /** a press leads somewhere (a package has no page yet) */
  protected readonly pressable = computed(() => {
    const type = this.action().type;
    return type === 'route' || type === 'link' || type === 'package';
  });

  protected press(event?: Event): void {
    if ((event?.target as Element | null)?.closest('a, app-share-button')) return; // a link in the words, or Share, does what it says, the tile does not
    const action = this.action();
    if (action.type === 'route') void this.router.navigateByUrl(action.to);
    else if (action.type === 'link') window.open(action.url, '_blank', 'noopener');
    else if (action.type === 'package') void this.router.navigate(['/play/package', action.packageId]); // the page of a package
  }
}
