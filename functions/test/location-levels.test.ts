// The three levels of where something is from (country, region or town, spot), what the map search answers in them, and the route that asks it.
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createJigsawApp } from "../src/jigsaw/app";
import { proposal } from "../src/jigsaw/location-conversion";
import { Geocoder, GeocoderBusy, nextTurn, nominatimGeocoder, TURN_GAP_MS, TURN_MAX_WAIT_MS } from "../src/jigsaw/geocoder";
import { Classifications, Geocoded, JigsawFilters, JigsawSearch, Locations, NominatimEntry } from "../src/models";
import { memoryPlays, memoryUsers } from "./memory-plays";

const karlJohan = { location: "NO", place: "Oslo", spot: "Karl Johans gate" };

describe("a location in three levels", () => {
  it("keeps a spot in a town, or straight in the country, and never one that only says the town again", () => {
    expect(Locations.kept({ ...karlJohan, point: { lat: 59.912345, lon: 10.741234 } })).toEqual({ ...karlJohan, point: { lat: 59.9123, lon: 10.7412 } });
    expect(Locations.kept({ location: "NO", spot: "Preikestolen" })).toEqual({ location: "NO", spot: "Preikestolen" });
    expect(Locations.kept({ location: "NO", place: "Oslo", spot: "oslo" })).toEqual({ location: "NO", place: "Oslo" });
    expect(Locations.kept({ location: "150", spot: "Alps" })).toEqual({ location: "150" });
    expect(Locations.error({ location: "150", spot: "Alps" })).not.toBe("");
    expect(Locations.error({ location: "NO", spot: "a/b" })).not.toBe("");
  });

  it("has a key for each level", () => {
    expect(Locations.key("NO", "Oslo", "Karl Johans gate")).toBe("NO/Oslo/Karl Johans gate");
    expect(Locations.key("NO", "", "Preikestolen")).toBe("NO//Preikestolen");
    expect(Locations.split("NO//Preikestolen")).toEqual({ code: "NO", place: "", spot: "Preikestolen" });
    for (const key of ["NO", "150", "NO/Oslo", "NO/Oslo/Karl Johans gate", "NO//Preikestolen"]) expect(Locations.isKey(key), key).toBe(true);
    for (const key of ["NO/", "NO//", "NO/Oslo/", "150/Alps", "NO/a/b/c", "NO/Oslo/ a"]) expect(Locations.isKey(key), key).toBe(false);
  });

  it("is found by every level, and a choice of a place finds a spot of that name in any town", () => {
    for (const key of ["NO", "NO/Oslo", "NO/oslo/karl johans gate", "NO/Karl Johans gate"]) expect(Locations.matches([key], karlJohan), key).toBe(true);
    for (const key of ["NO/Bergen", "NO/Bergen/Karl Johans gate", "NO//Karl Johans gate"]) expect(Locations.matches([key], karlJohan), key).toBe(false);
    expect(Locations.matches(["NO/Bølera"], { location: "NO", place: "Oslo", spot: "Bølera" })).toBe(true); // (a filter from before the spot had its own level)
    expect(Locations.matches(["NO//Preikestolen"], { location: "NO", spot: "Preikestolen" })).toBe(true);
  });

  it("lets the narrower choice take the place of the wider one, and back", () => {
    let keys = Locations.toggled([], "NO");
    keys = Locations.toggled(keys, "NO/Oslo");
    expect(keys).toEqual(["NO/Oslo"]);
    keys = Locations.toggled(keys, "NO/Oslo/Karl Johans gate");
    expect(keys).toEqual(["NO/Oslo/Karl Johans gate"]);
    expect(Locations.isChosen(keys, "NO")).toBe(true);
    expect(Locations.isChosen(keys, "NO/Oslo")).toBe(true);
    expect(Locations.toggled(keys, "NO/Oslo/Karl Johans gate")).toEqual(["NO/Oslo"]);
    expect(Locations.toggled(keys, "NO/Oslo")).toEqual(["NO"]); // the town taken away takes its spots
    expect(Locations.toggled(keys, "NO")).toEqual([]);
    expect(Locations.toggled(["NO//Preikestolen"], "NO//Preikestolen")).toEqual(["NO"]);
    expect(Locations.toggled(["NO/Bergen", "NO/Oslo/Bølera"], "NO/Oslo/Bølera")).toEqual(["NO/Bergen", "NO/Oslo"]);
  });

  it("has room for a narrower choice when the list is full", () => {
    const full = { ...JigsawFilters.empty(), locations: ["NO/Oslo", "IT", "DE", "FR", "ES", "PL", "SE", "DK", "FI", "IS"] };
    expect(JigsawFilters.canChoose(full, "locations", "NO/Oslo/Bølera")).toBe(true);
    expect(JigsawFilters.canChoose(full, "locations", "NL")).toBe(false);
  });

  it("is counted on each level", () => {
    const counts = JigsawSearch.locationCounts([karlJohan, { location: "NO", place: "oslo" }, { location: "NO", spot: "Preikestolen" }]);
    expect(counts).toEqual({ NO: 3, "NO/Oslo": 2, "NO/Oslo/Karl Johans gate": 1, "NO//Preikestolen": 1 });
  });

  it("lists the level under a choice, and counts a choice from before the spot had its level", () => {
    const keys = ["NO", "NO/Oslo/Karl Johans gate", "NO/oslo", "NO//Preikestolen", "NO/Bergen", "IT/Roma"];
    expect(Locations.under(keys, "NO")).toEqual(["NO/Oslo", "NO//Preikestolen", "NO/Bergen"]);
    expect(Locations.under(keys, "NO/Oslo")).toEqual(["NO/Oslo/Karl Johans gate"]);
    const counts = { NO: 3, "NO/Oslo": 2, "NO/Oslo/Bølera": 2 };
    expect(Locations.countOf(counts, "NO/oslo")).toBe(2);
    expect(Locations.countOf(counts, "NO/Bølera")).toBe(2);
    expect(Locations.countOf(counts, "NO/Voss")).toBe(0);
  });

  it("is filled by the AI only where nothing is said", () => {
    const found = { ...karlJohan, point: { lat: 59.9, lon: 10.7 } };
    expect(Classifications.fillLocation({}, found)).toEqual(found);
    expect(Classifications.fillLocation({ location: "NO", place: "Oslo" }, found)).toEqual({ spot: "Karl Johans gate", point: found.point });
    expect(Classifications.fillLocation({ location: "NO", place: "Bergen" }, found)).toEqual({});
    expect(Classifications.fillLocation({ location: "NO", spot: "Grünerløkka" }, found)).toEqual({});
    expect(Classifications.readWhere({ country: "no", place: "Oslo", spot: "Karl Johans gate", latitude: 59.9, longitude: 10.7 })).toEqual(found);
  });
});

