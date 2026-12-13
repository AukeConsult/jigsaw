import { Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { ArrivingPicture } from '../../../app/core/arriving-picture';
import { LanguageService } from '../../../app/core/language.service';
import { FeedAdminService } from '../../../app/jigsaw/feed-admin.service';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawWords } from '../../../app/jigsaw/jigsaw-words.service';
import { JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { FeedItem, FeedItemData, FeedItems } from '../../../app/models/shared/feed-item';
import { JigsawSummary } from '../../../app/models/shared/jigsaw-search';

/** what was pressed: a picture, a package or a post, with its words (the name of a link that has no words of its own) */
export interface LinkChoice {
  kind: 'picture' | 'package' | 'post';
  id: string;
  name: string;
}

/** how many pictures are read at a time */
const PAGE = 24;

/**
 * **Choose from one's own lists what goes into a blog post** (framed by `play-post-text`, in its panel under the bar): the account's own pictures (with a search, a page at a time), its packages (the ones it has made
 * and the ones it has added) and its posts. A press gives `picked` at once, and the editor puts the link or the card into the text. Nothing is changed here: it only reads.
 */
@Component({
  selector: 'play-link-chooser',
  imports: [TranslocoDirective, ArrivingPicture],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './link-chooser.html',
})
export class PlayLinkChooser {
  /** the post that is being written: it is not offered to link to */
  readonly exclude = input('');
  readonly picked = output<LinkChoice>();

  private readonly jigsaws = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly images = inject(JigsawImageService);
  private readonly words = inject(JigsawWords);
  private readonly feed = inject(FeedService);
  private readonly admin = inject(FeedAdminService);
  private readonly language = inject(LanguageService).lang;

  /** which list is open ('' none) */
  protected readonly tab = signal<'' | 'pictures' | 'packages' | 'posts'>('pictures');
  /** what has been pressed since the list was opened: it is marked, so it is seen that it went into the text */
  protected readonly added = signal<ReadonlySet<string>>(new Set());
  protected readonly search = signal('');
  private readonly pictures = signal<JigsawSummary[] | null>(null);
  protected readonly packages = signal<{ id: string; name: string }[] | null>(null);
  protected readonly posts = signal<{ id: string; name: string }[] | null>(null);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  private page = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticket = 0;

  protected readonly tiles = computed(() => this.pictures()?.map((p) => ({ id: p.id, url: this.images.thumbUrl(p), name: this.words.of(p).name || p.id })) ?? null);

  constructor() {
    this.start(); // the pictures are the list that is open to begin with
  }

  /** a list is opened (or put away when it is the one that is open) */
  protected show(which: 'pictures' | 'packages' | 'posts'): void {
    if (this.tab() === which) {
      this.tab.set('');
      return;
    }
    this.tab.set(which);
    if (which === 'pictures') this.start();
    else if (which === 'packages') void this.readPackages();
    else void this.readPosts();
  }

  /** words are typed: the pictures are looked for a moment after the last key */
  protected typed(value: string): void {
    this.search.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.start(), 300);
  }

  private start(): void {
    this.page = 0;
    this.ticket++;
    this.loading.set(false); // the answer on its way is dropped
    this.pictures.set(null);
    void this.more();
  }

  protected async more(): Promise<void> {
    const me = this.users.acting();
    if (!me || this.loading()) return;
    const ticket = this.ticket;
    const text = this.search().trim();
    this.loading.set(true);
    this.failed.set(false);
    try {
      const found = await this.jigsaws.mineSearch(me.id, { ...(text ? { text } : {}), sort: 'new', limit: PAGE, page: this.page + 1 });
      if (ticket !== this.ticket) return;
      this.page++;
      this.pictures.update((now) => [...(now ?? []), ...found.items]);
      this.hasMore.set(found.hasMore);
    } catch {
      if (ticket === this.ticket) this.failed.set(true);
    } finally {
      if (ticket === this.ticket) this.loading.set(false);
    }
  }

  /** the packages the account has made (a publisher or an admin) and the ones it has added, once each */
  private async readPackages(): Promise<void> {
    const me = this.users.acting()?.id;
    this.packages.set(null);
    this.failed.set(false);
    if (!me) return void this.packages.set([]);
    try {
      const [got, written] = await Promise.all([
        this.feed.mine(),
        this.users.mayPublish() ? this.admin.list('package', '', '').then((found) => found.items.filter((d: FeedItemData) => d.ownerUid === me)) : Promise.resolve([] as FeedItemData[]),
      ]);
      const language = this.language();
      const all = [...written.map((d): FeedItem => FeedItems.of(d)), ...got];
      const seen = new Set<string>();
      this.packages.set(
        all.flatMap((item) => {
          const id = (item as { data?: FeedItemData }).data?.id ?? item.id;
          if (seen.has(id)) return [];
          seen.add(id);
          return [{ id, name: item.titleFor(language) || id }];
        }),
      );
    } catch {
      this.failed.set(true);
      this.packages.set([]);
    }
  }

  /** the blog posts the account wrote (not the one being written), with a text of their own */
  private async readPosts(): Promise<void> {
    const me = this.users.acting()?.id;
    this.posts.set(null);
    this.failed.set(false);
    if (!me) return void this.posts.set([]);
    try {
      const found = await this.admin.list('info', '', '');
      const language = this.language();
      this.posts.set(found.items.filter((d: FeedItemData) => d.ownerUid === me && d.hasBody && d.id !== this.exclude()).map((d) => ({ id: d.id, name: FeedItems.of(d).titleFor(language) || d.id })));
    } catch {
      this.failed.set(true);
      this.posts.set([]);
    }
  }

  /** A press gives the choice at once (the editor puts it into the text) and marks it. */
  private pick(choice: LinkChoice): void {
    this.added.update((now) => new Set(now).add(choice.id));
    this.picked.emit(choice);
  }

  protected pickPost(post: { id: string; name: string }): void {
    this.pick({ kind: 'post', id: post.id, name: post.name });
  }

  protected pickPicture(tile: { id: string; url: string; name: string }): void {
    this.pick({ kind: 'picture', id: tile.id, name: tile.name });
  }

  protected pickPackage(pack: { id: string; name: string }): void {
    this.pick({ kind: 'package', id: pack.id, name: pack.name });
  }
}
