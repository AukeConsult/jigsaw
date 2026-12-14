import { MapNames } from '../src/models/shared/map-names';
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { LocaleData } from "../src/jigsaw/locale-data";
import {
  Classifications, CONTINENTS, FeedItems, HomeFeed, JigsawFieldChange, JigsawFilters, JigsawIndex, JigsawQuery, JigsawSearch, JigsawSettings, JigsawSpec, Locations, PackageFieldChange, PackageItem,
  PhotoPosition, WorldMap, WorldMapData,
} from "../src/models";
import { memoryPlays, memoryUsers } from "./memory-plays";

// Where a picture or a package is from: a property of its own, searched and counted beside the categories. The rule that matters most: with no location chosen, everything is found, counted and
// ordered as it was before there were locations.

const jigsaw = (id: string, over: Partial<JigsawSpec> = {}): JigsawSpec => ({ id, name: id, width: 800, height: 600, gridSize: 50, gridVisible: false, placed: [], createdAt: 1, ...over });
const summary = (j: JigsawSpec) => JigsawIndex.summaryOf(j.id, j as unknown as Record<string, unknown>);
const query = (over: Partial<JigsawQuery> = {}): JigsawQuery => ({ sort: "new", limit: 36, page: 1, ...over });
const map = JSON.parse(readFileSync(resolve(__dirname, "../assets/world-map.json"), "utf8")) as WorldMapData;
const continentOf = (code: string) => LocaleData.continentOf(code);

describe("a location", () => {
  it("keeps only what is allowed: a place and a point belong to a country, the point is rounded", () => {
    expect(Locations.kept({ location: "NO", place: " Lofoten ", point: { lat: 68.2345, lon: 13.6123 } })).toEqual({ location: "NO", place: "Lofoten", point: { lat: 68.2, lon: 13.6 } });
    expect(Locations.kept({ location: "150", place: "Alps", point: { lat: 46, lon: 8 } })).toEqual({ location: "150" });
    expect(Locations.kept({ place: "Lofoten" })).toEqual({});
    expect(Locations.kept({ location: "Norway" })).toEqual({});
  });

  it("is refused when it is not one", () => {
    expect(Locations.error({})).toBe("");
    expect(Locations.error({ location: "", place: "", point: null })).toBe("");
    expect(Locations.error({ location: "Norway" })).not.toBe("");
    expect(Locations.error({ location: "150", place: "Alps" })).not.toBe("");
    expect(Locations.error({ location: "US", place: "Washington, D.C." })).not.toBe("");
    expect(Locations.error({ location: "NO", point: { lat: 91, lon: 0 } })).not.toBe("");
  });

  it("is stored with a picture and read back, and another country takes the place and the point away", () => {
    const stored = new JigsawSettings({ ...jigsaw("a"), location: "NO", place: "Lofoten", point: { lat: 68.23, lon: 13.61 } }).stored();
    expect([stored.location, stored.place, stored.point]).toEqual(["NO", "Lofoten", { lat: 68.2, lon: 13.6 }]);
    const before = JigsawSettings.fromStored("a", { ...stored, createdAt: 1 });
    const write = JigsawFieldChange.write(before, { location: "IT" });
    expect(write).toEqual({ set: { location: "IT" }, remove: ["place", "point"] });
    expect(JigsawFieldChange.write(before, { categories: ["nature"] })).toEqual({ set: { categories: ["nature"] }, remove: [] });
    expect(JigsawFieldChange.write(before, { location: "" })).toEqual({ set: {}, remove: ["location", "place", "point"] });
  });
});

