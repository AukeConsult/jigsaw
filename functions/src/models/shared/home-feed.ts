// **The rules of the home page**: the pictures a search found, with the other tiles (information, offers, packages) among them. Which tiles a filter lets through is said by each tile (`matchesFilter`); where they go is said
// here. **The service decides it all** (`FeedEngine`) and sends the page ready to be drawn; the app only draws it.

import type { FeedItem, PackageItem } from './feed-item';
import { JigsawFacets, JigsawIndex, JigsawQuery, NO_OWNER } from './jigsaw-search';

/** **How the home page is mixed**, in one place (plain data, so it can later be read from the database). */
export interface FeedRecipe {
  /** one package in each group of this many pictures: at a place in the group that is chosen at random, so one for this many on average */
  picturesPerPackage: number;
}

export const FEED_RECIPE: FeedRecipe = { picturesPerPackage: 4 };

/** One tile of a page of the home page: a picture, or another tile that comes after this many pictures. */
export type HomeEntry<P> = { picture: P } | { tile: FeedItem; at: number };

/** Which pictures a page holds, of all that were found. */
export interface HomeSlice {
  /** how many pictures come before this page */
  from: number;
  /** how many pictures there are in all */
  total: number;
}

export class HomeFeed {
  /**
   * **Whether the home page lists this picture itself.** A picture of a package the person has added (`got`) is listed among the others, in the same order as they. One of a package the person made (`made`)
   * is not: the package's own tile stands for all of them, or their list would be full of them. Under My favorites and Solved, which are what the person ticked or did themself, it is listed whoever made the
   * package. (Whether the person may use it at all is `BoughtPackages.mayUse`.)
   */
  static lists(picture: { packageId?: string }, only: Pick<JigsawQuery, 'favorites' | 'solved'>, got: ReadonlySet<string>, made: ReadonlySet<string>): boolean {
    const id = picture.packageId;
    return !id || !!only.favorites || !!only.solved || (got.has(id) && !made.has(id));
  }

  /**
   * **The counts of the filter with the packages in them**: the counts of the pictures, and each package that the choices let through counted where it is found (in its categories, among the public and the
   * package ones, and with who published it; it has no size and no difficulty). A publisher with packages only is among the publishers too, with no name here (the page says it by the account). `packages`
   * says how many packages match everything that is chosen; `total` stays the pictures.
   */
  static counted(facets: JigsawFacets, packages: readonly PackageItem[], query: JigsawQuery): JigsawFacets {
    const through = (without: Partial<JigsawQuery>) => packages.filter((p) => p.matchesFilter({ ...query, ...without }));
    const categories = { ...facets.categories };
    for (const p of through({ categories: undefined })) for (const tag of JigsawIndex.tagsOf(p.categories)) categories[tag] = (categories[tag] ?? 0) + 1;
    const visibilities = { ...facets.visibilities };
    const seen = through({ visibilities: undefined }).length;
    if (seen) for (const choice of ['public', 'package']) visibilities[choice] = (visibilities[choice] ?? 0) + seen;
    const owners = facets.owners.map((owner) => ({ ...owner }));
    for (const p of through({ owners: undefined })) {
      const id = p.data.ownerUid ?? NO_OWNER;
      const known = owners.find((owner) => owner.id === id);
      if (known) known.count++;
      else owners.push({ id, name: '', count: 1 });
    }
    return { ...facets, categories, visibilities, owners, packages: through({}).length };
  }

