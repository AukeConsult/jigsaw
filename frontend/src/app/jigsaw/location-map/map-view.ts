// What the two maps of a location share: the map of streets and places (`app-street-map`), and our own outlines of the countries (`app-outline-map`), which is shown when that one cannot be.

import { GeoPoint } from '../../models/shared/location';
import { MapDot } from '../../models/shared/map-pins';

/** a part of the world to look at: its middle and how many degrees wide it is */
export interface WorldView {
  lon: number;
  lat: number;
  width: number;
}

export const WORLD_VIEW: WorldView = { lon: 0, lat: 10, width: 360 };

/** where each continent is looked at from */
export const CONTINENT_VIEWS: Record<string, WorldView> = {
  '150': { lon: 15, lat: 54, width: 70 },
  '142': { lon: 90, lat: 30, width: 130 },
  '002': { lon: 18, lat: 2, width: 110 },
  '003': { lon: -95, lat: 45, width: 140 },
  '005': { lon: -62, lat: -20, width: 90 },
  '009': { lon: 150, lat: -22, width: 90 },
};

/** what was tapped on a map */
export interface MapTap {
  /** where (for a town, the town's own point) */
  point: GeoPoint;
  /** the country, when the map knows it by itself */
  country?: string;
  /** the name of the town or place that was tapped */
  place?: string;
  /** the map is near enough for the spot itself to say where in the country */
  near: boolean;
}

/** what the buttons over a map tell it */
export interface MapView {
  show(view: WorldView): void;
  zoom(nearer: boolean): void;
  /** two steps nearer, round this point */
  closer(point: GeoPoint): void;
}

/** how many a circle of the map stands for */
export const dotCount = (dot: MapDot): number => dot.pictures + dot.packages;