const entry = (over: Partial<NominatimEntry>): NominatimEntry => ({ lat: "59.913", lon: "10.739", ...over });
const oslo = { road: "Karl Johans gate", suburb: "Sentrum", city: "Oslo", county: "Oslo", country_code: "no" };

describe("what the map search answers", () => {
  it("is a street in its town", () => {
    expect(Geocoded.read(entry({ addresstype: "road", name: "Karl Johans gate", address: oslo }))).toEqual({ ...karlJohan, point: { lat: 59.913, lon: 10.739 } });
  });

  it("is a town or a region by itself, with what tells it apart", () => {
    expect(Geocoded.read(entry({ addresstype: "village", name: "Fagernes", address: { village: "Fagernes", municipality: "Nord-Aurdal", county: "Innlandet", country_code: "no" } }))).toMatchObject({ place: "Fagernes", detail: "Innlandet" });
    expect(Geocoded.read(entry({ addresstype: "county", name: "Rogaland", address: { county: "Rogaland", country_code: "no" } }))).toMatchObject({ place: "Rogaland" });
    expect(Geocoded.read(entry({ addresstype: "country", name: "Norge", address: { country: "Norge", country_code: "no" } }))).toEqual({ location: "NO" });
  });

  it("calls a town by its everyday name", () => {
    const town = (name: string) => Geocoded.read(entry({ addresstype: "city", name, address: { city: name, country_code: "gb" } }))?.place;
    expect([town("Greater London"), town("City of London"), town("City of New York"), town("Greater Noida")]).toEqual(["London", "London", "New York", "Greater Noida"]);
  });

  it("is a spot of the town it is in, of the municipality where there is no town", () => {
    expect(Geocoded.read(entry({ addresstype: "suburb", name: "Bølera", address: { suburb: "Bølera", city: "Oslo", country_code: "no" } }))).toMatchObject({ place: "Oslo", spot: "Bølera" });
    expect(Geocoded.read(entry({ addresstype: "tourism", name: "Preikestolen", address: { municipality: "Strand", county: "Rogaland", country_code: "no" } }))).toMatchObject({ place: "Strand", spot: "Preikestolen" });
    expect(Geocoded.read(entry({ addresstype: "island", name: "Hovedøya", address: { island: "Hovedøya", city: "Oslo", country_code: "no" } }))).toMatchObject({ place: "Oslo", spot: "Hovedøya" });
    expect(Geocoded.read(entry({ addresstype: "island", name: "Senja", address: { island: "Senja", country_code: "no" } }))).toMatchObject({ place: "Senja" });
    expect(Geocoded.read(entry({ addresstype: "building", name: "", address: oslo }))).toMatchObject({ spot: "Karl Johans gate" });
    expect(Geocoded.read(entry({ addresstype: "sea", name: "Skagerrak", address: {} }))).toBeNull();
  });

  it("lists each once, and says the county only where two would look the same", () => {
    const street = (city: string, county: string) => entry({ addresstype: "road", name: "Storgata", address: { road: "Storgata", city, county, country_code: "no" } });
    expect(Geocoded.list([street("Oslo", "Oslo"), street("Oslo", "Oslo"), street("Moss", "Viken")]).map((f) => [f.place, f.detail])).toEqual([["Oslo", undefined], ["Moss", undefined]]);
    expect(Geocoded.list([entry({ addresstype: "highway", type: "bus_stop", name: "Storgata (K1)", address: oslo })])).toEqual([]);
    const two = (county: string) => entry({ addresstype: "city", name: "Springfield", address: { city: "Springfield", state: county, country_code: "us" } });
    expect(Geocoded.list([two("Illinois"), two("Ohio")]).map((f) => f.detail)).toEqual(["Illinois", "Ohio"]);
  });

  it("takes Latin letters from the second answer only where the local ones are others", () => {
    const local = entry({ addresstype: "city", name: "東京", address: { city: "東京", country_code: "jp" } });
    const english = entry({ addresstype: "city", name: "Tokyo", address: { city: "Tokyo", country_code: "jp" } });
    expect(Geocoded.needsLatin([Geocoded.read(local)])).toBe(true);
    expect(Geocoded.read(Geocoded.inLatin(local, english))).toMatchObject({ place: "Tokyo" });
    // one the second answer lacks is left out, unless nothing else was found
    const found = (e: NominatimEntry[]) => Geocoded.list(e).map((f) => f.place);
    expect(found([local, english])).toEqual(["Tokyo"]);
    expect(found([local])).toEqual(["東京"]);
    const danish = entry({ addresstype: "city", name: "København", address: { city: "København", country_code: "dk" } });
    expect(Geocoded.needsLatin([Geocoded.read(danish)])).toBe(false);
    expect(Geocoded.inLatin(danish, english).name).toBe("København");
  });

  it("offers what was tapped from the most exact to the country", () => {
    const found = { ...karlJohan, point: { lat: 59.9, lon: 10.7 } };
    expect(Geocoded.levels(Geocoded.tapped(found))).toEqual([found, { location: "NO", place: "Oslo", point: found.point }, { location: "NO" }]);
    expect(Geocoded.tapped(found, "Oslo")).toEqual({ location: "NO", place: "Oslo", point: found.point }); // the name of the town was tapped
    expect(Geocoded.tapped(found, "Slottsparken")).toMatchObject({ place: "Oslo", spot: "Slottsparken" });
  });
});

