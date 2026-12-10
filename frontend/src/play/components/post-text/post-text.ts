import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, model, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService, provideTranslocoScope } from '@jsverse/transloco';
import { refusalText } from '../../../app/core/reason';
import { renderMarkdown } from '../../../app/core/markdown';
import { FeedAdminService, PostImage } from '../../../app/jigsaw/feed-admin.service';
import { FeedService } from '../../../app/jigsaw/feed.service';
import { JigsawImageService } from '../../../app/jigsaw/jigsaw-image.service';
import { PackageCovers, postContext } from '../../../app/jigsaw/post-markdown';
import { JIGSAW_LANGUAGES } from '../../../app/models/shared/language';
import { POST_BODY_MAX, POST_IMAGES_MAX, PostBodies, PostBody } from '../../../app/models/shared/post-body';
import { shrinkImage } from '../../../app/jigsaw/shrink-image';
import { preferenceSignal } from '../../../app/core/preferences';
import { takenByAnother } from '../../../app/core/one-pointer';
import { LinkChoice, PlayLinkChooser } from '../link-chooser/link-chooser';

/**
 * **The text of a post, in the form of an information** (`play-feed-form`): Markdown in the language the author writes in, with a Preview that draws it as the page of the post does (`postContext`), the images that belong to
 * the post (added here once it is saved, each inserted into the text with a press; **one the text does not use is removed when the post is saved, a day after it was added**), and links to a picture, a package or
 * another post (chosen from the account's own pictures, packages and posts, `play-link-chooser`, in the popup of the link button; a picture or a package can also be shown as a card). The text goes in and out as `markdown`; the form saves it with the tile.
 * **It is a Markdown editor**: a bar of marks (`PostBodies.wrapped`, `prefixed`, `linked`) works on what is chosen in the text, and **an image is sent and put into the text at once**: from the bar (a file; a phone offers its camera for it), or pasted or dropped into the text. A photo is made smaller before it is sent (`shrinkImage`). **The Preview can be shown in any language of the post** once it is
 * saved: the text that is kept for that language (`bodies`).
 */
@Component({
  selector: 'play-post-text',
  imports: [TranslocoDirective, PlayLinkChooser],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './post-text.html',
})
export class PlayPostText {
  /** the text, in the master language of the post */
  readonly markdown = model('');
  /** the id of the image that is the icon of the post's tile ('' for none): chosen on an image card, saved with the form */
  readonly icon = model('');
  /** the post, once it is saved (the images belong to it); none before */
  readonly postId = input<string | null>(null);
  /** saves a post that is new and gives its id (null when it could not be saved): the first image of a new post makes it, so no one has to save first */
  readonly keepPost = input<(() => Promise<string | null>) | null>(null);
  /** the language the text is written in (the Preview shows it as it is typed; another language shows what is kept for it) */
  readonly masterLanguage = input('en');

