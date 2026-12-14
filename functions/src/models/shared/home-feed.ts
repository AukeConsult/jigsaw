import { JigsawVisibilities } from './jigsaw-settings';
import { Followed, Follows } from './follow';
// **The rules of the home page**: the pictures a search found, with the other tiles (information, offers, packages) among them. Which tiles a filter lets through is said by each tile (`matchesFilter`); the order and
// the places are said here. **The service decides it all** (`FeedEngine`) and sends the page ready to be drawn; the app only draws it.

import type { FeedItem, PackageItem } from './feed-item';
import { HomeShake } from './home-shake';
import { JigsawFacets, JigsawIndex, JigsawSearch, JigsawQuery, NO_OWNER } from './jigsaw-search';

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
  /** all the pictures that were found, not only those of this page: the places of the packages are counted among them (each with the time it is ordered by, shaken by the seed when there is one) */
  all: readonly Placed[];
  /** the seed the order is shaken by (`HomeShake`): the packages are shaken by it as the pictures are */
  seed?: number;
  /** the packages that are placed as class A, whatever their class: those of the accounts the person follows */
  ahead?: ReadonlySet<string>;
}

export class HomeFeed {
  /** how many rounds a picture needs for the star with their number on its tile: a picture played once says nothing yet */
  static readonly ROUNDS_MARKED = 2;

  /** the number of rounds the star of a tile shows, or none when the picture has too few (`rounds` of the summary) */
  static roundsMark(rounds: number): number | undefined {
    return rounds >= HomeFeed.ROUNDS_MARKED ? rounds : undefined;
  }

  /** the word Play is written over a picture of the home page (and Take challenge on a game's picture in a list of games, `RoundList`), and the next one is this many pictures further on at least … */
  static readonly PLAY_MIN = 2;
  /** … and this many at most: the gaps are 2, 3 or 4 pictures, one by one by chance (the seed, `HomeShake`) */
  static readonly PLAY_MAX = 4;

  /**
   * The places (counted from 0, among the pictures only: the other tiles are not counted) of the first `count` pictures of the list that have the word Play written over them. Each is `PLAY_MIN` to `PLAY_MAX`
   * pictures after the one before it (the first, that far from the start), and how far is by chance, **always the same for the same seed**: a place never depends on how many pictures have been read, so
   * a page that is read later adds marks and never moves one. Without a seed it is every third picture.
   */
  static playPlaces(count: number, seed?: number): number[] {
    const places: number[] = [];
    let at = -1;
    for (let n = 0; ; n++) {
      const spread = HomeFeed.PLAY_MAX - HomeFeed.PLAY_MIN + 1;
      at += seed === undefined ? 3 : HomeFeed.PLAY_MIN + Math.floor(HomeShake.unit(`play:${n}`, seed) * spread);
      if (at >= count) return places;
      places.push(at);
    }
  }

  /**
   * **Whether the home page lists this picture itself.** A picture of a package the person has added (`got`) is listed among the others, in the same order as they. One of a package the person made (`made`)
   * is not: the package's own tile stands for all of them, or their list would be full of them. Under Favorites and Solved, which are what the person ticked or did themself, everything is listed, whoever made
   * the package and also what is owner public. **What a follow reaches is listed too, also when it is owner public** (`followed`, `Follows.reaches`). (Whether the person may use it at all is `BoughtPackages.mayUse`.)
   */
  static lists(picture: { id?: string; ownerUid?: string; packageId?: string; visibility?: string }, only: Pick<JigsawQuery, 'favorites' | 'solved' | 'starred'>, got: ReadonlySet<string>, made: ReadonlySet<string>, followed: Followed = Follows.NOTHING): boolean {
    if (only.favorites || only.solved) return true;
    const id = picture.packageId;
    // on its own only a public one is on the front page (**an owner public one is not**); one of a package the person has added is, whichever of the two it is
    if (!id) return JigsawVisibilities.onFrontPage(picture.visibility) || Follows.reaches(followed, picture);
    return !!only.starred || (got.has(id) && !made.has(id));
  }

