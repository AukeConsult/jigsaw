import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { LanguageService } from '../../core/language.service';
import { isBoolean, preferenceSignal } from '../../core/preferences';
import { refusalText } from '../../core/reason';
import { AccountAliases } from '../../jigsaw/account-aliases';
import { FeedAdminService } from '../../jigsaw/feed-admin.service';
import { JigsawImageService } from '../../jigsaw/jigsaw-image.service';
import { JigsawService } from '../../jigsaw/jigsaw.service';
import { LoadMore } from '../../load-more/load-more';
import { FeedTexts } from '../../models/shared/feed-item';
import { JigsawVisibilities } from '../../models/shared/jigsaw-settings';
import { ReviewService } from './review.service';
import { AccountLink } from '../../jigsaw/account-link/account-link';

type Kind = 'pictures' | 'packages';
const isKind = (value: unknown): value is Kind => value === 'pictures' || value === 'packages';

/** One picture or package as the page shows it. */
interface Card {
  id: string;
  title: string;
  owner?: string;
  /** the picture shown: its own, or one of the package's */
  image: string | null;
  link: string[];
  /** it is public: on the front page */
  front: boolean;
  /** how many pictures a package holds */
  pictures?: number;
}

/**
 * **The editors' review, `/jigsaw/review`** (an admin's): what others see, pictures (those in no package) or packages, the newest first, each with its picture, its name, who made it and **Front page**: on,
 * it is public; off, owner public, which the same button does. The pictures are read a page at a time.
 */
/** how many pictures the server sends at a time (`jigsaw/review.ts`) */
const REVIEW_PAGE = 48;

@Component({
  selector: 'app-review',
  imports: [TranslocoDirective, RouterLink, LoadMore, AccountLink],
  providers: [provideTranslocoScope('userLevels')],
  templateUrl: './review.html',
})
export class Review {
  private readonly reviews = inject(ReviewService);
  private readonly jigsaws = inject(JigsawService);
  private readonly feed = inject(FeedAdminService);
  private readonly images = inject(JigsawImageService);
  private readonly aliases = inject(AccountAliases);
  private readonly language = inject(LanguageService).lang;

  protected readonly kinds: readonly Kind[] = ['pictures', 'packages'];
  protected readonly kind = preferenceSignal<Kind>('admin.reviewTab', 'pictures', isKind);
  protected readonly waitingOnly = preferenceSignal('admin.reviewWaiting', false, isBoolean);
  /** the account looked at ('': everybody's) */
  protected readonly owner = preferenceSignal('admin.reviewAccount', '', (v): v is string => typeof v === 'string');

  private readonly accounts = signal<readonly { id: string; count: number }[]>([]);
  /** the accounts to choose among, by their names; the chosen one is among them also when it has nothing here */
  protected readonly choices = computed(() => {
    const chosen = this.owner();
    const all = this.accounts();
    const listed = !chosen || all.some((a) => a.id === chosen) ? all : [...all, { id: chosen, count: 0 }];
    return listed.map((a) => ({ ...a, name: this.aliases.of(a.id) || a.id })).sort((a, b) => a.name.localeCompare(b.name, this.language()));
  });

  private readonly items = signal<Omit<Card, 'owner'>[]>([]);
  private readonly owners = signal<ReadonlyMap<string, string | undefined>>(new Map());
  protected readonly cards = computed<Card[]>(() => this.items().map((card) => ({ ...card, owner: this.aliases.of(this.owners().get(card.id)) })));
  protected readonly waiting = signal(0);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private page = 0;
  /** the list that is being read: an answer for one that is left is not shown */
  private asked = 0;

  constructor() {
    void this.restart();
  }

  protected setKind(kind: Kind): void {
    this.kind.set(kind);
    void this.restart();
  }

  protected setWaitingOnly(only: boolean): void {
    this.waitingOnly.set(only);
    void this.restart();
  }

  protected setOwner(owner: string): void {
    this.owner.set(owner);
    void this.restart();
  }

  private restart(): Promise<void> {
    this.asked++;
    this.items.set([]);
    this.owners.set(new Map());
    this.page = 0;
    this.hasMore.set(false);
    this.loading.set(false);
    return this.more();
  }

  protected async more(): Promise<void> {
    if (this.loading()) return;
    const asked = this.asked;
    this.loading.set(true);
    this.error.set('');
    try {
      const cards: Omit<Card, 'owner'>[] = [];
      const owners = new Map<string, string | undefined>();
      let waiting = 0;
      let hasMore = false;
      let accounts: { id: string; count: number }[] = [];
      if (this.kind() === 'pictures') {
        // of those that wait, one that was put on the front page has left the server's list: the page is counted from those that still wait, so none is skipped
        const page = this.waitingOnly() ? Math.floor(this.items().filter((card) => !card.front).length / REVIEW_PAGE) + 1 : this.page + 1;
        const answer = await this.reviews.pictures(page, this.waitingOnly(), this.owner());
        for (const p of answer.items) {
          // the name as it was written: a translation is not asked of the AI for this page
          cards.push({ id: p.id, title: p.name, image: this.images.thumbUrl(p), link: ['/play/picture', p.id], front: JigsawVisibilities.onFrontPage(p.visibility) });
          owners.set(p.id, p.ownerUid);
        }
        ({ waiting, hasMore, owners: accounts } = answer);
      } else {
        const answer = await this.reviews.packages(this.waitingOnly(), this.owner());
        for (const p of answer.items) {
          const cover = p.coverIds?.[0];
          cards.push({
            id: p.id,
            title: FeedTexts.pick(p.texts, this.language(), p.masterLanguage, 'title') ?? '',
            image: cover ? this.images.thumbUrl({ id: cover }) : null,
            link: ['/play/package', p.id],
            front: JigsawVisibilities.onFrontPage(p.visibility),
            pictures: p.pictureCount ?? 0,
          });
          owners.set(p.id, p.ownerUid);
        }
        ({ waiting, owners: accounts } = answer);
      }
      if (asked !== this.asked) return;
      this.page++;
      this.items.update((now) => [...now, ...cards.filter((card) => !now.some((c) => c.id === card.id))]);
      this.owners.update((now) => new Map([...now, ...owners]));
      this.waiting.set(waiting);
      this.accounts.set(accounts);
      this.hasMore.set(hasMore);
    } catch (err) {
      if (asked === this.asked) this.error.set(refusalText(err, tr('userLevels.review.couldNotRead', 'Could not read the list: try again.')));
    }
    if (asked === this.asked) this.loading.set(false);
  }

  protected async toggleFront(card: Card): Promise<void> {
    const front = !card.front;
    this.mark(card.id, front);
    this.error.set('');
    try {
      const change = { visibility: front ? ('everyone' as const) : ('shared' as const) };
      if (this.kind() === 'pictures') await this.jigsaws.patch(card.id, change);
      else await this.feed.patchPackage(card.id, change);
    } catch (err) {
      this.mark(card.id, !front);
      this.error.set(refusalText(err, tr('userLevels.classify.couldNotSave', 'Could not save: try again.')));
    }
  }

  /** the card stays where it is, with its new mark, also in the list of those that wait: the press can be taken back */
  private mark(id: string, front: boolean): void {
    this.items.update((now) => now.map((card) => (card.id === id ? { ...card, front } : card)));
    this.waiting.update((n) => n + (front ? -1 : 1));
  }
}
