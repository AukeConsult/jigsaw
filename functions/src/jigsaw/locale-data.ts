import { CURRENCIES, DEFAULT_CURRENCY } from "../models";
import type { CountryOffer } from "../models";

/**
 * What the service knows about the countries. It is served to the app (`GET /jigsaw/api/locale`, `locale.ts`), so the app keeps no list of countries: an account can say where it is (`country`, a code of
 * ISO 3166-1), and the country gives the app its language, and the packages their currency, when the account has chosen none. The names of the countries are not kept here: the app asks the browser
 * for them in the language it shows (`Intl.DisplayNames`). The first language of a country is the one it gets; a country that is not in `COUNTRY_LANGUAGES` (and every one that speaks only English)
 * gets English. The languages are taken from the country list of Seven Friends (`docs/country-language-map.csv` there), cut to the languages this app has.
 */
const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO " +
  "FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE " +
  "JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO " +
  "MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW " +
  "PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM " +
  "TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

/** The languages of the app that a country speaks, the one it gets first. */
const COUNTRY_LANGUAGES: Readonly<Record<string, readonly string[]>> = {
  AD: ["es", "fr"],
  AO: ["pt"],
  AR: ["es"],
  AT: ["de"],
  AW: ["nl"],
  AX: ["sv", "fi"],
  BE: ["nl", "fr", "de"],
  BF: ["fr"],
  BI: ["fr"],
  BJ: ["fr"],
  BL: ["fr"],
  BO: ["es"],
  BQ: ["nl"],
  BR: ["pt"],
  BV: ["nb"],
  CA: ["en", "fr"],
  CD: ["fr"],
  CF: ["fr"],
  CG: ["fr"],
  CH: ["de", "fr", "it"],
  CI: ["fr"],
  CL: ["es"],
  CM: ["fr", "en"],
  CO: ["es"],
  CR: ["es"],
  CU: ["es"],
  CV: ["pt"],
  CW: ["nl"],
  DE: ["de"],
  DJ: ["fr"],
  DK: ["da"],
  DO: ["es"],
  DZ: ["fr"],
  EC: ["es"],
  EH: ["es"],
  ES: ["es"],
  FI: ["fi", "sv"],
  FO: ["da"],
  FR: ["fr"],
  GA: ["fr"],
  GF: ["fr"],
  GL: ["da"],
  GN: ["fr"],
  GP: ["fr"],
  GQ: ["es", "fr"],
  GT: ["es"],
  GW: ["pt"],
  HN: ["es"],
  HT: ["fr"],
  IT: ["it"],
  JP: ["ja"],
  KM: ["fr"],
  LB: ["fr", "en"],
  LI: ["de"],
  LU: ["fr", "de"],
  MA: ["fr"],
  MC: ["fr", "it"],
  MF: ["fr"],
  MG: ["fr"],
  ML: ["fr"],
  MO: ["pt"],
  MQ: ["fr"],
  MR: ["fr"],
  MT: ["en", "it"],
  MU: ["en", "fr"],
  MX: ["es"],
  MZ: ["pt"],
  NC: ["fr"],
  NE: ["fr"],
  NI: ["es"],
  NL: ["nl"],
  NO: ["nb"],
  PA: ["es"],
  PE: ["es"],
  PF: ["fr"],
  PL: ["pl"],
  PM: ["fr"],
  PR: ["es", "en"],
  PT: ["pt"],
  PY: ["es"],
  RE: ["fr"],
  RW: ["en", "fr"],
  SC: ["en", "fr"],
  SE: ["sv"],
  SJ: ["nb"],
  SM: ["it"],
  SN: ["fr"],
  SR: ["nl"],
  ST: ["pt"],
  SV: ["es"],
  SX: ["nl"],
  TD: ["fr"],
  TF: ["fr"],
  TG: ["fr"],
  TL: ["pt"],
  TN: ["fr"],
  UY: ["es"],
  VA: ["it"],
  VE: ["es"],
  VU: ["en", "fr"],
  WF: ["fr"],
  YT: ["fr"],
};

/** The countries that use another of the `CURRENCIES` than the euro; every other country is shown the euro, since no other currency is offered yet. */
const COUNTRY_CURRENCY: Readonly<Record<string, string>> = {
  NO: "NOK", SJ: "NOK", BV: "NOK",
  SE: "SEK",
  DK: "DKK", FO: "DKK", GL: "DKK",
  GB: "GBP", GG: "GBP", IM: "GBP", JE: "GBP",
  US: "USD", AS: "USD", GU: "USD", MP: "USD", PR: "USD", VI: "USD", UM: "USD", EC: "USD", SV: "USD", PA: "USD", PW: "USD", FM: "USD", MH: "USD", TL: "USD", VG: "USD", TC: "USD", IO: "USD", BQ: "USD",
};

export class LocaleData {
  /** Whether this is the code of a country the service knows. */
  static hasCountry(code: unknown): code is string {
    return typeof code === "string" && COUNTRY_CODES.includes(code);
  }

  /** The currency a country is shown (one of `CURRENCIES`). */
  static currencyOf(code: string): string {
    const own = COUNTRY_CURRENCY[code];
    return own && (CURRENCIES as readonly string[]).includes(own) ? own : DEFAULT_CURRENCY;
  }

  /** Every country, in the order of its code: the languages it speaks (none: English) and its currency. */
  static countries(): CountryOffer[] {
    return COUNTRY_CODES.map((code) => ({ code, languages: [...(COUNTRY_LANGUAGES[code] ?? [])], currency: LocaleData.currencyOf(code) }));
  }
}