  /**
   * **The counts of the filter with the packages in them**: the counts of the pictures, and each package that the choices let through counted where it is found (in its categories, under the kind Package, and with who
   * published it; it has no size and no difficulty). A publisher with packages only is among the publishers too, with no name here (the page says it by the account). `packages` says how many packages match everything
   * that is chosen; `total` stays the pictures.
   */
  static counted(facets: JigsawFacets, packages: readonly PackageItem[], query: JigsawQuery, followed: ReadonlySet<string> = new Set()): JigsawFacets {
    const through = (without: Partial<JigsawQuery>) => packages.filter((p) => p.matchesFilter({ ...query, ...without }, followed.has(p.id)));
    const categories = { ...facets.categories };
    for (const p of through({ categories: undefined })) for (const tag of JigsawIndex.tagsOf(p.categories)) categories[tag] = (categories[tag] ?? 0) + 1;
    const anywhere = through({ locations: undefined, around: undefined }).map((p) => p.places);
    const locations = JigsawSearch.locationCounts(anywhere, { ...facets.locations });
    const unplaced = query.around ? JigsawSearch.unplacedCounts(anywhere, { ...facets.unplaced }) : undefined;
    const kinds = { ...facets.kinds };
    const seen = through({ kinds: undefined }).length;
    if (seen) kinds['package'] = (kinds['package'] ?? 0) + seen;
    const owners = facets.owners.map((owner) => ({ ...owner }));
    for (const p of through({ owners: undefined })) {
      const id = p.data.ownerUid ?? NO_OWNER;
      const known = owners.find((owner) => owner.id === id);
      if (known) known.count++;
      else owners.push({ id, name: '', count: 1 });
    }
    return { ...facets, categories, locations, ...(unplaced ? { unplaced } : {}), kinds, owners, packages: through({}).length };
  }

  /** **The one order of the home page**, for pictures and packages alike: by class (A first), and the newest first within a class. */
  static order(a: Placed, b: Placed): number {
    return a.rank - b.rank || b.createdAt - a.createdAt;
  }

  /**
   * **Where the information and the offers go**: each once, after as many pictures as its place says (its own `slot`, or what its kind says, `defaultSlot`, numbered by class among its kind). With the same place,
   * the better class first (A, then B, then C), then by id.
   */
  static fixed(tiles: readonly FeedItem[]): { tile: FeedItem; at: number }[] {
    const seen = new Map<string, number>();
    return tiles
      .filter((tile) => tile.kind !== 'package')
      .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1))
      .map((tile) => {
        const order = seen.get(tile.kind) ?? 0;
        seen.set(tile.kind, order + 1);
        return { tile, at: tile.slot ?? tile.defaultSlot(order) };
      })
      .sort((a, b) => a.at - b.at || a.tile.rank - b.tile.rank || (a.tile.id < b.tile.id ? -1 : 1));
  }

  /**
   * **Where the packages go**: each once, at its place in the one order among the pictures (with the same class and time, after the picture). **Never two packages next to each other**: one that would follow
   * another comes after one more picture, and those that would be left together after the last picture move up among the last ones. Only where there are too few pictures to part them are packages together
   * (all of them when only packages are asked for).
   */
  static packages(tiles: readonly FeedItem[], pictures: readonly Placed[], seed?: number, ahead?: ReadonlySet<string>): { tile: FeedItem; at: number }[] {
    // a package is shaken as a picture is (`HomeShake`), so it stays among the pictures made at about the same time
    const shaken = (tile: PackageItem): Placed => ({ rank: ahead?.has(tile.id) ? 0 : tile.rank, createdAt: HomeShake.time(tile.createdAt, tile.id, seed) });
    const sorted = tiles
      .filter((tile): tile is PackageItem => tile.kind === 'package')
      .map((tile) => ({ tile, place: shaken(tile) }))
      .sort((a, b) => HomeFeed.order(a.place, b.place) || (a.tile.id < b.tile.id ? -1 : 1));
    const total = pictures.length;
    let before = -1; // how many pictures come before the package before this one
    return sorted.map(({ tile, place }, i) => {
      const own = pictures.filter((picture) => HomeFeed.order(picture, place) <= 0).length;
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
    const placed = [...HomeFeed.fixed(tiles).map((p) => ({ ...p, at: last ? Math.min(p.at, total) : p.at })), ...HomeFeed.packages(tiles, all, slice.seed, slice.ahead)]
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