describe("searching by location", () => {
  const items = [
    jigsaw("lofoten", { location: "NO", place: "Lofoten", categories: ["nature/mountains"] }),
    jigsaw("bergen", { location: "NO", place: "Bergen" }),
    jigsaw("rome", { location: "IT", categories: ["nature/mountains"] }),
    jigsaw("europe", { location: "150" }),
    jigsaw("nowhere", { categories: ["nature/mountains"] }),
  ].map(summary);
  const found = (over: Partial<JigsawQuery>) => items.filter((j) => JigsawSearch.matches(j, query(over))).map((j) => j.id);

  it("changes nothing while no location is chosen", () => {
    expect(found({})).toEqual(["lofoten", "bergen", "rome", "europe", "nowhere"]);
    expect(found({ categories: ["nature"] })).toEqual(["lofoten", "rome", "nowhere"]);
  });

  it("means any of the places, and both with the categories", () => {
    expect(found({ locations: ["NO"] })).toEqual(["lofoten", "bergen"]);
    expect(found({ locations: ["NO/lofoten", "IT"] })).toEqual(["lofoten", "rome"]);
    expect(found({ locations: ["NO"], categories: ["nature"] })).toEqual(["lofoten"]);
  });

  it("finds the countries of a continent when the service has added them", () => {
    expect(found({ locations: LocaleData.withCountries(["150"]) })).toEqual(["lofoten", "bergen", "rome", "europe"]);
  });

  it("counts countries and places, with the other choices kept", () => {
    const facets = JigsawSearch.facets(items, query({ locations: ["IT"] }));
    expect(facets.locations).toEqual({ NO: 2, "NO/Lofoten": 1, "NO/Bergen": 1, IT: 1, "150": 1 });
    expect(facets.total).toBe(1);
  });

  it("writes a place one way, whatever its capitals", () => {
    expect(JigsawSearch.locationCounts([{ location: "NO", place: "Lofoten" }, { location: "NO", place: "lofoten" }])).toEqual({ NO: 2, "NO/Lofoten": 2 });
  });

  it("reads the choices of an address", () => {
    expect(JigsawSearch.parse({ locations: "NO,NO/Lofoten,150" })).toMatchObject({ query: { locations: ["NO", "NO/Lofoten", "150"] } });
    expect(JigsawSearch.parse({ locations: "Norway" })).toHaveProperty("error");
  });
});

describe("a filter with locations", () => {
  const empty = JigsawFilters.empty();

  it("kept before there were locations is still a filter, and stays as it was", () => {
    const old = { text: "", kinds: [], categories: ["nature"], sizes: [], difficulties: [], motives: [], owners: [] };
    expect(JigsawFilters.is(old)).toBe(true);
    expect(JigsawFilters.stored(old as never)).toEqual({ ...old, locations: [] });
  });

  it("takes only what is a location, and is on with one", () => {
    expect(JigsawFilters.toggled(empty, "locations", "anything")).toEqual(empty);
    const on = JigsawFilters.toggled(empty, "locations", "NO");
    expect([on.locations, JigsawFilters.isOn(on), JigsawFilters.query(on).locations]).toEqual([["NO"], true, ["NO"]]);
  });

  it("lets the narrower choice take the place of the wider one", () => {
    const toggle = (keys: string[], key: string) => Locations.toggled(keys, key, 10, continentOf);
    expect(toggle(["150"], "NO")).toEqual(["NO"]);
    expect(toggle(["NO"], "NO/Lofoten")).toEqual(["NO/Lofoten"]);
    expect(toggle(["NO/Lofoten"], "NO/Lofoten")).toEqual(["NO"]);
    expect(toggle(["NO/Lofoten", "IT"], "NO")).toEqual(["IT"]);
    expect(toggle(["NO", "IT", "142"], "150")).toEqual(["142", "150"]);
  });

  it("gets the location of what was just made, only when locations are chosen", () => {
    expect(JigsawFilters.withLocation(empty, { location: "NO" }, continentOf).locations).toEqual([]);
    expect(JigsawFilters.withLocation({ ...empty, locations: ["IT"] }, { location: "NO" }, continentOf).locations).toEqual(["IT", "NO"]);
    expect(JigsawFilters.withLocation({ ...empty, locations: ["150"] }, { location: "NO" }, continentOf).locations).toEqual(["150"]);
  });
});

