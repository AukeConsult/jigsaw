// **Where a picture (or a package) is from**: a property of its own, not a category. Three things, all optional: the **location** (the code of a country, ISO 3166-1, or of a continent when the country is not
// known), a **place** within a country (a region, a city or a spot, one free field) and a **point** (rounded to about 10 km, which the circle search measures from). The names of countries and
// continents are not kept: the browser gives them in every language (`Intl.DisplayNames`). Which continent a country is in is the service's to say (`locale-data.ts`): nothing here keeps a list of countries.

/** The continents as they are kept: the numbers of UN M49, and Antarctica, which has its two letters. */
export const CONTINENTS = ['150', '142', '002', '003', '005', '009', 'AQ'] as const;

/** The longest place. */
export const PLACE_MAX = 60;
/** The most places (continents, countries and places in a country) one search can ask for. */
export const SEARCH_MAX_LOCATIONS = 10;

/** A point on the earth, in degrees, rounded (`Locations.rounded`): nothing more exact is ever kept. */
export interface GeoPoint {
  lat: number;
  lon: number;
}

/** How many countries a filter lists until more are asked for. */
export const COUNTRIES_LISTED = 5;

/** The distances a circle search offers, in kilometres, and the one it begins with. Nothing nearer is offered: points are kept to about 10 km. */
export const AROUND_KM = [25, 100, 500] as const;
export const AROUND_DEFAULT_KM = 100;

/** **A circle searched in**: everything whose point is within `km` of `point`. `name` is what it is called where it was chosen (a town), only to be shown; the service never gets it. */
export interface Around {
  point: GeoPoint;
  km: number;
  name?: string;
}

/** Where something is from. A place and a point belong to a country. */
export interface Located {
  location?: string;
  place?: string;
  point?: GeoPoint;
}

/** Gives the continent of a country code, or undefined when it is not known. */
export type ContinentOf = (country: string) => string | undefined;

export class Locations {
  static isContinent(code: unknown): boolean {
    return (CONTINENTS as readonly unknown[]).includes(code);
  }

  /** Whether this has the form of a country code (Antarctica counts as a continent); the service knows which are real. */
  static isCountry(code: unknown): code is string {
    return typeof code === 'string' && /^[A-Z]{2}$/.test(code) && !Locations.isContinent(code);
  }

  static isCode(code: unknown): code is string {
    return Locations.isContinent(code) || Locations.isCountry(code);
  }

  /** A place as it is kept: one line, trimmed and cut. It has no comma and no slash: the search writes its choices with commas, and a slash says which country a place is in. */
  static tidyPlace(value: unknown): string {
    return typeof value === 'string' ? value.replace(/[,/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, PLACE_MAX).trim() : '';
  }

  /** The point rounded to one decimal (about 10 km), or undefined when it is no point on the earth. */
  static rounded(point: unknown): GeoPoint | undefined {
    const { lat, lon } = (point ?? {}) as { lat?: unknown; lon?: unknown };
    if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return undefined;
    return { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 };
  }

  /** The reason what was sent is not allowed, or ''. Nothing sent is fine, and so is an empty text or null (it takes the thing away). */
  static error(sent: { location?: unknown; place?: unknown; point?: unknown }): string {
    const { location, place, point } = sent;
    if (location !== undefined && location !== '' && !Locations.isCode(location)) return 'The location is the code of a country or a continent.';
    if (place !== undefined && place !== '') {
      if (typeof place !== 'string' || place.trim().length > PLACE_MAX) return `A place is at most ${PLACE_MAX} characters.`;
      if (/[,/]/.test(place)) return 'A place has no comma and no slash.';
      if (!Locations.isCountry(location)) return 'A place belongs to a country.';
    }
    if (point !== undefined && point !== null) {
      if (!Locations.rounded(point)) return 'A point is a latitude and a longitude.';
      if (!Locations.isCountry(location)) return 'A point belongs to a country.';
    }
    return '';
  }

  /** What is kept of what was sent: only what is allowed, the place tidied and the point rounded. */
  static kept(sent: { location?: unknown; place?: unknown; point?: unknown }): Located {
    if (!Locations.isCode(sent.location)) return {};
    const out: Located = { location: sent.location };
    if (!Locations.isCountry(sent.location)) return out;
    const place = Locations.tidyPlace(sent.place);
    const point = Locations.rounded(sent.point);
    return { ...out, ...(place ? { place } : {}), ...(point ? { point } : {}) };
  }

  /** The countries a filter lists before "more": the first ones (the caller puts those with the most first), and every chosen one, so that it can be taken away. */
  static listed<T extends { code: string }>(countries: readonly T[], chosen: readonly string[], most = COUNTRIES_LISTED): T[] {
    return countries.filter((country, i) => i < most || Locations.isChosen(chosen, country.code));
  }

  // ----- a circle searched in -----

  /** How far it is between two points, in kilometres, along the earth. */
  static distanceKm(a: GeoPoint, b: GeoPoint): number {
    const rad = Math.PI / 180;
    const up = Math.sin(((b.lat - a.lat) * rad) / 2);
    const along = Math.sin(((b.lon - a.lon) * rad) / 2);
    const h = up * up + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * along * along;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /** Whether something is in the circle: only what has a point can be (a country or a place without one says too little). */
  static within(around: Around, item: Located): boolean {
    return !!item.point && Locations.distanceKm(around.point, item.point) <= around.km;
  }

  /** The circle as a ring of [longitude, latitude] to draw, its first point repeated last. Longitudes are not wrapped, so a circle over the date line stays one shape. */
  static ring({ point, km }: Pick<Around, 'point' | 'km'>, steps = 64): [number, number][] {
    const rad = Math.PI / 180;
    const far = km / 6371;
    const lat = point.lat * rad;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const bearing = (i / steps) * 2 * Math.PI;
      const to = Math.asin(Math.sin(lat) * Math.cos(far) + Math.cos(lat) * Math.sin(far) * Math.cos(bearing));
      const turn = Math.atan2(Math.sin(bearing) * Math.sin(far) * Math.cos(lat), Math.cos(far) - Math.sin(lat) * Math.sin(to));
      return [point.lon + turn / rad, to / rad];
    });
  }

