// The map of the countries as the service gives it (`GET /jigsaw-map`, made by `scripts/make-world-map.mjs`): outlines and codes only, no names. The app reads it when it is needed: to draw the map
// that a location is chosen on, and to say which country the position in a photo is in (on the person's own device, so the position is sent nowhere until they say so).

import { GeoPoint } from './location';
import { MapBox } from './map-pins';

export interface WorldMapData {
  /** each country with its code and its outlines, every outline as `[lon, lat, lon, lat, …]` in degrees */
  countries: { c: string; r: number[][] }[];
}

/** how far (in degrees) outside an outline a point still counts as that country: the outlines are simple, so a harbour can lie just outside one */
const NEAR = 0.5;

export class WorldMap {
  /** The code of the country the point is in (or just off the coast of), or null when it is in none. */
  static countryAt(map: WorldMapData, point: GeoPoint): string | null {
    const inside = map.countries.filter((country) => country.r.some((ring) => WorldMap.holds(ring, point.lon, point.lat)));
    // a country within another (an outline has no holes) is the smaller of the two
    if (inside.length) return inside.reduce((a, b) => (WorldMap.size(b) < WorldMap.size(a) ? b : a)).c;
    let best: { c: string; away: number } | null = null;
    for (const country of map.countries) {
      for (const ring of country.r) {
        const away = WorldMap.distance(ring, point.lon, point.lat);
        if (away <= NEAR && (!best || away < best.away)) best = { c: country.c, away };
      }
    }
    return best?.c ?? null;
  }

  /** The box round the biggest part of a country (not round all of it: islands far away would make it as wide as an ocean); undefined for a country that has no outline. */
  static box(map: WorldMapData, code: string): MapBox | undefined {
    let best: { box: MapBox; size: number } | undefined;
    for (const ring of map.countries.filter((country) => country.c === code).flatMap((country) => country.r)) {
      const xs = ring.filter((_, i) => i % 2 === 0);
      const ys = ring.filter((_, i) => i % 2 === 1);
      const box = { west: Math.min(...xs), south: Math.min(...ys), east: Math.max(...xs), north: Math.max(...ys) };
      const size = (box.east - box.west) * (box.north - box.south);
      if (!best || size > best.size) best = { box, size };
    }
    return best?.box;
  }

  /** Whether the outline holds the point (a ray from the point crosses it an odd number of times). */
  private static holds(ring: readonly number[], x: number, y: number): boolean {
    let held = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) held = !held;
    }
    return held;
  }

  private static distance(ring: readonly number[], x: number, y: number): number {
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return best;
  }

  /** the box round a country, to tell the smaller of two */
  private static size(country: { r: number[][] }): number {
    const xs = country.r.flatMap((ring) => ring.filter((_, i) => i % 2 === 0));
    const ys = country.r.flatMap((ring) => ring.filter((_, i) => i % 2 === 1));
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  }
}
