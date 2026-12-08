import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { DEFAULT_LANGUAGE, JIGSAW_LANGUAGES, JigsawLanguages } from '../models/shared/language';
import { Countries, CountryOffer, LocaleAnswer } from '../models/shared/locale';
import { registerTranslator } from './i18n';

const STORAGE_KEY = 'jigsaw.language';

const isLanguage = (code: string) => JigsawLanguages.is(code);

/**
 * The language of the browser, when the app has it: the first of its languages (`navigator.languages`) that the app is written in (Norwegian is written `nb`, `nn` or `no`), else nothing. Used only
 * when nobody has chosen a language, and never kept: it is a guess, and the browser may change.
 */
export function browserLanguage(): string | null {
  try {
    return JigsawLanguages.fromBrowser(navigator.languages?.length ? navigator.languages : [navigator.language]);
  } catch {
    return null; // no language to read: English
  }
}

/** The language an account is made with: the browser's, else English (kept on the account from then on, and changed in its edit form). */
export function newAccountLanguage(): string {
  return browserLanguage() ?? DEFAULT_LANGUAGE;
}

/** The language to start in: the one chosen on this device (kept in this browser's `localStorage`, like which user plays), else the language of the browser if the app has it, else English. */
export function startLanguage(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && isLanguage(saved)) return saved;
  } catch {
    /* storage not available: the browser's language, else English */
  }
  return browserLanguage() ?? 'en';
}

/**
 * **Everything about languages, in one place:** the language the app is shown in now, the languages to choose from (the model's) and the countries (what a country gives: its language and its currency).
 * The language of the texts is, in this order: the language of the user who plays (set when the user is chosen, kept with the user), else what a country gives it when it has chosen none, else the choice made on this device
 * (the menu), else the language of the browser if the app has it, else English. The page's `lang` follows it, so a screen reader and the browser's own parts (the colour picker, the file chooser) use it too.
 * **The languages are the model's** (`JIGSAW_LANGUAGES`: the list the choices show, Transloco's `availableLangs` and the folders of texts all follow it, and `languages-align.test.ts` keeps them the same), and **the countries are the service's** (`GET /jigsaw/api/jigsaw-locale`): the app keeps
 * no list of countries. They are asked for in the background a moment after the app has started (never while it is being built, so no request waits for the services that are still being made); until they have come, or when
 * the service cannot be reached, there are no countries, so nothing waits for them.
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly transloco = inject(TranslocoService);
  private readonly http = inject(HttpClient);

  /** the language shown now (for `Intl` and date formats) */
  readonly lang = signal(startLanguage());
  /** the languages of the app, in the order they are shown, each with its name as it is written in that language: **the one list `JIGSAW_LANGUAGES` of the model, which the choices, Transloco and the texts all go by** (English is the source of every text) */
  readonly languages: readonly { code: string; name: string }[] = JIGSAW_LANGUAGES;
  /** the countries, with what each gives (none until the service has answered) */
  readonly countries = signal<readonly CountryOffer[]>([]);
  private readonly arrived: Promise<void> = Promise.resolve().then(() => this.ask());

  constructor() {
    registerTranslator(this.transloco);
    this.apply(this.lang());
  }

  /** Shows the app in this language and remembers it on this device. (Saving it with the account is `JigsawUserService.changeLanguage`.) */
  use(code: string): void {
    if (!isLanguage(code)) return;
    this.apply(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      /* not remembered: it is English again next time */
    }
  }

  /** Resolves when the service has answered or could not be reached: what waits for the countries waits for this. */
  ready(): Promise<void> {
    return this.arrived;
  }

  /** The language a country gives (null: none is asked for, or the country is not known). */
  languageOf(country: string | undefined | null): string | null {
    return Countries.languageOf(this.countries(), country);
  }

  /** The currency the packages of an account in this country are priced in (the euro when it has no country). */
  currencyOf(country: string | undefined | null): string {
    return Countries.currencyOf(this.countries(), country);
  }

  /** The countries by name, in the language the app is shown in (the names come from the browser: the service keeps none). */
  namedCountries(): { code: string; name: string }[] {
    const language = this.lang();
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames([language], { type: 'region' });
    } catch {
      /* an old browser: the code is shown instead of the name */
    }
    return this.countries()
      .map((c) => ({ code: c.code, name: names?.of(c.code) ?? c.code }))
      .sort((a, b) => a.name.localeCompare(b.name, language));
  }

  private apply(chosen: string): void {
    this.lang.set(chosen);
    this.transloco.setActiveLang(chosen);
    document.documentElement.lang = chosen;
    // why something was refused may be said on any page, at any moment (`reasonText`), so those texts are there for every language that is shown (not at once: the loader may not be asked while this service is made)
    void Promise.resolve().then(() => this.transloco.load(`reasons/${chosen}`).subscribe());
  }

  private async ask(): Promise<void> {
    try {
      const answer = await firstValueFrom(this.http.get<LocaleAnswer>(`${environment.jigsawApi}/jigsaw-locale`));
      this.countries.set(answer.countries);
    } catch {
      /* not reached: no countries, so a country gives nothing */
    }
  }
}