describe("a package with a location", () => {
  const pack = (over: Record<string, unknown> = {}) => FeedItems.of(FeedItems.stored({ id: "p", kind: "package", texts: [{ language: "en", title: "Trip", by: "author" }], ...over })!) as PackageItem;

  it("has its own, and is left out while another is chosen or when it has none", () => {
    expect(pack({ location: "NO", place: "Lofoten" }).data).toMatchObject({ location: "NO", place: "Lofoten" });
    expect([pack({ location: "NO" }).matchesFilter({ locations: ["NO"] }), pack({ location: "IT" }).matchesFilter({ locations: ["NO"] }), pack().matchesFilter({ locations: ["NO"] }), pack().matchesFilter({})]).toEqual([true, false, false, true]);
  });

  it("is counted where it is", () => {
    const counted = HomeFeed.counted(JigsawSearch.facets([], query()), [pack({ location: "NO", place: "Lofoten" }), pack()], query());
    expect(counted.locations).toEqual({ NO: 1, "NO/Lofoten": 1 });
  });

  it("saves its location by itself", () => {
    const before = pack({ location: "NO", place: "Lofoten" }).data;
    const read = PackageFieldChange.read({ location: "IT" });
    expect(read).toEqual({ change: { location: "IT" } });
    const after = PackageFieldChange.apply(before, { location: "IT" }, 5);
    expect([after.location, after.place]).toEqual(["IT", undefined]);
    expect(PackageFieldChange.write(before, after, { location: "IT" })).toEqual({ set: { location: "IT", updatedAt: 5 }, remove: ["place", "point"] });
  });
});

describe("what the AI says of where", () => {
  it("is used only where nothing is said", () => {
    const found = { location: "NO", place: "Lofoten", point: { lat: 68.2, lon: 13.6 } };
    expect(Classifications.fillLocation({}, found)).toEqual(found);
    expect(Classifications.fillLocation({ location: "IT" }, found)).toEqual({});
    expect(Classifications.fillLocation({ location: "NO", point: { lat: 60, lon: 5 } }, found)).toEqual({ place: "Lofoten" });
  });

  it("is checked", () => {
    expect(Classifications.readWhere({ country: "no", place: "Lofoten", latitude: 68.23, longitude: 13.61 })).toEqual({ location: "NO", place: "Lofoten", point: { lat: 68.2, lon: 13.6 } });
    expect(Classifications.readWhere({ country: "", place: "Somewhere", latitude: 1, longitude: 1 })).toEqual({});
  });
});

describe("the countries, their continents and the map", () => {
  it("give every country one continent", () => {
    for (const offer of LocaleData.countries()) expect(CONTINENTS, offer.code).toContain(offer.continent);
    expect(LocaleData.withCountries(["150"])).toEqual(expect.arrayContaining(["150", "NO", "IT"]));
  });

  it("has only countries the service knows", () => {
    expect(map.countries.length).toBeGreaterThan(200);
    for (const country of map.countries) expect(LocaleData.hasCountry(country.c), country.c).toBe(true);
  });

  it("says which country a point is in", () => {
    const at = (lat: number, lon: number) => WorldMap.countryAt(map, { lat, lon });
    expect([at(59.9, 10.7), at(60.4, 5.3), at(41.9, 12.5), at(48.9, 2.3), at(35.7, 139.7), at(40.7, -74)]).toEqual(["NO", "NO", "IT", "FR", "JP", "US"]);
    expect(at(0, -30)).toBeNull();
  });
});

/** a JPEG with only the Exif part a camera writes its position in (big endian TIFF) */
function photo(lat: [number, number, number], latRef: string, lon: [number, number, number], lonRef: string): ArrayBuffer {
  const tiff = Buffer.alloc(8 + 18 + 2 + 4 * 12 + 4 + 48);
  tiff.write("MM", 0);
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8); // one entry: where the GPS part is
  tiff.writeUInt16BE(0x8825, 10);
  tiff.writeUInt16BE(4, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt32BE(26, 18);
  tiff.writeUInt16BE(4, 26);
  const data = 26 + 2 + 4 * 12 + 4;
  const entry = (i: number, tag: number, type: number, count: number, value: (at: number) => void) => {
    const at = 28 + i * 12;
    tiff.writeUInt16BE(tag, at);
    tiff.writeUInt16BE(type, at + 2);
    tiff.writeUInt32BE(count, at + 4);
    value(at + 8);
  };
  entry(0, 1, 2, 2, (at) => tiff.write(latRef, at));
  entry(1, 2, 5, 3, (at) => tiff.writeUInt32BE(data, at));
  entry(2, 3, 2, 2, (at) => tiff.write(lonRef, at));
  entry(3, 4, 5, 3, (at) => tiff.writeUInt32BE(data + 24, at));
  [...lat, ...lon].forEach((n, i) => {
    tiff.writeUInt32BE(Math.round(n * 100), data + i * 8);
    tiff.writeUInt32BE(100, data + i * 8 + 4);
  });
  const app1 = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(app1.length + 2, 4);
  return new Uint8Array(Buffer.concat([head, app1, Buffer.from([0xff, 0xd9])])).buffer;
}

