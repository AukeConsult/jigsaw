// **Where there are pictures and packages**, as the circles of the map show it. Two kinds of circle: **one for each country** (everything in it, also what says no more than the country) while the whole country
// is seen, and **one for each town** (or spot with no town) when one comes nearer. The service counts them (`MapPins.of`, in the counts of the filter); the app only says what is seen (`MapPins.dots`).

import { GeoPoint, Located, Locations } from './location';

/** One thing the map counts: a country, or a town or spot in one. */
export interface MapPin {
  /** as a filter writes it: `NO`, `NO/Oslo`, `NO//Preikestolen`; for `near`, the country alone */
  key: string;
  /** where the pictures and packages of it are, on average; a country none of which has a point has none (it is drawn in its middle) */
  point?: GeoPoint;
  pictures: number;
  packages: number;
  /** a point with no town or spot named: it is found by a circle round the point, not by a name */
  near?: true;
}

export interface MapCounts {
  countries: MapPin[];
  places: MapPin[];
}

/** The box round a country, in degrees. */
export interface MapBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A circle as it is drawn: where, how many, and what it stands for (more than one when they are too close to be drawn apart). */
export interface MapDot {
  point: GeoPoint;
  pictures: number;
  packages: number;
  pins: MapPin[];
  /** it is a country's (`pins` are countries), not a town's */
  country: boolean;
  /** what it stands for is ticked in the filter */
  chosen: boolean;
}

/** What the map tells about the view: where a point is on the screen (pixels), and how big the screen of the map is. */
export interface MapSight {
  project(point: GeoPoint): { x: number; y: number };
  width: number;
  height: number;
  box(country: string): MapBox | undefined;
}

/** a country that is at most this much bigger than the view still counts as seen whole */
const WHOLE = 1.15;
/** circles nearer than this (in pixels) are one */
const REACH = 36;
/** the room round a town that is looked at, in degrees, and the narrowest view of what is ticked */
const TOWN_ROOM = 0.2;
const NARROWEST = 3;

interface Group {
  pin: MapPin;
  lat: number;
  lon: number;
  points: number;
}

export class MapPins {
  /**
   * The counts of the circles: each picture, and each package (with its own place and those of its pictures), counted **once in each country and once in each town it says**. A country counts all of it; a town also
   * what has no point, as the filter of the town finds that too, but a town nothing of which has a point is not on the map.
   */
  static of(pictures: readonly Located[], packages: readonly (readonly Located[])[]): MapCounts {
    const countries = new Map<string, Group>();
    const places = new Map<string, Group>();
    const count = (items: readonly Located[], kind: 'pictures' | 'packages') => {
      const found = new Set<Group>();
      const add = (groups: Map<string, Group>, id: string, key: string, point: GeoPoint | undefined, near?: true) => {
        let group = groups.get(id);
        if (!group) groups.set(id, (group = { pin: { key, pictures: 0, packages: 0, ...(near ? { near } : {}) }, lat: 0, lon: 0, points: 0 }));
        if (point) {
          group.lat += point.lat;
          group.lon += point.lon;
          group.points++;
        }
        found.add(group);
      };
      for (const { location, place, spot, point } of items) {
        if (!Locations.isCountry(location)) continue;
        add(countries, location, location, point);
        const key = place ? Locations.key(location, place) : spot ? Locations.key(location, '', spot) : '';
        if (key) add(places, key.toLowerCase(), key, point); // (names that differ only in capital letters are one)
        else if (point) add(places, `${location}@${point.lat},${point.lon}`, location, point, true);
      }
      for (const group of found) group.pin[kind]++;
    };
    for (const picture of pictures) count([picture], 'pictures');
    for (const one of packages) count(one, 'packages');
    const told = ({ pin, lat, lon, points }: Group): MapPin => (points ? { ...pin, point: { lat: lat / points, lon: lon / points } } : pin);
    return { countries: [...countries.values()].map(told), places: [...places.values()].map(told).filter((pin) => pin.point) };
  }

