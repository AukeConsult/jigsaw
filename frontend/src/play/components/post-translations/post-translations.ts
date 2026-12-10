import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { LanguageService } from '../../../app/core/language.service';
import { refusalText } from '../../../app/core/reason';
import { FeedAdminService } from '../../../app/jigsaw/feed-admin.service';
import { PostBodies, PostBody } from '../../../app/models/shared/post-body';

/**
 * **The text of a post in the other languages, in the form of an information** (`play-feed-form`, below the form): for each language the AI's text or the author's own, which can be **corrected by hand** (it is then the
 * author's and the AI never writes over it; the links, images and cards must lead where the main text's do, the service checks) and **given back to the AI** (taken away: it is made again when a reader first needs it,
 * or when the post is saved). `stamp` changes when the post was saved: the texts are read again then, since the AI made them from the main text.
 */
@Component({
  selector: 'play-post-translations',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './post-translations.html',
})
export class PlayPostTranslations {
  readonly postId = input.required<string>();
  readonly masterLanguage = input.required<string>();
  /** changes when the post was saved */
  readonly stamp = input(0);

  private readonly admin = inject(FeedAdminService);
  private readonly languages = inject(LanguageService).languages;
  private readonly bodies = signal<PostBody[]>([]);
  /** what was typed in a language and is not saved yet */
  private readonly drafts = signal<Readonly<Record<string, string>>>({});
  /** the language that is being saved or given back */
  protected readonly busy = signal('');
  protected readonly error = signal('');
  protected readonly failed = signal(false);

  /** the main text, which the others are made from */
  private readonly master = computed(() => PostBodies.entryOf(this.bodies(), this.masterLanguage()));
  protected readonly rows = computed(() =>
    this.languages
      .filter((l) => l.code !== this.masterLanguage())
      .map((l) => {
        const entry = PostBodies.entryOf(this.bodies(), l.code);
        const master = this.master();
        return { code: l.code, name: l.name, entry, stale: !!entry && entry.by === 'ai' && !!master && entry.sourceHash !== PostBodies.hashOf(master.markdown) };
      }),
  );

  constructor() {
    effect(() => {
      this.stamp();
      const id = this.postId();
      untracked(() => void this.read(id));
    });
  }

  private async read(id: string): Promise<void> {
    try {
      this.bodies.set(await this.admin.bodies(id));
      this.drafts.set({});
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }

  /** what the language's text box has: what is typed, else what is kept */
  protected text(code: string, entry: PostBody | undefined): string {
    return this.drafts()[code] ?? entry?.markdown ?? '';
  }

  protected type(code: string, event: Event): void {
    this.drafts.update((now) => ({ ...now, [code]: (event.target as HTMLTextAreaElement).value }));
  }

  /** whether what is typed differs from what is kept */
  protected changed(code: string, entry: PostBody | undefined): boolean {
    const draft = this.drafts()[code];
    return draft !== undefined && draft !== (entry?.markdown ?? '');
  }

  protected async save(code: string, entry: PostBody | undefined): Promise<void> {
    if (this.busy()) return;
    this.busy.set(code);
    this.error.set('');
    try {
      const body = await this.admin.correctBody(this.postId(), code, this.text(code, entry));
      this.bodies.update((now) => [...now.filter((b) => b.language !== code), body]);
      this.drafts.update(({ [code]: _gone, ...rest }) => rest);
    } catch (err) {
      this.error.set(refusalText(err, ''));
    } finally {
      this.busy.set('');
    }
  }

  protected async reset(code: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(code);
    this.error.set('');
    try {
      await this.admin.resetBody(this.postId(), code);
      this.bodies.update((now) => now.filter((b) => b.language !== code));
      this.drafts.update(({ [code]: _gone, ...rest }) => rest);
    } catch (err) {
      this.error.set(refusalText(err, ''));
    } finally {
      this.busy.set('');
    }
  }
}