  /** A number that looks random and is always the same for the same seed and key: so a visit has an order of its own, and a page read later agrees with the one read before. */
  static pick(seed: number, key: string): number {
    let hash = (seed ^ 0x9e3779b9) >>> 0;
    for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x5bd1e995) >>> 0;
    hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d) >>> 0;
    return (hash ^ (hash >>> 16)) >>> 0;
  }

  /**
   * **Where the information and the offers go**: each once, after as many pictures as its place says (its own `slot`, or what its kind says, `defaultSlot`, numbered by priority among its kind). With the same place,
   * the higher priority first, then by id.
   */
  static fixed(tiles: readonly FeedItem[]): { tile: FeedItem; at: number }[] {
    const seen = new Map<string, number>();
    return tiles
      .filter((tile) => tile.kind !== 'package')
      .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1))
      .map((tile) => {
        const order = seen.get(tile.kind) ?? 0;
        seen.set(tile.kind, order + 1);
        return { tile, at: tile.slot ?? tile.defaultSlot(order) };
      })
      .sort((a, b) => a.at - b.at || b.tile.priority - a.tile.priority || (a.tile.id < b.tile.id ? -1 : 1));
  }

  /** **The packages take turns**: by class (A first), then the higher priority first, those of one class and priority in an order of this visit. */
  static turns(tiles: readonly FeedItem[], seed: number): FeedItem[] {
    return tiles.filter((tile) => tile.kind === 'package').sort((a, b) => a.rank - b.rank || b.priority - a.priority || HomeFeed.pick(seed, a.id) - HomeFeed.pick(seed, b.id) || (a.id < b.id ? -1 : 1));
  }

  /**
   * **Where the packages go**: one in each full group of `picturesPerPackage` pictures, after the first, second ... or last picture of the group, chosen for the group by the seed. They take turns and start over when
   * all have had one, so a few packages come again and again. With fewer pictures than one group in all, one package comes after them. **With no picture at all (only packages are asked for, say) every package is there**. `upTo`: only the groups that start before this many pictures.
   * **The person's own packages (`mine`: the ones they made) are always there**, since their pictures are not listed: one that no group had comes after the last picture.
   */
  static packages(tiles: readonly FeedItem[], total: number, seed: number, upTo: number, recipe: FeedRecipe = FEED_RECIPE, mine: ReadonlySet<string> = new Set()): { tile: FeedItem; at: number }[] {
    const turns = HomeFeed.turns(tiles, seed);
    if (!turns.length) return [];
    if (total === 0) return turns.map((tile) => ({ tile, at: 0 }));
    const size = recipe.picturesPerPackage;
    const out: { tile: FeedItem; at: number }[] = [];
    if (total < size) out.push({ tile: turns[0], at: total });
    for (let group = 0; group * size < upTo && (group + 1) * size <= total; group++) {
      out.push({ tile: turns[group % turns.length], at: group * size + 1 + (HomeFeed.pick(seed, `group:${group}`) % size) });
    }
    if (upTo >= total) {
      const had = new Set(turns.slice(0, Math.max(1, Math.floor(total / size))).map((tile) => tile.id)); // the ones a group (or the one place after a few pictures) had
      for (const tile of turns) if (mine.has(tile.id) && !had.has(tile.id)) out.push({ tile, at: total });
    }
    return out;
  }

  /**
   * **One page of the home page**: these pictures, with the tiles whose place is among them. A tile that comes after `at` pictures is on the page that holds the picture before it, so **a page that is read later
   * never moves what is there**. The first page also has what comes before any picture, and the last page what would come after the last one (information and offers; a package only as `packages` says).
   * `tiles` are the ones the filter let through, `mine` the ids of the packages the person made.
   */
  static page<P>(pictures: readonly P[], slice: HomeSlice, tiles: readonly FeedItem[], seed: number, recipe: FeedRecipe = FEED_RECIPE, mine: ReadonlySet<string> = new Set()): HomeEntry<P>[] {
    const { from, total } = slice;
    const end = from + pictures.length;
    const first = from === 0;
    const last = end >= total;
    const placed = [...HomeFeed.fixed(tiles).map((p) => ({ ...p, at: last ? Math.min(p.at, total) : p.at })), ...HomeFeed.packages(tiles, total, seed, end, recipe, mine)]
      .filter(({ at }) => (at > from || (first && at === 0)) && at <= end)
      .sort((a, b) => a.at - b.at); // (the sort keeps the order the two lists have among themselves: information and offers before a package)
    const out: HomeEntry<P>[] = [];
    let next = 0; // the next picture of the page to put
    for (const { tile, at } of placed) {
      while (from + next < at && next < pictures.length) out.push({ picture: pictures[next++] });
      out.push({ tile, at });
    }
    while (next < pictures.length) out.push({ picture: pictures[next++] });
    return out;
  }
}
