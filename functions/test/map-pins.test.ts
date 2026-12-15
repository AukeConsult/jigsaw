import { describe, expect, it } from "vitest";
import { JigsawFilters, MapCounts, MapPins, MapSight, WorldMap } from "../src/models";

// The circles of the map of where pictures and packages are: what is counted (`MapPins.of`) and which circles are drawn for what is seen (`MapPins.dots`).

const oslo = { location: "NO", place: "Oslo", point: { lat: 59.9, lon: 10.7 } };
const bergen = { location: "NO", place: "Bergen", point: { lat: 60.4, lon: 5.3 } };

describe("what the circles count", () => {
  it("counts a country with everything in it, also what names only the country, and a town with what is in it", () => {
    const counts = MapPins.of([oslo, { location: "NO", place: "oslo", spot: "Bogstadveien" }, bergen, { location: "NO" }, { location: "150" }, {}], []);
    expect(counts.countries).toEqual([{ key: "NO", pictures: 4, packages: 0, point: { lat: expect.closeTo(60.15), lon: expect.closeTo(8) } }]);
    // the one with no point is counted in its town, as the filter of the town finds it
    expect(counts.places.map((p) => [p.key, p.pictures])).toEqual([["NO/Oslo", 2], ["NO/Bergen", 1]]);
  });

  it("counts a package once in each country and town that it or its pictures say", () => {
    const counts = MapPins.of([oslo], [[{ location: "NO" }, oslo, oslo, bergen, { location: "IT", place: "Rome", point: { lat: 41.9, lon: 12.5 } }]]);
    const of = (key: string, pins: MapCounts["places"]) => pins.find((p) => p.key === key);
    expect(of("NO", counts.countries)).toMatchObject({ pictures: 1, packages: 1 });
    expect(of("IT", counts.countries)).toMatchObject({ pictures: 0, packages: 1 });
    expect(of("NO/Oslo", counts.places)).toMatchObject({ pictures: 1, packages: 1 });
    expect(of("NO/Bergen", counts.places)).toMatchObject({ pictures: 0, packages: 1 });
  });

  it("leaves a town with no point off the map, names a spot with no town by itself, and keeps a point with no name as one found nearby", () => {
    const counts = MapPins.of([{ location: "NO", place: "Voss" }, { location: "NO", spot: "Preikestolen", point: { lat: 59, lon: 6.2 } }, { location: "NO", point: { lat: 70, lon: 25 } }], []);
    expect(counts.places).toEqual([
      { key: "NO//Preikestolen", pictures: 1, packages: 0, point: { lat: 59, lon: 6.2 } },
      { key: "NO", near: true, pictures: 1, packages: 0, point: { lat: 70, lon: 25 } },
    ]);
    expect(counts.countries[0]).toMatchObject({ key: "NO", pictures: 3 });
  });
});

/** a flat view: `scale` pixels to a degree, 800 by 600 */
const sight = (scale: number, boxes: Record<string, [number, number, number, number]> = { NO: [4, 58, 31, 71], DK: [8, 55, 13, 58] }): MapSight => ({
  project: ({ lat, lon }) => ({ x: lon * scale, y: -lat * scale }),
  width: 800,
  height: 600,
  box: (code) => {
    const box = boxes[code];
    return box && { west: box[0], south: box[1], east: box[2], north: box[3] };
  },
});