  private readonly transloco = inject(TranslocoService);
  private readonly admin = inject(FeedAdminService);
  private readonly feed = inject(FeedService);
  private readonly pictures = inject(JigsawImageService);
  private readonly covers = new PackageCovers(this.feed);
  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');
  protected readonly languages = JIGSAW_LANGUAGES;
  /** the language the Preview shows: nothing is the language the text is written in */
  protected readonly previewLanguage = signal('');
  protected readonly previewCode = computed(() => this.previewLanguage() || this.masterLanguage());
  /** the texts that are kept for the languages (read when the Preview is shown in another language) */
  protected readonly kept = signal<PostBody[]>([]);
  protected readonly keptLoading = signal(false);
  /** the bar of marks: what each one does is in `format` */
  protected readonly bar: { id: string; icon: string; text?: string; english: string }[][] = [
    [
      { id: 'bold', icon: 'bi-type-bold', english: 'Bold' },
      { id: 'italic', icon: 'bi-type-italic', english: 'Italic' },
      { id: 'strike', icon: 'bi-type-strikethrough', english: 'Strikethrough' },
      { id: 'code', icon: 'bi-code', english: 'Code' },
    ],
    [
      { id: 'h1', icon: '', text: 'H1', english: 'Heading 1' },
      { id: 'h2', icon: '', text: 'H2', english: 'Heading 2' },
      { id: 'h3', icon: '', text: 'H3', english: 'Heading 3' },
      { id: 'h4', icon: '', text: 'H4', english: 'Heading 4' },
      { id: 'bullets', icon: 'bi-list-ul', english: 'List' },
      { id: 'numbers', icon: 'bi-list-ol', english: 'Numbered list' },
      { id: 'quote', icon: 'bi-quote', english: 'Quote' },
      { id: 'table', icon: 'bi-table', english: 'Table' },
      { id: 'rule', icon: 'bi-hr', english: 'Horizontal line' },
    ],
  ];
  protected readonly textMax = POST_BODY_MAX;
  protected readonly imagesMax = POST_IMAGES_MAX;
  protected readonly tab = signal<'write' | 'preview'>('write');
  protected readonly images = signal<PostImage[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  /** what was chosen from the account's own pictures and packages (shown before it is put into the text); none when nothing is chosen */
  /** how an image is put into the text: its size and its place (`![words](image:ID){small left}`; none is the full width, in the text), kept on the device */
  /** what the image that is inserted says for those who cannot see it */
  protected readonly imageWords = signal('');
  /** the images the text uses */
  protected readonly used = computed(() => new Set(PostBodies.references(this.markdown()).images));

  /** the last preview drawn, so a page that is checked again does not draw a long text again */
  private drawn?: { id: string | null; markdown: string; label: string; html: string };

  constructor() {
    effect(() => {
      const id = this.postId();
      if (id) untracked(() => void this.read(id));
    });
  }

  private async read(id: string): Promise<void> {
    try {
      this.images.set(await this.admin.images(id));
    } catch {
      this.images.set([]);
    }
  }

  /** the pictures that could not be read (the card says so, in place of an empty box) */
  protected readonly broken = signal<ReadonlySet<string>>(new Set());

  protected failed(image: PostImage): void {
    this.broken.update((set) => new Set(set).add(image.id));
  }

  /** the picture at its full size, read through the API */
  protected full(image: PostImage): string {
    return this.feed.postImageUrl(this.postId() ?? '', image.id);
  }

  protected thumb(image: PostImage): string {
    return `${this.feed.postImageUrl(this.postId() ?? '', image.id)}/thumb`;
  }

  /** The text the Preview shows: what is typed in the language it is written in, else what is kept for the language (nothing when it is not made yet). */
  protected shown(): string {
    return this.previewCode() === this.masterLanguage() ? this.markdown() : (PostBodies.entryOf(this.kept(), this.previewCode())?.markdown ?? '');
  }

  protected async showPreview(): Promise<void> {
    this.tab.set('preview');
    await this.readKept();
  }

  protected async chooseLanguage(code: string): Promise<void> {
    this.previewLanguage.set(code === this.masterLanguage() ? '' : code);
    await this.readKept();
  }

  /** What is kept for the languages, read when the Preview is in another language than the one the text is written in. */
  private async readKept(): Promise<void> {
    const id = this.postId();
    if (!id || this.previewCode() === this.masterLanguage()) return;
    this.keptLoading.set(true);
    try {
      this.kept.set(await this.admin.bodies(id));
    } catch {
      this.kept.set([]);
    } finally {
      this.keptLoading.set(false);
    }
  }

  /** The text as the page of the post draws it. */
  protected preview(label: string, packageLabel: string): string {
    const id = this.postId();
    const markdown = this.shown();
    if (this.drawn && this.drawn.id === id && this.drawn.markdown === markdown && this.drawn.label === label + packageLabel + this.covers.size()) return this.drawn.html;
    this.covers.want(markdown);
    const html = renderMarkdown(markdown, postContext(this.feed, this.pictures, id ?? '', label, packageLabel, this.covers));
    this.drawn = { id, markdown, label: label + packageLabel + this.covers.size(), html };
    return html;
  }

  protected write(event: Event): void {
    this.markdown.set((event.target as HTMLTextAreaElement).value);
    this.track();
  }

  /** where the cursor (or what is chosen) is in the text: the bar offers to change an image when it is on one */
  protected readonly selection = signal({ start: 0, end: 0 });
  protected readonly markAtCursor = computed(() => PostBodies.markAt(this.markdown(), this.selection().start, this.selection().end));
  protected readonly sizes = [{ value: '', key: 'sizeFull', english: 'Full width' }, { value: 'large', key: 'sizeLarge', english: 'Large' }, { value: 'medium', key: 'sizeMedium', english: 'Medium' }, { value: 'small', key: 'sizeSmall', english: 'Small' }];
  protected readonly places = [{ value: '', key: 'placeNone', english: 'In the text' }, { value: 'left', key: 'placeLeft', english: 'Left, text beside it' }, { value: 'center', key: 'placeCenter', english: 'Centre' }, { value: 'right', key: 'placeRight', english: 'Right, text beside it' }];
  /** the width and the place of a card that is put into the text ('' the full width, in the text; kept on the device) */
  protected readonly cardSize = preferenceSignal<string>('play.postCardSize', '', (v): v is string => this.sizes.some((o) => o.value === v));
  protected readonly cardPlace = preferenceSignal<string>('play.postCardPlace', '', (v): v is string => this.places.some((o) => o.value === v));
  /**
   * Which dialog of the bar is open ('' none), one at a time: the popup for a link to another site (`link`), the popup for the size and place of the image or card under the cursor (`look`), the panel for one's own
   * pictures, packages and posts (`add`) or the panel for the images of the post (`images`). A panel stays open until it is closed.
   */
  protected readonly dialog = signal<'' | 'link' | 'look' | 'add' | 'images'>('');
  /** what a press on one's own picture or package puts into the text: a card or a link (kept on the device; a post is always a link) */
  protected readonly addAs = preferenceSignal<'card' | 'link'>('play.postAddAs', 'card', (v): v is 'card' | 'link' => v === 'card' || v === 'link');
  /** the address of another site, as it is typed in the popup, and whether it was refused */
  protected readonly webAddress = signal('');
  protected readonly webBad = signal(false);

  /** where the popup was dragged to, from where it opens (kept on the device) */
  protected readonly popupAt = preferenceSignal<{ x: number; y: number }>('play.postPopup', { x: 0, y: 0 }, (v): v is { x: number; y: number } => typeof v === 'object' && v !== null && Number.isFinite((v as { x: unknown }).x) && Number.isFinite((v as { y: unknown }).y));
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly injector = inject(Injector);
  private grab: { type: string; id: number; sx: number; sy: number; ox: number; oy: number; box: DOMRect } | null = null;

  /** The button of a dialog: it is opened (the one that was open is put away) or put away when it is the one that is open. A popup is brought back into the window if the window is smaller than when it was put. */
  protected toggle(which: 'link' | 'look' | 'add' | 'images'): void {
    this.dialog.set(this.dialog() === which ? '' : which);
    if (which === 'link') this.webBad.set(false);
    if (this.dialog() === 'link' || this.dialog() === 'look') afterNextRender(() => this.keepInWindow(), { injector: this.injector });
  }

  /** A link to the address typed is put into the text: the words are what is chosen in the text, else the address. */
  protected insertWeb(): void {
    const link = PostBodies.webLink(this.webAddress(), this.chosen());
    this.webBad.set(!link);
    if (!link) return;
    this.put(link, false);
    this.webAddress.set('');
    this.dialog.set('');
  }

  private popupElement(): HTMLElement | null {
    return (this.host.nativeElement as HTMLElement).querySelector('.post-popup');
  }

  /** The room the popup may be in: the box the page scrolls in, inside the window (a part outside it is cut off and cannot be seen). */
  private room(): { left: number; top: number; right: number; bottom: number } {
    const box = (this.host.nativeElement as HTMLElement).closest('.play-scroll')?.getBoundingClientRect();
    return { left: Math.max(0, box?.left ?? 0), top: Math.max(0, box?.top ?? 0), right: Math.min(window.innerWidth, box?.right ?? window.innerWidth), bottom: Math.min(window.innerHeight, box?.bottom ?? window.innerHeight) };
  }

  /** Moves the popup by as little as it takes for its left, right and top edges to be in the room (it may be taller than the room: the page scrolls). */
  private keepInWindow(): void {
    const box = this.popupElement()?.getBoundingClientRect();
    if (!box) return;
    const room = this.room();
    const dx = box.width > room.right - room.left ? room.left - box.left : Math.max(room.left - box.left, Math.min(0, room.right - box.right));
    const dy = Math.max(room.top - box.top, Math.min(0, room.bottom - 48 - box.top));
    if (dx || dy) this.popupAt.update((at) => ({ x: at.x + dx, y: at.y + dy }));
  }

  /** The popup is taken by its top line (not by the close button): it follows one finger, and stays inside the window. */
  protected dragStart(event: PointerEvent): void {
    const popup = (event.currentTarget as HTMLElement).closest<HTMLElement>('.post-popup');
    if (!popup || event.button !== 0 || (event.target as HTMLElement).closest('button') || takenByAnother(this.grab, event)) return;
    this.grab = { type: event.pointerType, id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: this.popupAt().x, oy: this.popupAt().y, box: popup.getBoundingClientRect() };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  protected dragMove(event: PointerEvent): void {
    const grab = this.grab;
    if (!grab || event.pointerId !== grab.id) return;
    const room = this.room();
    const dx = Math.max(room.left - grab.box.left, Math.min(room.right - grab.box.right, event.clientX - grab.sx));
    const dy = Math.max(room.top - grab.box.top, Math.min(room.bottom - 48 - grab.box.top, event.clientY - grab.sy));
    this.popupAt.set({ x: grab.ox + dx, y: grab.oy + dy });
  }

  protected dragEnd(event: PointerEvent): void {
    if (this.grab?.id === event.pointerId) this.grab = null;
  }

  protected track(): void {
    const element = this.area()?.nativeElement;
    if (element) this.selection.set({ start: element.selectionStart, end: element.selectionEnd });
  }

  /** The size or place of the image or the card under the cursor is changed: the mark in the text is written again, and stays chosen. */
  protected look(size: string, place: string): void {
    const at = this.markAtCursor();
    if (!at) return;
    const done = PostBodies.markLooked(this.markdown(), at.start, at.end, size, place);
    this.markdown.set(done.text);
    this.selection.set({ start: done.start, end: done.end });
    setTimeout(() => this.area()?.nativeElement.setSelectionRange(done.start, done.end));
  }

  /** Puts the snippet where the cursor is (in place of what is chosen), and the cursor after it. */
  private put(snippet: string, block: boolean): void {
    const element = this.area()?.nativeElement;
    const text = this.markdown();
    const done = PostBodies.inserted(text, element?.selectionStart ?? text.length, element?.selectionEnd ?? text.length, snippet, block);
    this.markdown.set(done.text);
    this.tab.set('write');
    setTimeout(() => {
      element?.focus();
      element?.setSelectionRange(done.cursor, done.cursor);
    });
  }

  /** A mark of the bar on what is chosen in the text (or on the line the cursor is on): the text changes and the same words stay chosen. */
  protected format(id: string): void {
    if (id === 'rule') return this.put('---', true); // a line of its own, with a blank line round it
    const element = this.area()?.nativeElement;
    const text = this.markdown();
    const a = element?.selectionStart ?? text.length;
    const b = element?.selectionEnd ?? text.length;
    const done =
      id === 'bold' ? PostBodies.wrapped(text, a, b, '**', 'bold')
      : id === 'italic' ? PostBodies.wrapped(text, a, b, '_', 'italic')
      : id === 'strike' ? PostBodies.wrapped(text, a, b, '~~', 'strikethrough')
      : id === 'code' ? PostBodies.wrapped(text, a, b, '`', 'code')
      : id === 'h1' ? PostBodies.prefixed(text, a, b, '# ')
      : id === 'h2' ? PostBodies.prefixed(text, a, b, '## ')
      : id === 'h3' ? PostBodies.prefixed(text, a, b, '### ')
      : id === 'h4' ? PostBodies.prefixed(text, a, b, '#### ')
      : id === 'bullets' ? PostBodies.prefixed(text, a, b, '- ')
      : id === 'numbers' ? PostBodies.prefixed(text, a, b, '1. ')
      : id === 'quote' ? PostBodies.prefixed(text, a, b, '> ')
      : PostBodies.tabled(text, a, b, this.transloco.translate('play.post.fmt.tableHead') || 'Heading', this.transloco.translate('play.post.fmt.tableCell') || 'Text');
    this.markdown.set(done.text);
    this.tab.set('write');
    setTimeout(() => {
      element?.focus();
      element?.setSelectionRange(done.start, done.end);
    });
  }

  /** the words that are chosen in the text, to be the words of a link */
  private chosen(): string {
    const element = this.area()?.nativeElement;
    return element ? this.markdown().slice(element.selectionStart, element.selectionEnd) : '';
  }

  /** Sends the images that were chosen to the post and puts each into the text. */
  protected async add(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])];
    input.value = '';
    await this.upload(files);
  }

  /** The images in what was pasted or dropped (a text or a link is left to the text field). */
  private imagesIn(list: FileList | null | undefined): File[] {
    return [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
  }

  protected paste(event: ClipboardEvent): void {
    const files = this.imagesIn(event.clipboardData?.files);
    if (!files.length) return;
    event.preventDefault();
    void this.upload(files);
  }

  protected drop(event: DragEvent): void {
    const files = this.imagesIn(event.dataTransfer?.files);
    if (!files.length) return;
    event.preventDefault();
    void this.upload(files);
  }

  protected dragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); // so a drop is ours and the browser does not open the file
  }

  /** Sends each image (a photo made smaller first) and puts its mark into the text at the cursor, as one block: an image belongs to a post, so a new post is saved first (by itself, `keepPost`). */
  private async upload(files: File[]): Promise<void> {
    if (!files.length || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const id = this.postId() ?? (await this.keepPost()?.()) ?? null;
    if (!id) {
      this.busy.set(false); // the form says why the post could not be saved
      return;
    }
    const snippets: string[] = [];
    try {
      for (const file of files) snippets.push(this.imageSnippet(await this.admin.uploadImage(id, await shrinkImage(file))));
    } catch (err) {
      this.error.set(refusalText(err, ''));
    } finally {
      if (snippets.length) this.put(snippets.join('\n\n'), true); // the ones that were sent, in order, as one block (also when a later one was refused)
      await this.read(id);
      this.busy.set(false);
    }
  }

  private imageSnippet(id: string): string {
    return `![${this.imageWords().replace(/[\[\]\s]+/g, ' ').trim()}](image:${id})`;
  }

  protected insertImage(image: PostImage): void {
    this.put(this.imageSnippet(image.id), true);
  }

  protected async remove(image: PostImage): Promise<void> {
    const id = this.postId();
    if (!id || this.busy() || this.used().has(image.id)) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.admin.removeImage(id, image.id);
    } catch (err) {
      this.error.set(refusalText(err, ''));
    } finally {
      await this.read(id);
      this.busy.set(false);
    }
  }

  /** Something of one's own was pressed in the panel: it goes into the text where the cursor is, as a card (a picture, or a package with its button, alone on a line, at the width chosen) or as a link of the words chosen in the text, else of its name; a post is always a link. */
  protected addMine(choice: LinkChoice): void {
    const card = this.addAs() === 'card' && choice.kind !== 'post';
    this.put(PostBodies.linkTo(choice.kind, choice.id, this.chosen() || choice.name, card, this.cardSize(), this.cardPlace()), card);
  }
}
