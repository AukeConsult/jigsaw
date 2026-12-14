// What a place kept before the three levels most likely is (`scripts/convert-locations.mjs`): a region or a town, which stays as it is, or a spot, which gets the town it is in.
import { Located, Locations } from "../models";
import { FoundPlace } from "../models/shared/geocode";

/** how far from the kept point (which is rounded to about 10 km) a match can be, in kilometres */
const NEAR_KM = 50;

export interface Proposal {
  /** what it becomes, or null: left as it is */
  to: Located | null;
  note: string;
  /** what the person who reads the proposal can choose from when nothing is sure */
  options?: Located[];
}

const same = (a: string | undefined, b: string): boolean => (a ?? "").toLowerCase() === b.toLowerCase();

/** `from` has a location and a place and no spot; `found` is what a search of that place in that country gave. Nothing is changed unless it is sure. */
export function proposal(from: Located, found: readonly FoundPlace[]): Proposal {
  const name = from.place!;
  const there = found.filter((one) => one.location === from.location);
  const named = there.filter((one) => (one.spot ? same(one.spot, name) : same(one.place, name)));
  const unsure = (note: string): Proposal => ({ to: null, note, options: (named.length ? named : there).map(({ detail: _, ...one }) => one) });
  if (!named.length) return unsure("CHECK: nothing was found by this name");

  let pick: FoundPlace;
  if (from.point) {
    const away = (one: FoundPlace) => (one.point ? Locations.distanceKm(from.point!, one.point) : Infinity);
    const near = [...named].sort((a, b) => away(a) - away(b));
    if (away(near[0]!) > NEAR_KM) return unsure("CHECK: what has this name is far from the point that is kept");
    pick = near[0]!;
  } else {
    if (new Set(named.map((one) => `${one.spot ? one.place : ""}/${one.spot ?? ""}`.toLowerCase())).size > 1) return unsure("CHECK: several places have this name");
    pick = named[0]!;
  }
  if (!pick.spot) return { to: null, note: "a region or a town: stays as it is" };
  // (the spot keeps the spelling it has)
  return { to: Locations.kept({ location: from.location, place: pick.place, spot: name, point: from.point ?? pick.point }), note: pick.place ? `a spot in ${pick.place}` : "a spot with no town" };
}
