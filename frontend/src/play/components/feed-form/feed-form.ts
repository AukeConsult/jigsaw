import { JigsawVisibility } from '../../../app/models/shared/jigsaw-settings';
import { Component, Injector, OnDestroy, OnInit, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { CategoryPicker } from '../../../app/jigsaw/category-picker/category-picker';
import { LocationPicker } from '../../../app/jigsaw/location-picker/location-picker';
import { Located, Locations } from '../../../app/models/shared/location';
import { VisibilityChoice } from '../../../app/jigsaw/visibility-choice/visibility-choice';
import { LanguageField } from '../../../app/jigsaw/language-field/language-field';
import { LanguageService } from '../../../app/core/language.service';
import { AccountAliases } from '../../../app/jigsaw/account-aliases';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawLanguages } from '../../../app/models/shared/language';
import { CURRENCIES, DEFAULT_CURRENCY } from '../../../app/models/shared/locale';
import { BodyTranslation, FeedAdminKind, FeedAdminService, FeedBody, SavedTile, TranslationResult } from '../../../app/jigsaw/feed-admin.service';
import { PostBodies } from '../../../app/models/shared/post-body';
import { GRADES, Grade, Grades } from '../../../app/models/shared/grade';
import { PlayPostText } from '../post-text/post-text';
import { PlayPostTranslations } from '../post-translations/post-translations';
import { FEED_LABEL_MAX, FEED_TEXT_MAX, FEED_TITLE_MAX, FeedItemData, FeedTexts } from '../../../app/models/shared/feed-item';
import { dayToMs, msToDay } from '../../pages/feed/feed-dates';
import { FEED_PATHS } from '../../pages/feed/feed-kind';
import { tr } from '../../../app/core/i18n';
import { readPreference, writePreference } from '../../../app/core/preferences';
import { refusalText } from '../../../app/core/reason';

/** what was chosen for the last new tile (rule 12 of `CLAUDE.md`): the language it is written in and, for a package, free or not and the currency; what is typed belongs to that tile */
interface NewTileDefaults {
  language?: string;
  free?: boolean;
  currency?: string;
}
const NEW_TILE_KEY = 'play.newTile';
/** how long after the last change a blog post that is there saves itself */
const AUTOSAVE_PAUSE_MS = 800;
const isNewTile = (v: unknown): v is NewTileDefaults => {
  const d = v as NewTileDefaults | null;
  return !!d && typeof d === 'object' && (d.language === undefined || JigsawLanguages.is(d.language)) && (d.free === undefined || typeof d.free === 'boolean') && (d.currency === undefined || (CURRENCIES as readonly string[]).includes(d.currency));
};

/**
 * **The form of one tile of the home page, added or changed**: information and an offer by an admin, a package also by a publisher. The words are written in one language, the master language (the one the author chooses),
 * and **the AI makes the other languages when the tile is saved**: A tile is shown from a day until a day (both can be left empty). Only the one who wrote a tile (or an admin) changes it. It is framed by the page of a piece of information or an offer (`PlayFeedEdit`) and
 * by the first tab of the page of a package (`PlayPackageEdit`), which is told what is kept (`kept`).
 * **An information can also be a post** (`play-post-text`: a text of its own, with preview, images and links, kept apart from the tile and translated by the service; `play-post-translations`: the text in the other languages,
 * corrected by hand or given back to the AI). It is one when it has a text; the form sends the text only when there is one (or was one, to take it away), so an information that is none is saved as it always was.
 */
@Component({
  selector: 'play-feed-form',
  imports: [TranslocoDirective, RouterLink, VisibilityChoice, CategoryPicker, LocationPicker, LanguageField, PlayPostText, PlayPostTranslations],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './feed-form.html',
})
export class PlayFeedForm implements OnInit, OnDestroy {
  /** what kind of tile it is */
  readonly of = input.required<FeedAdminKind>();
  /** the tile that is changed (nothing, or `new`: a new one) */
  readonly itemId = input<string | null>(null);
  /** the tile as it is kept, after it is saved */
  readonly kept = output<FeedItemData>();
  protected get kind(): FeedAdminKind {
    return this.of();
  }
  protected get path(): string {
    return FEED_PATHS[this.kind];
  }
  private readonly id = signal<string | null>(null);
  private readonly injector = inject(Injector);
  protected readonly currencies = CURRENCIES;
  private readonly service = inject(FeedAdminService);
  private readonly router = inject(Router);
  private readonly languageService = inject(LanguageService);
  protected readonly language = this.languageService.lang;
  private readonly users = inject(JigsawUserService);
  private readonly aliases = inject(AccountAliases);
  protected readonly titleMax = FEED_TITLE_MAX;
  protected readonly textMax = FEED_TEXT_MAX;
  protected readonly labelMax = FEED_LABEL_MAX;