  /**
   * Where the map is looked at from so that what is ticked is in view (its middle and how many degrees wide): a ticked country whole, a ticked town or spot with some room round it. Undefined when nothing ticked
   * is on the map.
   */
  static frame(counts: MapCounts, keys: readonly string[], box: MapSight['box']): { lon: number; lat: number; width: number } | undefined {
    const boxes = keys.flatMap((key): MapBox[] => {
      const { code, place, spot } = Locations.split(key);
      if (!place && !spot) return [box(code)].filter((found): found is MapBox => !!found);
      return counts.places
        .filter((pin) => pin.point && !pin.near && Locations.isChosen([key], pin.key))
        .map(({ point }) => ({ west: point!.lon - TOWN_ROOM, south: point!.lat - TOWN_ROOM, east: point!.lon + TOWN_ROOM, north: point!.lat + TOWN_ROOM }));
    });
    if (!boxes.length) return undefined;
    const west = Math.min(...boxes.map((b) => b.west));
    const east = Math.max(...boxes.map((b) => b.east));
    const south = Math.min(...boxes.map((b) => b.south));
    const north = Math.max(...boxes.map((b) => b.north));
    // (a view is twice as wide as it is high, and there is some room left round what is looked at)
    return { lon: (west + east) / 2, lat: (south + north) / 2, width: Math.min(360, Math.max(NARROWEST, (east - west) * 1.3, (north - south) * 2.6)) };
  }

  /**
   * The circles to draw for what is seen: **a country that fits in the view is one circle, with all of it**; of a country that is bigger than the view, its towns, and so of one with a town or spot ticked (`keys`,
   * the places of the filter), so that the ticked one is seen. Circles too close to be drawn apart become one (where the biggest of them is); a ticked one only with a ticked one.
   */
  static dots(counts: MapCounts, sight: MapSight, keys: readonly string[] = []): MapDot[] {
    // a country with something ticked in it is shown by its towns
    const within = new Set(keys.map((key) => Locations.split(key)).filter((key) => key.place || key.spot).map((key) => key.code));
    const ticked = (pin: MapPin, country: boolean) => {
      const { code, place, spot } = Locations.split(pin.key);
      // (a town is ticked too when a spot in it is)
      return Locations.matches(keys, { location: code, place, spot }) || (!country && !pin.near && Locations.isChosen(keys, pin.key));
    };
    const whole = new Map<string, boolean>();
    const isWhole = (country: string): boolean => {
      let is = whole.get(country);
      if (is === undefined && within.has(country)) is = false;
      if (is === undefined) {
        const box = sight.box(country);
        if (!box) is = true;
        else {
          const a = sight.project({ lat: box.south, lon: box.west });
          const b = sight.project({ lat: box.north, lon: box.east });
          is = Math.abs(b.x - a.x) <= sight.width * WHOLE && Math.abs(b.y - a.y) <= sight.height * WHOLE;
        }
      }
      whole.set(country, is);
      return is;
    };
    const middle = (country: string): GeoPoint | undefined => {
      const box = sight.box(country);
      return box ? { lat: (box.south + box.north) / 2, lon: (box.west + box.east) / 2 } : undefined;
    };
    const shown = [
      ...counts.countries.filter((pin) => isWhole(pin.key)).map((pin) => ({ pin, country: true, point: pin.point ?? middle(pin.key) })),
      ...counts.places.filter((pin) => !isWhole(Locations.split(pin.key).code)).map((pin) => ({ pin, country: false, point: pin.point })),
    ];
    const size = (pin: MapPin) => pin.pictures + pin.packages;
    const dots: (MapDot & { x: number; y: number })[] = [];
    for (const { pin, country, point } of shown.sort((a, b) => size(b.pin) - size(a.pin))) {
      if (!point) continue;
      const { x, y } = sight.project(point);
      const chosen = ticked(pin, country);
      const near = dots.find((dot) => dot.country === country && dot.chosen === chosen && Math.hypot(dot.x - x, dot.y - y) < REACH);
      if (!near) dots.push({ point, pictures: pin.pictures, packages: pin.packages, pins: [pin], country, chosen, x, y });
      else {
        near.pictures += pin.pictures;
        near.packages += pin.packages;
        near.pins.push(pin);
      }
    }
    return dots.map(({ x: _x, y: _y, ...dot }) => dot);
  }
}
