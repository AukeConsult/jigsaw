// **Finding a place on OpenStreetMap** (its search, Nominatim, asked by the service only: `geocoder.ts`): what an answer of it means in the three levels of a location (`Locations`), and which of those levels
// somebody who tapped a map can choose between.

import { Located, Locations } from './location';

/** The longest text that is searched for: a street, a town and a country fit in it. */
export const SEARCH_WORDS_MAX = 100;
/** How far from a point that is there already (which can be a rough one) a place of the same name can be and still be it, in kilometres. */
export const SAME_PLACE_KM = 50;
/** The most matches that are listed. */
export const PLACES_FOUND_MAX = 8;

/** One match, in the three levels, with what tells two of the same name apart (the county or the state). */
export interface FoundPlace extends Located {
  detail?: string;
}

/** An entry of Nominatim's answer (`format=jsonv2&addressdetails=1`), of which only this is read. */
export interface NominatimEntry {
  osm_type?: unknown;
  osm_id?: unknown;
  lat?: unknown;
  lon?: unknown;
  name?: unknown;
  addresstype?: unknown;
  type?: unknown;
  address?: Record<string, unknown>;
}

/** What an entry is when it is itself a region or a town: the second level. Anything else that has a name is a spot. */
const AREAS = ['city', 'town', 'village', 'municipality', 'county', 'state', 'province', 'region', 'state_district', 'district', 'archipelago'];
/** These are a region or a town only out of one: an island or a hamlet inside a town is a spot of it. */
const AREAS_ALONE = ['island', 'islet', 'hamlet'];
/** Where the town of a spot is looked for in an address, the nearest first. */
const TOWN_KEYS = ['city', 'town', 'village', 'municipality', 'county'] as const;
/** Where the street or part of town of a tapped spot is looked for, the nearest first. */
const SPOT_KEYS = ['road', 'pedestrian', 'square', 'neighbourhood', 'quarter', 'suburb'] as const;

/** Entries that are no place a picture is from: a search of a street finds them beside it, under its name. */
const STOPS = ['bus_stop', 'platform', 'stop_position'];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
/** The everyday name of a town the map calls something longer ("City of New York", "Greater London"), so it is one place with the town of a street in it. */
const townName = (name: string): string => (name === 'Greater London' ? 'London' : name.replace(/^City of (?=.)/, ''));
const same = (a?: string, b?: string): boolean => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

export class Geocoded {
  /** One entry in the three levels, or null when it says no country (the open sea). */
  static read(entry: NominatimEntry | null | undefined): FoundPlace | null {
    const address = entry?.address ?? {};
    const location = text(address['country_code']).toUpperCase();
    if (!Locations.isCountry(location)) return null;
    const point = { lat: Number(entry!.lat), lon: Number(entry!.lon) };
    const kind = text(entry!.addresstype) || text(entry!.type);
    const name = AREAS.includes(kind) ? townName(text(entry!.name)) : text(entry!.name);
    if (kind === 'country') return Locations.kept({ location });
    const town = townName(TOWN_KEYS.map((key) => text(address[key])).find(Boolean) ?? '');
    const isArea = AREAS.includes(kind) || (AREAS_ALONE.includes(kind) && (!town || same(town, name)));
    const place = isArea ? name || town : town;
    const spot = isArea ? '' : name || SPOT_KEYS.map((key) => text(address[key])).find(Boolean) || '';
    const kept: FoundPlace = Locations.kept({ location, place, spot, point });
    const detail = [address['county'], address['state']].map((value) => Locations.tidyPlace(value)).find((value) => value && !same(value, kept.place) && !same(value, kept.spot));
    return detail ? { ...kept, detail } : kept;
  }

  /**
   * The point of what is written, among what a search of it found: the first in its country, or, when it has a point already (a photo's, or the town's), the nearest to that one and none that is far from it
   * (another place of the same name). Undefined when nothing found says one.
   */
  static pointOf(found: readonly FoundPlace[], written: Located): Located['point'] {
    const there = found.filter((one) => one.location === written.location && one.point).map((one) => one.point!);
    const from = written.point;
    if (!from) return there[0];
    return there.map((point) => ({ point, away: Locations.distanceKm(from, point) })).filter(({ away }) => away <= SAME_PLACE_KM).sort((a, b) => a.away - b.away)[0]?.point;
  }

  /** The matches of a search: each once, the best first as the search gave them, and the detail only where two would look the same without it. Those still in other letters are left out, unless all are, and so are stops and platforms. */
  static list(entries: readonly (NominatimEntry | null)[], most = PLACES_FOUND_MAX): FoundPlace[] {
    const looks = (found: FoundPlace) => [found.location, found.place, found.spot].join('/').toLowerCase();
    const found = new Map<string, FoundPlace>();
    for (const entry of entries) {
      const read = STOPS.includes(text(entry?.type)) ? null : Geocoded.read(entry);
      if (read) found.set(`${looks(read)}/${read.detail?.toLowerCase() ?? ''}`, found.get(`${looks(read)}/${read.detail?.toLowerCase() ?? ''}`) ?? read);
    }
    const latin = [...found.values()].filter((one) => !Geocoded.needsLatin([one]));
    const all = (latin.length ? latin : [...found.values()]).slice(0, most);
    return all.map((one) => (all.filter((other) => looks(other) === looks(one)).length > 1 ? one : (({ detail: _, ...rest }) => rest)(one)));
  }

  /** Whether a name is written in Latin letters (the names that are kept are: `MapNames.local`). */
  static isLatin(name: string | undefined): boolean {
    return !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(name ?? '');
  }

  /** Whether something of what was found is in other letters, so the search is asked for the Latin names too. */
  static needsLatin(found: readonly (FoundPlace | null)[]): boolean {
    return found.some((one) => !!one && ![one.place, one.spot, one.detail].every((name) => Geocoded.isLatin(name)));
  }

  /** The same entry as it is written in Latin letters: its name and its address from the second answer, where the first is in other letters. */
  static inLatin(local: NominatimEntry, latin: NominatimEntry | undefined): NominatimEntry {
    if (!latin) return local;
    const pick = (a: unknown, b: unknown) => (Geocoded.isLatin(text(a)) || !text(b) ? a : b);
    const address = Object.fromEntries(Object.entries(local.address ?? {}).map(([key, value]) => [key, pick(value, latin.address?.[key])]));
    return { ...local, name: pick(local.name, latin.name), address };
  }

  /** What tells an entry apart from the others, to find it again in a second answer. */
  static id(entry: NominatimEntry): string {
    return `${String(entry.osm_type)}/${String(entry.osm_id)}`;
  }

  /**
   * What somebody tapped: `found` is what is at the spot, `name` the town, lake, mountain or park whose name was tapped, when one was. Its town tapped by name is the town alone; another named thing is the spot
   * in that town; with no name it is what is there (the street).
   */
  static tapped(found: FoundPlace, name?: string): Located {
    const called = Locations.tidyPlace(name);
    const { location, place, spot, point } = found;
    if (!called) return Locations.kept({ location, place, spot, point });
    return same(called, place) ? Locations.kept({ location, place, point }) : Locations.kept({ location, place, spot: called, point });
  }

  /** The levels that can be chosen of what was tapped, the most exact first: the spot (with all of it), only the town, only the country. Only the country says no point. */
  static levels(found: Located): Located[] {
    const { location, place, spot, point } = found;
    if (!location) return [];
    return [...(spot ? [Locations.kept({ location, place, spot, point })] : []), ...(place ? [Locations.kept({ location, place, point })] : []), { location }];
  }
}