describe("calling the map search", () => {
  const answering = (bodies: unknown[]) => {
    const asked: { url: string; agent: string }[] = [];
    const fetchFn = (async (url: string, init: { headers: Record<string, string> }) => {
      asked.push({ url, agent: init.headers["User-Agent"]! });
      return { ok: true, json: async () => bodies[asked.length - 1] ?? [] };
    }) as unknown as typeof fetch;
    return { asked, fetchFn };
  };
  const tokyo = (name: string) => [{ osm_type: "node", osm_id: 1, lat: "35.7", lon: "139.7", addresstype: "city", name, address: { city: name, country_code: "jp" } }];

  it("waits its turn, says who it is, keeps the answer and asks once more only for other letters", async () => {
    const { asked, fetchFn } = answering([tokyo("東京"), tokyo("Tokyo")]);
    let turns = 0;
    const waited: number[] = [];
    const geocoder = nominatimGeocoder({ turns: async () => (turns++ ? 1100 : 0), fetchFn, sleep: async (ms) => waited.push(ms) });
    expect((await geocoder.search("Tokyo"))[0]).toMatchObject({ location: "JP", place: "Tokyo" });
    await geocoder.search("tokyo");
    expect(asked.length).toBe(2);
    expect(waited).toEqual([1100]);
    expect(asked[0]!.url).toContain("/search?q=Tokyo");
    expect(asked[0]!.url).not.toContain("accept-language");
    expect(asked[1]!.url).toContain("accept-language=en");
    expect(asked[0]!.agent).toContain("karins-jigsaw");
  });

  it("asks what is at a spot, and nothing is there at sea", async () => {
    const { asked, fetchFn } = answering([{ error: "Unable to geocode" }]);
    const geocoder = nominatimGeocoder({ turns: async () => 0, fetchFn, url: "https://example.org/places/" });
    expect(await geocoder.at({ lat: 58.123456, lon: 9.5 })).toBeNull();
    expect(asked[0]!.url).toContain("https://example.org/places/reverse?lat=58.1235&lon=9.5000&zoom=17");
  });

  it("asks nothing when too many are waiting", async () => {
    const { asked, fetchFn } = answering([]);
    const geocoder = nominatimGeocoder({ turns: async () => null, fetchFn });
    await expect(geocoder.search("Oslo")).rejects.toThrow(GeocoderBusy);
    expect(asked).toEqual([]);
  });

  it("gives the turns one gap apart, and none that is too far off", () => {
    expect(nextTurn(0, 10_000)).toEqual({ wait: 0, free: 10_000 + TURN_GAP_MS });
    expect(nextTurn(10_500, 10_000)).toEqual({ wait: 500, free: 10_500 + TURN_GAP_MS });
    expect(nextTurn(10_000 + TURN_MAX_WAIT_MS + 1, 10_000)).toBeNull();
  });
});

