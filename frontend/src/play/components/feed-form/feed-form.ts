import { Component, Injector, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { CategoryPicker } from '../../../app/jigsaw/category-picker/category-picker';
import { VisibilityChoice } from '../../../app/jigsaw/visibility-choice/visibility-choice';
import { LanguageField } from '../../../app/jigsaw/language-field/language-field';
import { LanguageService } from '../../../app/core/language.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { JigsawLanguages } from '../../../app/models/shared/language';
import { CURRENCIES, DEFAULT_CURRENCY } from '../../../app/models/shared/locale';
import { FeedAdminKind, FeedAdminService, FeedBody, TranslationResult } from '../../../app/jigsaw/feed-admin.service';
import { FEED_LABEL_MAX, FEED_TEXT_MAX, FEED_TITLE_MAX, FeedItemData, FeedItems, FeedTexts } from '../../../app/models/shared/feed-item';
import { dayToMs, msToDay } from '../../pages/feed/feed-dates';
import { FEED_PATHS } from '../../pages/feed/feed-kind';
import { tr } from '../../../app/core/i18n';
import { isBoolean, preferenceSignal, readPreference, writePreference } from '../../../app/core/preferences';
import { refusalText } from '../../../app/core/reason';

/** what was chosen for the last new tile (rule 12 of `CLAUDE.md`): the language it is written in and, for a package, free or not and the currency; what is typed belongs to that tile */
interface NewTileDefaults {
  language?: string;
  free?: boolean;
  currency?: string;
}
const NEW_TILE_KEY = 'play.newTile';
const isNewTile = (v: unknown): v is NewTileDefaults => {
  const d = v as NewTileDefaults | null;
  return !!d && typeof d === 'object' && (d.language === undefined || JigsawLanguages.is(d.language)) && (d.free === undefined || typeof d.free === 'boolean') && (d.currency === undefined || (CURRENCIES as readonly string[]).includes(d.currency));
};

/**
 * **The form of one tile of the home page, added or changed** by a publisher or an admin: information, an offer or a package. The words are written in one language, the master language (the one the author chooses),
 * and **the AI makes the other languages when the tile is saved**: under the form the translations say, for each language, whether they were written by the author or made by the AI, and whether they are out of date or
 * missing. A tile is shown from a day until a day (both can be left empty). Only the one who wrote a tile (or an admin) changes it. It is framed by the page of a piece of information or an offer (`PlayFeedEdit`) and
 * by the first tab of the page of a package (`PlayPackageEdit`), which is told what is kept (`kept`).
 */
@Component({
  selector: 'play-feed-form',
  imports: [TranslocoDirective, RouterLink, VisibilityChoice, CategoryPicker, LanguageField],
  providers: [provideTranslocoScope('play')],
  host: { class: 'd-block' },
  templateUrl: './feed-form.html',
})
export class PlayFeedForm implements OnInit {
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
  protected readonly titleMax = FEED_TITLE_MAX;
  protected readonly textMax = FEED_TEXT_MAX;
  protected readonly labelMax = FEED_LABEL_MAX;

  protected readonly masterLanguage = signal(this.language());
  protected readonly title = signal('');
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
  /** who sees it on the home page: a new tile is private to begin with, so its owner looks at it (it has a banner that says so) and makes it public when it is good */
  protected readonly visibility = signal<'everyone' | 'owner' | 'hidden'>('owner');
  protected readonly slot = signal('');
  protected readonly priority = signal('');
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

  /** the translations: for each language, who made it and whether it is out of date, from what is kept */
  protected readonly translations = computed(() => {
    const data = this.item();
    if (!data) return [];
    const waiting = new Set(FeedItems.toTranslate(data));
    return this.languageService.languages.filter((l) => l.code !== data.masterLanguage).map((l) => {
      const entry = FeedTexts.entryOf(data.texts, l.code);
      return { code: l.code, name: l.name, entry, by: entry?.by, waiting: waiting.has(l.code) };
    });
  });

  /** "Advanced" is open: kept on the device */
  protected readonly advancedOpen = preferenceSignal('play.feedAdvanced', false, isBoolean);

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
    } catch {
      this.missing.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  /** The form has what the tile has: its master words, where it leads, its dates. */
  private fill(data: FeedItemData): void {
    const master = FeedTexts.entryOf(data.texts, data.masterLanguage);
    this.item.set(data);
    this.masterLanguage.set(data.masterLanguage);
    this.title.set(master?.title ?? '');
    this.text.set(master?.text ?? '');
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
    this.slot.set(data.slot === undefined ? '' : String(data.slot));
    this.priority.set(data.priority === undefined ? '' : String(data.priority));
    this.asSaved = JSON.stringify(this.body());
  }

  /** what a save would send of the tile as it is kept: the form differs from it when something is changed */
  private asSaved = '';

  private body(): FeedBody {
    const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Math.trunc(Number(v)));
    return {
      masterLanguage: this.masterLanguage(),
      visibility: this.visibility(),
      title: this.title(),
      text: this.text(),
      ...(this.kind === 'offer' ? { label: this.label(), link: this.link() } : {}),
      ...(this.kind === 'package' ? { price: this.cents(), currency: this.currency(), categories: this.categories() } : { route: this.route(), slot: num(this.slot()), priority: num(this.priority()) }),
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
    void this.router.navigate(onward ? [this.path, answer.item.id, 'pictures'] : [this.path, answer.item.id], { replaceUrl: true, state: onward ? { newPackage: true } : { saved: answer.translation } });
  }

  /**
   * **One goes on to the pictures of a package without pressing Save**: what is typed is saved on the way. A new package with no title yet gets a stand-in, which the person changes when they like. Gives the id of
   * the tile, or null when it could not be saved (the form says why, and one stays here).
   */
  async keep(): Promise<string | null> {
    const id = this.id();
    const isNew = !id || id === 'new';
    // ("not free" with no price is not seen in what would be sent, but it is not done: one stays and gives the price)
    if (!isNew && (this.loading() || (!this.priceMissing() && JSON.stringify(this.body()) === this.asSaved))) return id;
    if (isNew && !this.title().trim()) this.title.set(tr('play.feed.newPackage', 'New package'));
    if (!this.title().trim() || this.priceMissing()) {
      this.failed.set(true);
      return null;
    }
    return (await this.send())?.item.id ?? null;
  }

  /** The tile is made or changed (the AI makes the other languages); null when that did not go through. */
  private async send(): Promise<{ item: FeedItemData; translation: TranslationResult } | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.error.set('');
    this.failed.set(false);
    this.saved.set(null);
    try {
      const id = this.id();
      const answer = id && id !== 'new' ? await this.service.update(this.kind, id, this.body()) : await this.service.create(this.kind, this.body());
      this.fill(answer.item);
      this.saved.set(answer.translation);
      this.kept.emit(answer.item);
      if (!id || id === 'new') this.id.set(answer.item.id);
      return answer;
    } catch (err) {
      this.error.set(refusalText(err, ''));
      this.saved.set(null);
      this.failed.set(true);
      return null;
    } finally {
      this.busy.set(false);
    }
  }

}