  protected readonly masterLanguage = signal(this.language());
  /** the title in the master language (a model: the top of the page of a package writes it, and the form keeps it) */
  readonly title = model('');
  protected readonly text = signal('');
  protected readonly label = signal('');
  protected readonly route = signal('');
  protected readonly link = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  /** a package: free, or what it costs (in the units of the currency: 49 or 49,50) and in which currency */
  protected readonly free = signal(true);
  protected readonly price = signal('');
  protected readonly currency = signal<string>(DEFAULT_CURRENCY);
  /** a package: the categories it is in, which the person's search finds it by */
  protected readonly categories = signal<string[]>([]);
  /** a package: where it is from, its own */
  protected readonly located = signal<Located>({});
  /** who sees it on the home page: a new tile is private to begin with, so its owner looks at it (it has a banner that says so) and makes it public when it is good */
  protected readonly visibility = signal<JigsawVisibility>('owner');
  /** a post: its text in Markdown, in the master language (empty: the information is none) */
  protected readonly markdown = signal('');
  /** a blog post: the id of the one of its images that is its icon on the tile ('' for none) */
  protected readonly icon = signal('');
  /** a post: the text could not be read, so nothing is saved: a save would take it away */
  protected readonly bodyFailed = signal(false);
  /** a post: how the last save translated its text, and a number that changes with every save, for the texts in the other languages to be read again */
  protected readonly bodyTranslation = signal<BodyTranslation | null>(null);
  protected readonly stamp = signal(0);
  /** the tile that is changed is a post: it has a text kept (a save that sends none must not take it away) */
  private hadBody = false;
  /** the post the images and the translations belong to: the tile, once it is saved */
  protected readonly postId = computed(() => {
    const id = this.id();
    return id && id !== 'new' ? id : null;
  });
  /** what the text of a new post calls to have the post saved when its first image is added (the images belong to a post that is there) */
  protected readonly keepNew = (): Promise<string | null> => this.keep();
  protected readonly slot = signal('');
  /** the class of information or of an offer: where it comes among the others of its place (A first) */
  protected readonly grade = signal<Grade>('C');
  protected readonly grades = GRADES;
  /** the tile as it is kept (nothing for a new one): the translations are read from it */
  protected readonly item = signal<FeedItemData | null>(null);

  protected readonly loading = signal(false);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  /** the last save did not go through */
  protected readonly failed = signal(false);
  protected readonly error = signal('');
  /** how the last save went: the tile is saved, and what happened to the translation */
  protected readonly saved = signal<TranslationResult | null>(null);

  ngOnInit(): void {
    this.id.set(this.itemId());
    const id = this.id();
    if (id && id !== 'new') void this.load(id);
    else {
      // a new tile starts as the last one was, and what is chosen now is kept for the next
      const last = readPreference<NewTileDefaults>(NEW_TILE_KEY, {}, isNewTile);
      if (last.language) this.masterLanguage.set(last.language);
      if (last.free !== undefined) this.free.set(last.free);
      if (last.currency) this.currency.set(last.currency);
      else this.currencyOfCountry();
      effect(() => writePreference(NEW_TILE_KEY, { language: this.masterLanguage(), free: this.free(), currency: this.currency() } satisfies NewTileDefaults), { injector: this.injector });
    }
    // a new tile that was just saved opens as the one that is changed (another page: the route has the id), and still says how the translation went
    const saved = (history.state as { saved?: unknown } | null)?.saved;
    if (saved === 'none' || saved === 'done' || saved === 'unavailable' || saved === 'failed') this.saved.set(saved);
    if ((history.state as { bodyLater?: unknown } | null)?.bodyLater === true) this.bodyTranslation.set('partial');
  }