describe("which circles are drawn", () => {
  const counts = MapPins.of([oslo, bergen, { location: "NO" }, { location: "DK", place: "Aarhus", point: { lat: 56.2, lon: 10.2 } }], []);

  it("one for a country that fits in the view, with all of it", () => {
    const dots = MapPins.dots(counts, sight(20));
    expect(dots.map((d) => [d.country, d.pins.map((p) => p.key), d.pictures])).toEqual([
      [true, ["NO"], 3],
      [true, ["DK"], 1],
    ]);
  });

  it("and the towns of a country that is bigger than the view", () => {
    const dots = MapPins.dots(counts, sight(50)); // Norway is 1350 pixels wide, Denmark 250
    expect(dots.map((d) => [d.country, d.pins[0]!.key, d.pictures])).toEqual([
      [true, "DK", 1],
      [false, "NO/Oslo", 1],
      [false, "NO/Bergen", 1],
    ]);
  });

  it("makes circles that are too close one, a town never with a country", () => {
    const dots = MapPins.dots(counts, sight(1));
    expect(dots).toHaveLength(1);
    expect(dots[0]).toMatchObject({ country: true, pictures: 4 });
    expect(dots[0]!.pins.map((p) => p.key)).toEqual(["NO", "DK"]);
  });

  it("draws a country with no point in its middle, and one with no outline not at all", () => {
    const only = MapPins.of([{ location: "DK" }, { location: "SE" }], []);
    expect(MapPins.dots(only, sight(20)).map((d) => [d.pins[0]!.key, d.point])).toEqual([["DK", { lat: 56.5, lon: 10.5 }]]);
  });

  it("marks what is ticked, and shows the towns of a country with a town ticked, however small it is on the screen", () => {
    const marked = (keys: string[], scale = 20) => MapPins.dots(counts, sight(scale), keys).map((d) => [d.pins[0]!.key, d.chosen]);
    expect(marked(["NO"])).toEqual([["NO", true], ["DK", false]]);
    expect(marked(["NO/Bergen"])).toEqual([["DK", false], ["NO/Oslo", false], ["NO/Bergen", true]]);
    expect(marked(["NO/Oslo/Karl Johans gate"])).toContainEqual(["NO/Oslo", true]);
    // a ticked one is not put together with one that is not
    expect(marked(["NO/Bergen"], 1).map(([key]) => key)).toEqual(["DK", "NO/Oslo", "NO/Bergen"]);
  });

  it("looks where what is ticked is: a country whole, a town with room round it", () => {
    const box = sight(1).box;
    expect(MapPins.frame(counts, ["NO"], box)).toEqual({ lon: 17.5, lat: 64.5, width: expect.closeTo(35.1) });
    expect(MapPins.frame(counts, ["NO/Oslo"], box)).toEqual({ lon: expect.closeTo(10.7), lat: expect.closeTo(59.9), width: 3 });
    expect(MapPins.frame(counts, ["NO/Oslo", "NO/Bergen"], box)!.width).toBeCloseTo((10.7 - 5.3 + 0.4) * 1.3);
    expect(MapPins.frame(counts, ["NO/Voss", "150"], box)).toBeUndefined();
    expect(MapPins.frame(counts, [], box)).toBeUndefined();
  });

  it("takes the box of the biggest part of a country", () => {
    const map = { countries: [{ c: "FR", r: [[0, 40, 8, 40, 8, 50, 0, 50], [-54, 2, -52, 2, -52, 5]] }] };
    expect(WorldMap.box(map, "FR")).toEqual({ west: 0, south: 40, east: 8, north: 50 });
    expect(WorldMap.box(map, "NO")).toBeUndefined();
  });
});

describe("showing what a circle stands for", () => {
  const filter = { ...JigsawFilters.empty(), categories: ["nature"], locations: ["IT", "NO/Bergen"] };

  it("puts its place in the place of what was chosen of where from, and keeps the rest", () => {
    expect(JigsawFilters.atPin(filter, { key: "NO/Oslo", pictures: 1, packages: 0 })).toMatchObject({ categories: ["nature"], locations: ["NO/Oslo"], around: undefined });
    expect(JigsawFilters.atPin({ ...filter, around: { point: { lat: 1, lon: 2 }, km: 100 } }, { key: "NO", pictures: 1, packages: 0 })).toMatchObject({ locations: ["NO"], around: undefined });
  });

  it("searches a small circle round a point that has no name", () => {
    expect(JigsawFilters.atPin(filter, { key: "NO", near: true, point: { lat: 70.040012, lon: 25 }, pictures: 1, packages: 0 })).toMatchObject({ locations: [], around: { point: { lat: 70.04, lon: 25 }, km: 25 } });
  });
});