  static isAround(value: unknown): value is Around {
    const { point, km, name } = (value ?? {}) as { point?: unknown; km?: unknown; name?: unknown };
    return !!Locations.rounded(point) && (AROUND_KM as readonly unknown[]).includes(km) && (name === undefined || (typeof name === 'string' && name.length <= PLACE_MAX));
  }

  /** A circle as it is kept: the point rounded as every point is, and the name tidied. */
  static keptAround({ point, km, name }: Around): Around {
    const called = Locations.tidyPlace(name);
    return { point: Locations.rounded(point)!, km, ...(called ? { name: called } : {}) };
  }

  /** As the address of a search writes it, "lat,lon,km"; the name is not sent. */
  static aroundText({ point, km }: Around): string {
    const { lat, lon } = Locations.rounded(point)!;
    return `${lat},${lon},${km}`;
  }

  /** The circle an address asks for, or undefined when it is none. */
  static parseAround(text: string): Around | undefined {
    const parts = text.split(',').map((part) => (part.trim() ? Number(part) : NaN));
    const [lat, lon, km] = parts;
    const around = { point: { lat, lon }, km };
    return parts.length === 3 && Locations.isAround(around) ? Locations.keptAround(around) : undefined;
  }

  // ----- the choices of a search: `150` (a continent), `NO` (a country), `NO/Lofoten` (a place in a country) -----

  static key(location: string, place?: string): string {
    return place ? `${location}/${place}` : location;
  }

  static split(key: string): { code: string; place: string } {
    const at = key.indexOf('/');
    return at < 0 ? { code: key, place: '' } : { code: key.slice(0, at), place: key.slice(at + 1) };
  }

  static isKey(key: unknown): boolean {
    if (typeof key !== 'string') return false;
    const { code, place } = Locations.split(key);
    return key.includes('/') ? Locations.isCountry(code) && !!place && place === Locations.tidyPlace(place) : Locations.isCode(code);
  }

  /** A key as it is compared: the case of a place does not matter. */
  private static plain(key: string): string {
    const { code, place } = Locations.split(key);
    return Locations.key(code, place.toLowerCase());
  }

  /** What is chosen of a filter is found in something from here: its own country (or continent), or its place. (A continent finds its countries when the service has added them to the choices.) */
  static matches(keys: readonly string[], item: Located): boolean {
    if (!item.location) return false;
    const own = [item.location, ...(item.place ? [Locations.plain(Locations.key(item.location, item.place))] : [])];
    return keys.some((key) => own.includes(Locations.plain(key)));
  }

  /** Whether this is chosen: a country counts as chosen when a place in it is. */
  static isChosen(keys: readonly string[], key: string): boolean {
    const wanted = Locations.plain(key);
    return keys.some((k) => Locations.plain(k) === wanted || (!key.includes('/') && Locations.split(k).code === key && k.includes('/')));
  }

  /**
   * The choices after this is pressed, or `keys` as they are when there is no room. As with categories the narrower choice takes the place of the wider one (a place that of its country, a country that of its
   * continent, when `continentOf` says which that is), and a continent takes the place of what is chosen in it; taking the last place of a country away leaves the country.
   */
  static toggled(keys: readonly string[], key: string, max = SEARCH_MAX_LOCATIONS, continentOf: ContinentOf = () => undefined): string[] {
    if (!Locations.isKey(key)) return [...keys];
    const { code, place } = Locations.split(key);
    let next: string[];
    if (Locations.isChosen(keys, key)) {
      const gone = Locations.plain(key);
      next = keys.filter((k) => Locations.plain(k) !== gone && (!!place || Locations.split(k).code !== code));
      if (place && !next.some((k) => Locations.split(k).code === code)) next.push(code);
    } else if (place) {
      next = [...keys.filter((k) => k !== code && k !== continentOf(code)), key];
    } else if (Locations.isContinent(code)) {
      next = [...keys.filter((k) => continentOf(Locations.split(k).code) !== code), key];
    } else {
      next = [...keys.filter((k) => k !== continentOf(code)), key];
    }
    return next.length > max ? [...keys] : next;
  }

  /** The choices with this location added, so what was just made is not left out of them. Nothing chosen already shows everything, so it is left as it is. */
  static including(keys: readonly string[], item: Located, continentOf: ContinentOf = () => undefined, max = SEARCH_MAX_LOCATIONS): string[] {
    const code = item.location;
    if (!keys.length || !code || Locations.matches(keys, item) || keys.includes(continentOf(code) ?? '') || keys.length >= max) return [...keys];
    return [...keys, code];
  }
}
