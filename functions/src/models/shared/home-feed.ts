// **The rules of the home page**: the pictures a search found, with the other tiles (information, offers, packages) among them. Which tiles a filter lets through is said by each tile (`matchesFilter`); the order and
// the places are said here. **The service decides it all** (`FeedEngine`) and sends the page ready to be drawn; the app only draws it.

import type { FeedItem, PackageItem } from './feed-item';
import { JigsawFacets, JigsawIndex, JigsawQuery, NO_OWNER } from './jigsaw-search';

/** What the one order of the home page looks at, of a picture and of a package. */
export interface Placed {
  /** the class: 0 is A, so it comes first (`Grades.rank`) */
  rank: number;
  /** when it was made */
  createdAt: number;
}

/** One tile of a page of the home page: a picture, or another tile that comes after this many pictures. */
export type HomeEntry<P> = { picture: P } | { tile: FeedItem; at: number };

/** Which pictures a page holds, of all that were found. */
export interface HomeSlice {
  /** how many pictures come before this page */
  from: number;
  /** all the pictures that were found, not only those of this page: the places of the packages are counted among them */
  all: readonly Placed[];
}

export class HomeFeed {
  /** how many rounds a picture needs for the star with their number on its tile: a picture played once says nothing yet */
  static readonly ROUNDS_MARKED = 2;

  /** the number of rounds the star of a tile shows, or none when the picture has too few (`rounds` of the summary) */
  static roundsMark(rounds: number): number | undefined {
    return rounds >= HomeFeed.ROUNDS_MARKED ? rounds : undefined;
  }

  /**
   * **Whether the home page lists this picture itself.** A picture of a package the person has added (`got`) is listed among the others, in the same order as they. One of a package the person made (`made`)
   * is not: the package's own tile stands for all of them, or their list would be full of them. Under Favorites and Solved, which are what the person ticked or did themself, it is listed whoever made the
   * package. (Whether the person may use it at all is `BoughtPackages.mayUse`.)
   */
  static lists(picture: { packageId?: string }, only: Pick<JigsawQuery, 'favorites' | 'solved' | 'starred'>, got: ReadonlySet<string>, made: ReadonlySet<string>): boolean {
    const id = picture.packageId;
    return !id || !!only.favorites || !!only.solved || !!only.starred || (got.has(id) && !made.has(id));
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

  /** **The one order of the home page**, for pictures and packages alike: by class (A first), and the newest first within a class. */
  static order(a: Placed, b: Placed): number {
    return a.rank - b.rank || b.createdAt - a.createdAt;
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

  /**
   * **Where the packages go**: each once, at its place in the one order among the pictures (with the same class and time, after the picture). **Never two packages next to each other**: one that would follow
   * another comes after one more picture, and those that would be left together after the last picture move up among the last ones. Only where there are too few pictures to part them are packages together
   * (all of them when only packages are asked for).
   */
  static packages(tiles: readonly FeedItem[], pictures: readonly Placed[]): { tile: FeedItem; at: number }[] {
    const sorted = tiles.filter((tile): tile is PackageItem => tile.kind === 'package').sort((a, b) => HomeFeed.order(a, b) || (a.id < b.id ? -1 : 1));
    const total = pictures.length;
    let before = -1; // how many pictures come before the package before this one
    return sorted.map((tile, i) => {
      const own = pictures.filter((picture) => HomeFeed.order(picture, tile) <= 0).length;
      const parted = Math.max(own, before + 1); // a picture after the package before it
      const roomAfter = total - (sorted.length - 1 - i); // and one before each package that comes after it
      before = Math.max(Math.min(parted, roomAfter), Math.min(i, total));
      return { tile, at: before };
    });
  }

  /**
   * **One page of the home page**: these pictures, with the tiles whose place is among them. A tile that comes after `at` pictures is on the page that holds the picture before it, so **a page that is read later
   * never moves what is there**. The first page also has what comes before any picture, and the last page what would come after the last one. `tiles` are the ones the filter let through.
   */
  static page<P>(pictures: readonly P[], slice: HomeSlice, tiles: readonly FeedItem[]): HomeEntry<P>[] {
    const { from, all } = slice;
    const total = all.length;
    const end = from + pictures.length;
    const first = from === 0;
    const last = end >= total;
    const placed = [...HomeFeed.fixed(tiles).map((p) => ({ ...p, at: last ? Math.min(p.at, total) : p.at })), ...HomeFeed.packages(tiles, all)]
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
