// What can be made better of a place that is kept rough (`scripts/convert-locations.mjs`): a point cut to about 10 km gets the place's own, and a name kept before the three levels that is a spot gets the town it is in.
import { Located, Locations } from "../models";
import { FoundPlace, SAME_PLACE_KM } from "../models/shared/geocode";

export interface Proposal {
  /** what it becomes, or null: left as it is */
  to: Located | null;
  note: string;
  /** what the person who reads the proposal can choose from when nothing is sure */
  options?: Located[];
}

const same = (a: string | undefined, b: string): boolean => (a ?? "").toLowerCase() === b.toLowerCase();

/** `from` has a location and a place or a spot, and a rough point or none; `found` is what a search of it in that country gave. Nothing is changed unless it is sure. */
export function proposal(from: Located, found: readonly FoundPlace[]): Proposal {
  const name = from.spot ?? from.place!;
  const there = found.filter((one) => one.location === from.location);
  const named = there.filter((one) => (one.spot ? same(one.spot, name) : same(one.place, name)));
  const unsure = (note: string): Proposal => ({ to: null, note, options: (named.length ? named : there).map(({ detail: _, ...one }) => one) });
  if (!named.length) return unsure("CHECK: nothing was found by this name");

  let pick: FoundPlace;
  if (from.point) {
    const away = (one: FoundPlace) => (one.point ? Locations.distanceKm(from.point!, one.point) : Infinity);
    const near = [...named].sort((a, b) => away(a) - away(b));
    if (away(near[0]!) > SAME_PLACE_KM) return unsure("CHECK: what has this name is far from the point that is kept");
    pick = near[0]!;
  } else {
    if (new Set(named.map((one) => `${one.spot ? one.place : ""}/${one.spot ?? ""}`.toLowerCase())).size > 1) return unsure("CHECK: several places have this name");
    pick = named[0]!;
  }
  // (the names keep the spelling they have)
  if (!from.spot && pick.spot) {
    return { to: Locations.kept({ location: from.location, place: pick.place, spot: name, point: pick.point ?? from.point }), note: pick.place ? `a spot in ${pick.place}` : "a spot with no town" };
  }
  const what = from.spot ? "a spot" : "a region or a town";
  return pick.point ? { to: Locations.kept({ ...from, point: pick.point }), note: `${what}: gets its own point` } : { to: null, note: `${what}: stays as it is` };
}