  /** A new tile that has no currency of the last one is priced in the currency of the account's country (once the service has told the countries), as long as the person has not chosen one. */
  private currencyOfCountry(): void {
    const country = this.users.user()?.country;
    if (!country) return;
    void this.languageService.ready().then(() => {
      if (this.currency() === DEFAULT_CURRENCY) this.currency.set(this.languageService.currencyOf(country));
    });
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const found = await this.service.get(this.kind, id);
      this.fill(found.item);
      if (this.kind === 'info' && found.item.hasBody) await this.readBody(id, found.item.masterLanguage);
    } catch {
      this.missing.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  /** The text of a post, in its master language. When it cannot be read nothing is saved, so the text is not taken away by a save that does not know it. */
  private async readBody(id: string, language: string): Promise<void> {
    try {
      this.markdown.set(PostBodies.entryOf(await this.service.bodies(id), language)?.markdown ?? '');
      this.asSaved.set(JSON.stringify(this.body()));
    } catch {
      this.bodyFailed.set(true);
    }
  }

  /** The form has what the tile has: its master words, where it leads, its dates. */
  private fill(data: FeedItemData): void {
    const master = FeedTexts.entryOf(data.texts, data.masterLanguage);
    this.item.set(data);
    this.hadBody = !!data.hasBody;
    this.masterLanguage.set(data.masterLanguage);
    this.icon.set(data.icon ?? '');
    this.title.set(master?.title ?? '');
    this.text.set(master?.text ?? '');
    if (this.kind === 'info' && !data.hasBody) this.markdown.set(master?.text ?? ''); // an information from before has only a short text: it is the start of the text of the blog post it becomes when it is saved
    this.label.set(master?.label ?? '');
    this.route.set(data.route ?? '');
    this.link.set(data.link ?? '');
    this.from.set(msToDay(data.from));
    this.to.set(msToDay(data.to));
    this.visibility.set(data.visibility ?? 'everyone');
    this.free.set(!data.price);
    this.price.set(data.price ? String(data.price / 100).replace('.', ',') : '');
    this.currency.set(data.currency ?? 'EUR');
    this.categories.set(data.categories ?? []);
    this.located.set(Locations.kept(data));
    this.slot.set(data.slot === undefined ? '' : String(data.slot));
    this.grade.set(Grades.of({ grade: data.grade }));
    this.asSaved.set(JSON.stringify(this.body()));
  }

  /** what a save would send of the tile as it is kept: the form differs from it when something is changed */
  private readonly asSaved = signal('');
  private readonly current = computed(() => JSON.stringify(this.body()));
  private readonly changed = computed(() => this.current() !== this.asSaved());
  /** what a saving by itself that did not go through was of: it is not tried again until something else changes (the press on Save and translate tries again) */
  private readonly failedKey = signal<string | null>(null);
  /** the save that is going is the form's own, which leaves the languages alone */
  protected readonly quiet = signal(false);
  /** a change was saved by itself and nothing has been saved or has failed since */
  protected readonly autoSaved = signal(false);

  /** the tile is one that saves itself: **a blog post or a package that is there** (a new one is saved on the way, or by Save) */
  protected readonly autosaves = computed(() => (this.kind === 'info' || this.kind === 'package') && !!this.postId());
  /**
   * **A blog post or a package that is there saves itself** a pause after the last change (the text, the title, the price, the categories, the place, the dates, who sees it): the other languages are made only when the author
   * presses Save and translate. A package with "not free" and no price is not saved until the price is there.
   */
  private readonly autosaveDue = computed(
    () =>
      this.autosaves() && !this.loading() && !!this.title().trim() && this.changed() && this.current() !== this.failedKey() &&
      (this.kind === 'info' ? !this.bodyFailed() && !!this.markdown().trim() : !this.priceMissing()),
  );

  constructor() {
    effect((onCleanup) => {
      if (!this.autosaveDue() || this.busy()) return;
      const timer = setTimeout(() => void this.autosave(), AUTOSAVE_PAUSE_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** leaving the page saves what waits */
  ngOnDestroy(): void {
    void this.autosave();
  }

  private async autosave(): Promise<void> {
    if (this.autosaveDue() && !this.busy()) await this.send(false);
  }

  private body(): FeedBody {
    const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Math.trunc(Number(v)));
    return {
      masterLanguage: this.masterLanguage(),
      visibility: this.visibility(),
      title: this.title(),
      ...(this.kind === 'info' ? {} : { text: this.text() }), // the words of a blog post's tile are made from its text by the service
      ...(this.kind === 'offer' ? { label: this.label(), link: this.link() } : {}),
      ...(this.kind === 'package' ? { price: this.cents(), currency: this.currency(), categories: this.categories(), ...Locations.kept(this.located()) } : { ...(this.kind === 'offer' ? { route: this.route() } : {}), slot: num(this.slot()), grade: this.grade() }),
      ...(this.kind === 'info' && (this.markdown().trim() || this.hadBody) ? { markdown: this.markdown(), icon: this.icon() } : {}),
      from: dayToMs(this.from(), false),
      to: dayToMs(this.to(), true),
    };
  }

  /** What a package costs in cents: nothing when it is free (a price that is not a number is nothing too, and the form does not let it be saved). */
  private cents(): number | undefined {
    if (this.free()) return undefined;
    const n = Number(this.price().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : undefined;
  }

  /** The price is wrong: it is not free and there is no price above 0. */
  protected readonly priceMissing = computed(() => this.kind === 'package' && !this.free() && this.cents() === undefined);

  /** Saves the tile (the AI makes the other languages), and shows how it went; a new tile then opens as the one that is changed, and a new package goes on to its pictures. */
  protected async save(): Promise<void> {
    const isNew = !this.id() || this.id() === 'new';
    const answer = await this.send();
    if (!answer || !isNew) return;
    // a new package goes on to its second part, the pictures, unless there is something about the save to read here first
    const onward = this.kind === 'package' && (answer.translation === 'done' || answer.translation === 'none');
    void this.router.navigate(onward ? [this.path, answer.item.id, 'pictures'] : [this.path, answer.item.id], { replaceUrl: true, state: onward ? { newPackage: true } : { saved: answer.translation, bodyLater: this.bodyLater(answer) } });
  }

  /** the text of a post was saved, but not every language of it is made yet */
  private bodyLater(answer: SavedTile): boolean {
    return answer.bodyTranslation === 'partial' || answer.bodyTranslation === 'unavailable' || answer.bodyTranslation === 'failed';
  }

  /**
   * **One goes on to the pictures of a package without pressing Save**, and **the first image of a new blog post is added without saving it first**: what is typed is saved on the way. A new package or post with no
   * title yet gets a stand-in, which the person changes when they like. Gives the id of the tile, or null when it could not be saved (the form says why, and one stays here).
   */
  async keep(): Promise<string | null> {
    while (this.busy()) await new Promise((resolve) => setTimeout(resolve, 50)); // a saving by itself that is going on is let finish: going on to the pictures does not wait for a second press
    const id = this.id();
    const isNew = !id || id === 'new';
    // ("not free" with no price is not seen in what would be sent, but it is not done: one stays and gives the price)
    if (!isNew && (this.loading() || (!this.priceMissing() && !this.changed()))) return id;
    if (isNew && !this.title().trim()) this.title.set(this.kind === 'info' ? tr('play.feed.newPost', 'New post') : tr('play.feed.newPackage', 'New package'));
    if (!this.title().trim() || this.priceMissing()) {
      this.failed.set(true);
      return null;
    }
    return (await this.send())?.item.id ?? null;
  }

  /** The tile is made or changed (the AI makes the other languages, unless `translate` is false: the saving by itself); null when that did not go through. */
  private async send(translate = true): Promise<SavedTile | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.quiet.set(!translate);
    this.autoSaved.set(false);
    const sent = this.current();
    this.error.set('');
    this.failed.set(false);
    this.saved.set(null);
    this.bodyTranslation.set(null);
    try {
      const id = this.id();
      const answer = id && id !== 'new' ? await this.service.update(this.kind, id, this.body(), translate) : await this.service.create(this.kind, this.body());
      if (translate) {
        this.fill(answer.item);
        this.saved.set(answer.translation);
        this.bodyTranslation.set(answer.bodyTranslation ?? null);
        this.kept.emit(answer.item);
      } else {
        // what was typed since is not overwritten: only what was sent is now kept
        this.item.set(answer.item);
        this.hadBody = !!answer.item.hasBody;
        this.asSaved.set(sent);
        this.autoSaved.set(true);
        if (this.kind === 'package') this.kept.emit(answer.item); // the top of the page of the package shows its name and price
      }
      this.stamp.update((n) => n + 1);
      this.aliases.again(answer.item.ownerUid); // the name it is shown with is the account's as it is now
      if (!id || id === 'new') this.id.set(answer.item.id);
      return answer;
    } catch (err) {
      this.error.set(refusalText(err, ''));
      this.saved.set(null);
      this.failed.set(true);
      if (!translate) this.failedKey.set(sent);
      return null;
    } finally {
      this.busy.set(false);
    }
  }

}
