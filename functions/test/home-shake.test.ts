import { describe, expect, it } from "vitest";
import { HomeShake, JigsawSearch, JigsawSummary } from "../src/models";

// The shake of the home page (`HomeShake`): each picture is ordered as if it was made 3 to 14 days earlier, a different number for each, by a seed. The same seed always gives the same order.

const DAY = 24 * 60 * 60 * 1000;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `picture-${i}`);

describe("how far a picture is moved", () => {
  it("is nothing without a seed", () => {
    expect(HomeShake.shift("a", undefined)).toBe(0);
    expect(HomeShake.time(5000, "a", undefined)).toBe(5000);
  });

  it("is from 3 to 14 days with a seed, whatever the picture", () => {
    for (const seed of [1, 2, 99, 2147483647]) {
      for (const id of ids(400)) {
        const shift = HomeShake.shift(id, seed);
        expect(shift).toBeGreaterThanOrEqual(HomeShake.MIN_DAYS * DAY);
        expect(shift).toBeLessThanOrEqual(HomeShake.MAX_DAYS * DAY);
      }
    }
  });

  it("is the same for the same picture and seed, and another for another seed", () => {
    expect(HomeShake.shift("a", 5)).toBe(HomeShake.shift("a", 5));
    const other = ids(50).filter((id) => HomeShake.shift(id, 5) !== HomeShake.shift(id, 6));
    expect(other.length).toBeGreaterThan(45);
  });

  it("is spread over all of the 3 to 14 days (not bunched at one end)", () => {
    const units = ids(2000).map((id) => HomeShake.unit(id, 31337));
    const mean = units.reduce((sum, u) => sum + u, 0) / units.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
    expect(Math.min(...units)).toBeLessThan(0.02);
    expect(Math.max(...units)).toBeGreaterThan(0.98);
    for (const u of units) expect(u >= 0 && u < 1).toBe(true);
  });
});

describe("a seed", () => {
  it("is a whole number from 1 up to the highest, and nothing else", () => {
    for (const ok of [1, 7, 2147483647]) expect(HomeShake.isSeed(ok)).toBe(true);
    for (const wrong of [0, -1, 1.5, 2147483648, NaN, "7", undefined, null]) expect(HomeShake.isSeed(wrong)).toBe(false);
  });

  it("is made inside that range", () => {
    expect(HomeShake.newSeed(() => 0)).toBe(1);
    expect(HomeShake.isSeed(HomeShake.newSeed(() => 0.9999999))).toBe(true);
    expect(HomeShake.isSeed(HomeShake.newSeed())).toBe(true);
  });

  it("is asked for in an address, and a wrong one is refused", () => {
    expect(JigsawSearch.parse({ seed: "12345" })).toMatchObject({ query: { seed: 12345 } });
    expect("seed" in (JigsawSearch.parse({}) as { query: object }).query).toBe(false);
    for (const wrong of ["0", "abc", "2147483648", "1.5"]) expect(JigsawSearch.parse({ seed: wrong })).toHaveProperty("error");
  });
});

describe("the order of the pictures", () => {
  const picture = (id: string, createdAt: number) => ({ id, name: id, createdAt }) as JigsawSummary;
  const query = (seed?: number) => ({ ...(JigsawSearch.parse({ limit: "100", ...(seed ? { seed: String(seed) } : {}) }) as { query: never }).query });
  const order = (items: JigsawSummary[], seed?: number, first: (j: JigsawSummary) => number = () => 0) =>
    JigsawSearch.page(items, query(seed), first, (j) => HomeShake.time(j.createdAt, j.id, seed)).items.map((j) => j.id);

  it("is the newest first when there is no seed", () => {
    const items = [picture("old", 10 * DAY), picture("new", 90 * DAY), picture("mid", 50 * DAY)];
    expect(order(items)).toEqual(["new", "mid", "old"]);
  });

  it("lets pictures made within eleven days of each other change places, with some seed", () => {
    const items = ids(8).map((id, i) => picture(id, 100 * DAY - i * DAY));
    const plain = order(items);
    const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => order(items, seed).join(" ")));
    expect(seen.size).toBeGreaterThan(4);
    expect(seen.has(plain.join(" "))).toBe(false);
  });

  it("never lets a picture made more than eleven days before another come first", () => {
    const items = ids(30).flatMap((id, i) => [picture(`${id}-new`, 365 * DAY - i), picture(`${id}-old`, 365 * DAY - 12 * DAY - i)]);
    for (const seed of [1, 2, 3, 4, 5]) {
      const found = order(items, seed);
      const lastNew = found.map((id) => id.endsWith("-new")).lastIndexOf(true);
      const firstOld = found.findIndex((id) => id.endsWith("-old"));
      expect(lastNew).toBeLessThan(firstOld);
    }
  });

  it("keeps the class first: a picture of the better class is before every picture of the next, however they are shaken", () => {
    const items = ids(20).map((id, i) => picture(id, 100 * DAY - i * DAY));
    const rank = (j: JigsawSummary) => (Number(j.id.split("-")[1]) % 2 === 0 ? 0 : 1);
    for (const seed of [1, 2, 3]) {
      const found = order(items, seed, rank);
      const ranks = found.map((id) => rank({ id } as JigsawSummary));
      expect(ranks).toEqual([...ranks].sort());
    }
  });

  it("is the same for the same seed", () => {
    const items = ids(15).map((id, i) => picture(id, 100 * DAY - i * DAY));
    expect(order(items, 42)).toEqual(order(items, 42));
  });
});