describe("the route of the map search", () => {
  const geocoder: Geocoder = {
    search: async (text) => (text === "busy" ? Promise.reject(new GeocoderBusy("Busy.")) : [karlJohan, { location: "ZZ", place: "Nowhere" }]),
    at: async ({ lat }) => (lat > 0 ? karlJohan : null),
  };
  const app = () => createJigsawApp({ geocoder, plays: memoryPlays(), users: memoryUsers("u1"), jigsawSearch: { load: async () => [], ofOwner: async () => [] } as never });

  it("answers anybody, and only countries the app knows", async () => {
    const a = app();
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode").send({ text: "Karl Johan" })).body).toEqual([karlJohan]);
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode").send({ text: " " })).status).toBe(400);
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode").send({ text: "busy" })).status).toBe(429);
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode/at").send({ point: { lat: 59.9, lon: 10.7 } })).body).toEqual(karlJohan);
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode/at").send({ point: { lat: -59.9, lon: 10.7 } })).body).toEqual({});
    expect((await request(a).post("/jigsaw/api/jigsaw-geocode/at").send({ point: "here" })).status).toBe(400);
  });
});

describe("what a place kept before the levels most likely is", () => {
  const at = (lat: number, lon: number) => ({ lat, lon });
  const street: import("../src/models/shared/geocode").FoundPlace = { location: "NO", place: "Oslo", spot: "Karl Johans gate", point: at(59.9, 10.7) };
  const other = { ...street, place: "Moss", point: at(59.4, 10.7) };

  it("gives a place with a rough point its own, keeping what it is called", () => {
    const farm = { location: "NO", place: "Drammen", spot: "Gulskogen gård", point: at(59.7, 10.2) };
    const found = { location: "NO", place: "Drammen", spot: "Gulskogen Gård", point: at(59.7458, 10.1631) };
    expect(proposal(farm, [found])).toEqual({ to: { ...farm, point: found.point }, note: "a spot: gets its own point" });
    expect(proposal({ location: "NO", place: "Drammen", point: at(59.7, 10.2) }, [{ location: "NO", place: "Drammen", point: at(59.7441, 10.2045) }]).to).toEqual({ location: "NO", place: "Drammen", point: at(59.7441, 10.2045) });
    expect(proposal(farm, [{ ...found, point: at(69, 19) }]).note).toContain("CHECK");
  });

  it("knows a rough point from one that says where", () => {
    expect([undefined, at(59.7, 10.2), at(59, 10)].map((point) => Locations.isRough(point))).toEqual([true, true, true]);
    expect(Locations.isRough(at(59.7458, 10.2))).toBe(false);
  });

  it("finds the point of what is written: the nearest to a rough one, and none that is far from it", () => {
    const near = { ...street, point: at(59.91, 10.74) };
    const far = { ...street, place: "Moss", point: at(59.43, 10.66) };
    expect(Geocoded.pointOf([far, near], { location: "NO", spot: "Karl Johans gate" })).toEqual(far.point); // nothing to measure from: the first
    expect(Geocoded.pointOf([far, near], { location: "NO", point: at(59.9, 10.7) })).toEqual(near.point);
    expect(Geocoded.pointOf([near], { location: "NO", point: at(69, 19) })).toBeUndefined();
    expect(Geocoded.pointOf([near], { location: "IT" })).toBeUndefined();
  });

  it("gives a spot its town, keeping its spelling", () => {
    expect(proposal({ location: "NO", place: "karl johans gate" }, [street])).toEqual({ to: { location: "NO", place: "Oslo", spot: "karl johans gate", point: at(59.9, 10.7) }, note: "a spot in Oslo" });
    expect(proposal({ location: "NO", place: "Karl Johans gate", point: at(59.4, 10.6) }, [street, other]).to).toMatchObject({ place: "Moss", point: at(59.4, 10.7) }); // the spot's own point
  });

  it("leaves a town as it is", () => {
    expect(proposal({ location: "NO", place: "Drammen" }, [{ location: "NO", place: "Drammen" }])).toEqual({ to: null, note: "a region or a town: stays as it is" });
  });

  it("changes nothing that is not sure", () => {
    expect(proposal({ location: "NO", place: "Karl Johans gate" }, [street, other])).toMatchObject({ to: null, options: [street, other] });
    expect(proposal({ location: "NO", place: "Karl Johans gate", point: at(69, 19) }, [street]).note).toContain("CHECK");
    expect(proposal({ location: "NO", place: "Nowhere" }, [street])).toMatchObject({ to: null, options: [street] });
    expect(proposal({ location: "IT", place: "Karl Johans gate" }, [street])).toMatchObject({ to: null, options: [] });
  });
});