describe("the position in a photo", () => {
  it("is read and rounded", () => {
    expect(PhotoPosition.read(photo([59, 54, 36], "N", [10, 44, 24], "E"))).toEqual({ lat: 59.9, lon: 10.7 });
    expect(PhotoPosition.read(photo([33, 52, 0], "S", [70, 40, 0], "W"))).toEqual({ lat: -33.9, lon: -70.7 });
  });

  it("is none where there is none", () => {
    expect(PhotoPosition.read(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toBeNull();
    expect(PhotoPosition.read(new ArrayBuffer(3))).toBeNull();
    expect(PhotoPosition.read(photo([0, 0, 0], "N", [0, 0, 0], "E"))).toBeNull();
  });
});

describe("the routes of locations", () => {
  const locator = { locate: async (text: string) => (text === "Lofoten" ? { location: "NO", place: "Lofoten", point: { lat: 68.2, lon: 13.6 } } : { location: "ZZ" }) };
  const app = () => createJigsawApp({ locator, plays: memoryPlays(), users: memoryUsers("u1"), jigsawSearch: { load: async () => [], ofOwner: async () => [] } as never });

  it("give the map to anybody", async () => {
    const res = await request(app()).get("/jigsaw/api/jigsaw-map");
    expect(res.status).toBe(200);
    expect(res.body.countries.length).toBe(map.countries.length);
  });

  it("find a typed place for an account, and only a country that exists", async () => {
    const a = app();
    expect((await request(a).post("/jigsaw/api/jigsaw-locate").send({ text: "Lofoten" })).status).toBe(403);
    const found = await request(a).post("/jigsaw/api/jigsaw-locate").set("X-Jigsaw-User", "u1").send({ text: "Lofoten" });
    expect(found.body).toEqual({ location: "NO", place: "Lofoten", point: { lat: 68.2, lon: 13.6 } });
    expect((await request(a).post("/jigsaw/api/jigsaw-locate").set("X-Jigsaw-User", "u1").send({ text: "nothing" })).body).toEqual({});
    expect((await request(a).post("/jigsaw/api/jigsaw-locate").set("X-Jigsaw-User", "u1").send({ text: "" })).status).toBe(400);
  });
});

describe('the countries a filter lists', () => {
  const countries = ['NO', 'SE', 'DK', 'DE', 'IT', 'FR', 'ES', 'PL'].map((code) => ({ code }));
  const codes = (chosen: string[]) => Locations.listed(countries, chosen).map((c) => c.code);

  it('is the first five, and every chosen one', () => {
    expect(codes([])).toEqual(['NO', 'SE', 'DK', 'DE', 'IT']);
    expect(codes(['ES', 'PL/Sopot', 'NO'])).toEqual(['NO', 'SE', 'DK', 'DE', 'IT', 'ES', 'PL']);
    expect(Locations.listed(countries.slice(0, 2), [])).toHaveLength(2);
  });
});

describe('searching in a circle', () => {
  const bergen = { point: { lat: 60.4, lon: 5.3 }, km: 100 };
  const items = [
    jigsaw('bergen', { location: 'NO', place: 'Bergen', point: { lat: 60.4, lon: 5.3 } }),
    jigsaw('voss', { location: 'NO', place: 'Voss', point: { lat: 60.6, lon: 6.4 } }),
    jigsaw('oslo', { location: 'NO', place: 'Oslo', point: { lat: 59.9, lon: 10.8 } }),
    jigsaw('somewhere', { location: 'NO' }),
    jigsaw('nowhere'),
  ].map(summary);
  const found = (q: Partial<JigsawQuery>) => items.filter((j) => JigsawSearch.matches(j, query(q))).map((j) => j.id);

  it('measures along the earth', () => {
    expect(Locations.distanceKm({ lat: 60.4, lon: 5.3 }, { lat: 59.9, lon: 10.8 })).toBeGreaterThan(290);
    expect(Locations.distanceKm({ lat: 60.4, lon: 5.3 }, { lat: 59.9, lon: 10.8 })).toBeLessThan(320);
    expect(Locations.distanceKm({ lat: 0, lon: 179.9 }, { lat: 0, lon: -179.9 })).toBeLessThan(30); // across the date line
  });

  it('is drawn with every point as far from the middle as the distance says', () => {
    const ring = Locations.ring(bergen);
    expect(ring[0]![0]).toBeCloseTo(ring.at(-1)![0], 6);
    for (const [lon, lat] of ring) expect(Math.abs(Locations.distanceKm(bergen.point, { lat, lon }) - 100)).toBeLessThan(0.5);
  });

  it('finds what has a point inside, and nothing without a point', () => {
    expect(found({ around: { ...bergen, km: 25 } })).toEqual(['bergen']);
    expect(found({ around: bergen })).toEqual(['bergen', 'voss']);
    expect(found({ around: { ...bergen, km: 500 } })).toEqual(['bergen', 'voss', 'oslo']);
    expect(found({})).toHaveLength(5); // no circle: all, as before
  });

  it('is written in an address and read back, with only the distances offered', () => {
    expect(JigsawSearch.param({ point: { lat: 60.39, lon: 5.32 }, km: 100, name: 'Bergen' })).toBe('60.4,5.3,100');
    expect(JigsawSearch.param(['NO', 'IT'])).toBe('NO,IT');
    const parsed = JigsawSearch.parse({ around: '60.4,5.3,100' });
    expect('query' in parsed && parsed.query.around).toEqual(bergen);
    for (const wrong of ['60.4,5.3,101', '60.4,5.3', '91,5.3,100', 'a,b,100', '60.4,,100']) expect('error' in JigsawSearch.parse({ around: wrong }), wrong).toBe(true);
  });

  it('keeps the country counts as with no circle, and says how many have no point', () => {
    const facets = JigsawSearch.facets(items, query({ around: bergen }));
    expect(facets.total).toBe(2);
    expect(facets.locations['NO']).toBe(4);
    expect(facets.unplaced).toEqual({ NO: 1 });
    expect(JigsawSearch.facets(items, query()).unplaced).toBeUndefined();
  });

  it('counts the packages in the circle too', () => {
    const pack = (id: string, over: Record<string, unknown>) => FeedItems.of(FeedItems.stored({ id, kind: 'package', texts: [{ language: 'en', title: id, by: 'author' }], ...over })!) as PackageItem;
    const packages = [pack('near', { location: 'NO', point: { lat: 60.4, lon: 5.4 } }), pack('far', { location: 'IT', point: { lat: 41.9, lon: 12.5 } }), pack('unsaid', { location: 'NO' })];
    const counted = HomeFeed.counted(JigsawSearch.facets(items, query({ around: bergen })), packages, query({ around: bergen }));
    expect(counted.packages).toBe(1);
    expect(counted.locations['IT']).toBe(1);
    expect(counted.unplaced).toEqual({ NO: 2 });
  });

  it('is one choice with the ticked places: each takes the other away', () => {
    const ticked = JigsawFilters.toggled(JigsawFilters.empty(), 'locations', 'NO');
    const circle = JigsawFilters.circled(ticked, { point: { lat: 60.39, lon: 5.32 }, km: 100, name: 'Bergen' });
    expect(circle.locations).toEqual([]);
    expect(circle.around).toEqual({ ...bergen, name: 'Bergen' });
    expect([JigsawFilters.isOn(circle), JigsawFilters.is(circle), JigsawFilters.query(circle).around]).toEqual([true, true, circle.around]);
    expect(JigsawFilters.stored(circle).around).toEqual(circle.around);
    expect(JigsawFilters.toggled(circle, 'locations', 'IT').around).toBeUndefined();
    expect(JigsawFilters.circled(circle, null).around).toBeUndefined();
    expect('around' in JigsawFilters.stored(JigsawFilters.empty())).toBe(false);
    expect(JigsawFilters.is({ ...JigsawFilters.empty(), around: { point: { lat: 1, lon: 1 }, km: 7 } })).toBe(false);
  });

  it('is taken away when what was just made is outside it', () => {
    const circle = JigsawFilters.circled(JigsawFilters.empty(), bergen);
    expect(JigsawFilters.withLocation(circle, { location: 'IT', point: { lat: 41.9, lon: 12.5 } }).around).toBeUndefined();
    expect(JigsawFilters.withLocation(circle, { location: 'NO', point: { lat: 60.4, lon: 5.4 } }).around).toEqual(bergen);
    expect(JigsawFilters.withLocation(circle, {}).around).toEqual(bergen);
    // nothing added: the very same filter, so nothing is saved again
    for (const filter of [circle, JigsawFilters.empty()]) expect(JigsawFilters.withLocation(filter, {})).toBe(filter);
  });
});

describe('the map of streets and places', () => {
  it('takes a name in the language of the app, else the one the place has', () => {
    const rome = { 'name:nb': 'Roma', 'name:de': 'Rom', 'name:latin': 'Roma', name: 'Roma', 'name:en': 'Rome' };
    expect(MapNames.of(rome, 'de')).toBe('Rom');
    expect(MapNames.of(rome, 'en')).toBe('Rome');
    expect(MapNames.of(rome, 'fi')).toBe('Roma');
    expect(MapNames.of({ 'name:no': 'Kjøbenhavn', name: 'København' }, 'nb')).toBe('Kjøbenhavn');
    expect(MapNames.of({ ref: 'E6' }, 'nb')).toBe('');
    expect(MapNames.of(undefined, 'en')).toBe('');
  });

  it('keeps the local name in Latin letters, whatever language the app is in', () => {
    expect(MapNames.local({ 'name:en': 'Copenhagen', 'name:latin': 'København', name: 'København' })).toBe('København');
    expect(MapNames.local({ 'name:en': 'Tokyo', 'name:latin': 'Tōkyō', name: '東京' })).toBe('Tōkyō');
    expect(MapNames.local({ name: 'Svolvær' })).toBe('Svolvær');
    expect(MapNames.local({ ref: 'E6' })).toBe('');
  });

  it('finds the nearest city or town, never a village, and none that is too far', () => {
    const things = [
      { properties: { class: 'village', name: 'Tiny' }, at: [10, 60.01] },
      { properties: { class: 'town', name: 'Near' }, at: [10, 60.3] },
      { properties: { class: 'city', name: 'Far' }, at: [10, 61] },
      { properties: { class: 'country', name: 'Land' }, at: [10, 60] },
    ];
    expect(MapNames.nearestCity(things, { lat: 60, lon: 10 }, 500)).toEqual({ name: 'Near', point: { lat: 60.3, lon: 10 } });
    expect(MapNames.nearestCity(things, { lat: 60, lon: 10 }, 20)).toBeUndefined();
  });

  it('takes towns, lakes and mountains as places, never countries, seas or roads', () => {
    expect(MapNames.isPlace('place', 'village')).toBe(true);
    expect(MapNames.isPlace('water_name', 'lake')).toBe(true);
    expect(MapNames.isPlace('mountain_peak', 'peak')).toBe(true);
    expect(MapNames.isPlace('place', 'country')).toBe(false);
    expect(MapNames.isPlace('water_name', 'ocean')).toBe(false);
    expect(MapNames.isPlace('transportation_name', 'primary')).toBe(false);
    expect(MapNames.isPlace(undefined, undefined)).toBe(false);
  });
});
