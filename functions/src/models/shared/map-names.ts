// The map of streets and places (OpenStreetMap, through OpenFreeMap): which of a thing's names is shown in a language, which name is kept when it is chosen, and which things on it are places somebody
// can say a picture is from.

import { GeoPoint, Locations } from './location';

/** A town or a city found on the map: its local name and where it is. */
export interface MapCity {
  name: string;
  point: GeoPoint;
}

export class MapNames {
  /** the properties of a thing on the map that can hold its name, the best for a language first */
  static keys(lang: string): string[] {
    const own = lang === 'nb' ? ['name:nb', 'name:no'] : lang === 'en' ? ['name:en', 'name_en'] : [`name:${lang}`];
    return [...own, 'name:latin', 'name'];
  }

  /** The name in that language, or the one the place has for itself; '' when it has none. */
  static of(properties: Record<string, unknown> | null | undefined, lang: string): string {
    return MapNames.first(properties, MapNames.keys(lang));
  }

  /** **The name that is kept** when a place is chosen: the one used there, in Latin letters ("København", "Tokyo"), whatever language the app is in, so one place is one place in the filter. The AI writes places the same way. */
  static local(properties: Record<string, unknown> | null | undefined): string {
    return MapNames.first(properties, ['name:latin', 'name']);
  }

  /** The city or town nearest to a point, among the things of the map's data (their properties and `[longitude, latitude]`), no farther than `withinKm`. Villages and smaller are passed over. */
  static nearestCity(things: readonly { properties: Record<string, unknown> | null | undefined; at: readonly number[] }[], to: GeoPoint, withinKm: number): MapCity | undefined {
    let best: MapCity | undefined;
    let far = withinKm;
    for (const { properties, at } of things) {
      const kind = properties?.['class'];
      const name = kind === 'city' || kind === 'town' ? MapNames.local(properties) : '';
      if (!name) continue;
      const point = { lat: at[1]!, lon: at[0]! };
      const away = Locations.distanceKm(to, point);
      if (away <= far) [best, far] = [{ name, point }, away];
    }
    return best;
  }

  private static first(properties: Record<string, unknown> | null | undefined, keys: readonly string[]): string {
    for (const key of keys) {
      const name = properties?.[key];
      if (typeof name === 'string' && name.trim()) return name.trim();
    }
    return '';
  }

  /** Whether a tapped thing is a place: a town, an island, a lake, a mountain or a park, not a country, a continent, a sea or a road. `layer` is the layer of the map's data, `kind` its class. */
  static isPlace(layer: string | undefined, kind: unknown): boolean {
    if (layer === 'place') return kind !== 'country' && kind !== 'continent';
    if (layer === 'water_name') return kind !== 'ocean' && kind !== 'sea';
    return layer === 'mountain_peak' || layer === 'park';
  }
}
