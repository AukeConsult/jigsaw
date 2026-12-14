import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { renderMarkdown } from '../../../app/core/markdown';
import { LanguageService } from '../../../app/core/language.service';
import { AccountAliases } from '../../../app/jigsaw/account-aliases';
import { FeedService, PostRead } from '../../../app/jigsaw/feed.service';
import { FeedWords } from '../../../app/jigsaw/feed-words.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { PackageCovers, postContext } from '../../../app/jigsaw/post-markdown';
import { FeedItems, InfoItem } from '../../../app/models/shared/feed-item';
import { FEED_PATHS } from '../feed/feed-kind';
import { AccountLink } from '../../../app/jigsaw/account-link/account-link';

/**
 * The page of the route `/play/post/:id`, where the tile of a post leads: **a post**, its title in the language that is chosen and the whole text below (the tile shows the start of the text, so the page does not repeat it) (Markdown, drawn by `renderMarkdown`, which here may also
 * show the post's own images, link by id to a picture, a package or another post, and show a picture as a card). The text is the language's own when the post has it; when it has not, the master language is shown at once and the
 * service is asked to make it (`POST /jigsaw-feed/:id/body/translate`), and the page changes when it is done (a failure leaves the master language). **Who may open it** is `FeedItems.postAccess` (the service decides: anybody for a
 * public post in its time; its owner and an admin also for a private one, and before or after its days, with a banner and Edit on top; nobody for a hidden one). A link of the text to a page of the app is followed by the app itself.
 */
@Component({
  selector: 'play-post',
  imports: [TranslocoDirective, RouterLink, AccountLink],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './post.html',
})
export class PlayPost {
  private readonly address = inject(ActivatedRoute);
  /** the post of the address (a link in a post may lead to another one: the page is then reused) */
  private readonly id = toSignal(this.address.paramMap.pipe(map((params) => params.get('id') ?? '')), { initialValue: this.address.snapshot.paramMap.get('id') ?? '' });
  private readonly feed = inject(FeedService);
  private readonly pictures = inject(JigsawImageService);
  private readonly covers = new PackageCovers(this.feed);
  private readonly router = inject(Router);
  private readonly accounts = inject(AccountAliases);
  private readonly users = inject(JigsawUserService);
  /** the words of the tile in the language that is chosen, made now when it lacks them */
  protected readonly words = inject(FeedWords);
  protected readonly language = inject(LanguageService).lang;
  protected readonly loading = signal(true);
  protected readonly read = signal<PostRead | null>(null);
  /** the text is being made in the language of the reader: the master language is shown meanwhile */
  protected readonly translating = signal(false);
  protected readonly editPath = FEED_PATHS.info;

  protected readonly item = computed(() => {
    const read = this.read();
    return read ? (FeedItems.of(read.item) as InfoItem) : null;
  });
  /** only an admin changes a post (`FeedItems.mayWrite`), so only an admin has Edit */
  protected readonly mayEdit = computed(() => !!this.read()?.mine && this.users.isAdmin());
  /** the name of the account that published it, or '' */
  protected readonly publisher = computed(() => this.accounts.nameOf(this.item()?.data.ownerUid));

  /** the last text drawn and the words of its button, so a page that is checked again does not draw a long text again */
  private drawn?: { markdown: string; label: string; html: string };
  /** the answer that is waited for; an older one is dropped when the language changed meanwhile */
  private asked = 0;

  constructor() {
    const ready = this.users.load(); // who asks is known before the post is asked for (a private post is read by its owner)
    effect(() => {
      const [id, language] = [this.id(), this.language()];
      untracked(() => void ready.then(() => this.open(id, language)));
    });
  }

  private async open(id: string, language: string): Promise<void> {
    const turn = ++this.asked;
    if (this.read() && this.read()!.item.id !== id) {
      this.read.set(null);
      this.loading.set(true);
      this.translating.set(false);
      this.drawn = undefined;
    }
    const found = await this.feed.post(id, language);
    if (turn !== this.asked) return;
    this.read.set(found);
    this.loading.set(false);
    if (!found || found.body.language === language) return;
    // the language has no text yet (it was added after the post was saved): the master's is shown, and the service makes the one asked
    this.translating.set(true);
    const made = await this.feed.translatePost(id, language);
    if (turn !== this.asked) return;
    this.translating.set(false);
    if (made) this.read.update((now) => (now ? { ...now, body: { language: made.language, markdown: made.markdown, by: made.by } } : now));
  }

  /** The text as HTML, with the post's images and the places a link by id leads to. */
  protected html(markdown: string, label: string, packageLabel: string): string {
    if (this.drawn?.markdown === markdown && this.drawn.label === label + packageLabel + this.covers.size()) return this.drawn.html;
    this.covers.want(markdown);
    const html = renderMarkdown(markdown, postContext(this.feed, this.pictures, this.id(), label, packageLabel, this.covers));
    this.drawn = { markdown, label: label + packageLabel + this.covers.size(), html };
    return html;
  }

  /** A link of the text to a page of the app: the app goes there itself (the browser would load it all anew). */
  protected follow(event: MouseEvent): void {
    const href = (event.target as Element).closest('a')?.getAttribute('href');
    if (!href?.startsWith('/play/') || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    void this.router.navigateByUrl(href);
  }
}
