// **A little unpredictability in the order of the home page.** The order is by class and the newest first (`HomeFeed.order`); with a seed each picture and package is treated as made some days earlier than it was, a
// different number of days for each, so those made close in time change places and the page is not the same every time it is opened. **The same seed always gives the same order**, so the pages of one opening of the
// home page agree with each other (a page read later never moves or repeats anything), and the app asks with one seed for as long as the page is open. No seed is the order as it was: the newest first.

const DAY = 24 * 60 * 60 * 1000;

export class HomeShake {
  /** the highest seed: a whole number, so it can be written in an address */
  static readonly SEED_MAX = 2147483647;

  /** how many days earlier a picture is taken to be made: at least this many … */
  static readonly MIN_DAYS = 3;
  /** … and at most this many, so two pictures made within the difference of them (11 days) can change places, and none made further apart do */
  static readonly MAX_DAYS = 14;

  /** A new seed, for one opening of the home page. */
  static newSeed(random: () => number = Math.random): number {
    return 1 + Math.floor(random() * (HomeShake.SEED_MAX - 1));
  }

  /** Whether this is a seed (a whole number from 1). */
  static isSeed(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= HomeShake.SEED_MAX;
  }

  /** A number from 0 up to but not including 1, the same for the same id and seed, and quite another for another (a hash of the two). */
  static unit(id: string, seed: number): number {
    let h = 2166136261;
    for (const letter of `${seed}:${id}`) {
      h ^= letter.codePointAt(0)!;
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15;
    h = Math.imul(h, 2246822507);
    h ^= h >>> 13;
    h = Math.imul(h, 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  /** How many milliseconds earlier the picture or package is taken to be made: from `MIN_DAYS` to `MAX_DAYS` days, none when there is no seed. */
  static shift(id: string, seed: number | undefined): number {
    if (seed === undefined) return 0;
    return Math.round((HomeShake.MIN_DAYS + HomeShake.unit(id, seed) * (HomeShake.MAX_DAYS - HomeShake.MIN_DAYS)) * DAY);
  }

  /** The time the home page orders a picture or a package by: when it was made, less the shift. (What is shown on the tile is still when it was made.) */
  static time(createdAt: number, id: string, seed: number | undefined): number {
    return createdAt - HomeShake.shift(id, seed);
  }
}
