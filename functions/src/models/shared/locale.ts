import { JigsawLanguages } from './language';

// Where a person is, and what it gives them: the language of the app and the currency of a package, when they have chosen none. The service owns the table of countries (`GET /jigsaw/api/locale`,
// `functions/src/jigsaw/locale-data.ts`) and the app reads it; this file holds what both sides need, the rules that read the table.

/** The currencies a price can be in. */
export const CURRENCIES = ['EUR', 'NOK', 'SEK', 'DKK', 'USD', 'GBP'] as const;

/** The currency of a price when nothing else is said. */
export const DEFAULT_CURRENCY = 'EUR';

/** What a country gives: the languages of the app that it speaks (the first is the one it gets; none: English) and the currency its packages are priced in. */
export interface CountryOffer {
  code: string;
  languages: string[];
  currency: string;
  /** the continent it is in (a code of `CONTINENTS`) */
  continent: string;
}

/** What `GET /jigsaw/api/jigsaw-locale` tells: the countries. (The languages are `JIGSAW_LANGUAGES`, in the model that both sides have: no second list.) */
export interface LocaleAnswer {
  countries: CountryOffer[];
}

/** What is a country of an account, and what it gives. */
export class Countries {
  /** Whether this is the form of a country code (two capital letters, ISO 3166-1); the service also knows which are real (`LocaleData.hasCountry`). */
  static is(code: unknown): code is string {
    return typeof code === 'string' && /^[A-Z]{2}$/.test(code);
  }

  /** The reason this is not allowed as the country of an account (none, `undefined`, is fine, and so is '': it takes the country away), or ''. */
  static error(code: unknown): string {
    return code === undefined || code === '' || Countries.is(code) ? '' : 'The country is a code of two capital letters, for example NO.';
  }

  /** The language a country gives (the first it speaks that the app has; English when it speaks none of them), or null when the country is none or not in the table: then nothing is decided by it. */
  static languageOf(offers: readonly CountryOffer[], country: string | undefined | null): string | null {
    const offer = country ? offers.find((o) => o.code === country) : undefined;
    return offer ? (offer.languages.find((l) => JigsawLanguages.is(l)) ?? 'en') : null;
  }

  /** The currency a country gives its packages: its own among the `CURRENCIES`, else the euro. */
  static currencyOf(offers: readonly CountryOffer[], country: string | undefined | null): string {
    return (country ? offers.find((o) => o.code === country)?.currency : undefined) ?? DEFAULT_CURRENCY;
  }
}
