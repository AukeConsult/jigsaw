import { MapCounts } from './map-pins';
import { JigsawCategories } from './category';
import { Around, Located, Locations, SEARCH_MAX_LOCATIONS } from './location';
import { JigsawTexts } from './jigsaw-texts';
import { JigsawMotives, MotiveLevel } from './motive';
import { pieceGrid } from './jigsaw';
import { JigsawSettings, JigsawSpec } from './jigsaw-settings';
import { FILTER_KINDS, FilterKind, JigsawKinds } from './jigsaw-kind';
import { HomeShake } from './home-shake';
import { JigsawLanguages } from './language';

// Looking for jigsaws: the summary a list needs, what is worked out from a jigsaw to match it, and the search itself (what matches, the counts, the order and the pages). The jigsaws
// are read from Firestore as the newest ones (see `functions/src/jigsaw/jigsaw-search.ts`), and everything here is done on those summaries.

/** The difficulties, as the snap range they stand for (a percent of the grid): the same as the Hard, Medium and Easy of the pages. */
export const DIFFICULTIES = [
  { key: 'hard', percent: 10 },
  { key: 'medium', percent: 25 },
  { key: 'easy', percent: 40 },
] as const;
export type Difficulty = (typeof DIFFICULTIES)[number]['key'];

/** The sizes of a jigsaw in pieces: up to this many pieces is that size. */
export const SIZE_CLASSES = [
  { key: 'small', upTo: 48 },
  { key: 'medium', upTo: 150 },
  { key: 'large', upTo: 352 },
  { key: 'huge', upTo: Number.POSITIVE_INFINITY },
] as const;
export type SizeClass = (typeof SIZE_CLASSES)[number]['key'];

/** The jigsaws a search and the counts read: the newest this many (a jigsaw is one Firestore read whatever fields are asked for). */
export const SEARCH_MAX_READ = 500;
/** How many jigsaws a page of the result has when it is not said, and the most it can have. */
export const SEARCH_PAGE = 36;
export const SEARCH_PAGE_MAX = 100;
/** What stands for "no owner" among the owners (a jigsaw from before owners has none): not a user id, so no user can have it. */
export const NO_OWNER = '~none';
/** The packages somebody has added, when there are none (a visitor, or a search that does not know who asks): no picture is From my packages. */
const NO_PACKAGES: ReadonlySet<string> = new Set();
/** The most owners one search can ask for. */
export const SEARCH_MAX_OWNERS = 10;
/** The longest free text a search takes. */
export const SEARCH_MAX_TEXT = 60;
/** The most categories (and sub-categories) one search can ask for. */
export const SEARCH_MAX_CATEGORIES = 6;

/** What is worked out from a jigsaw to match it by (`JigsawIndex.of`): nothing of it is kept in the document. */
export interface JigsawIndexFields {
  /** the categories and the categories of the sub-categories it is in (`nature` and `nature/forest`); none when it is in none */
  tags?: string[];
  /** the motive difficulty of the jigsaw (none when nobody has said it) */
  motive?: MotiveLevel;
}

/** The part of a jigsaw a list needs: everything but the pieces and the picture's details. It is all a search reads (`SUMMARY_FIELDS`). */
export type JigsawSummary = Pick<JigsawSpec, 'id' | 'name' | 'author' | 'description' | 'language' | 'translations' | 'ownerUid' | 'kind' | 'visibility' | 'timed' | 'packageId' | 'pictureAt' | 'categories' | 'location' | 'place' | 'spot' | 'point' | 'grade' | 'motive' | 'width' | 'height' | 'gridSize' | 'snapPercent' | 'createdAt'> & {
  /** how many rounds have been played of it (`HomeFeed.roundsMark`): given by the home page only, and only when there are enough for its star; never stored */
  rounds?: number;
};

/** The fields of a document a search reads (not `placed`, the biggest). */
export const SUMMARY_FIELDS = ['name', 'author', 'description', 'language', 'translations', 'ownerUid', 'kind', 'visibility', 'timed', 'packageId', 'pictureAt', 'categories', 'location', 'place', 'spot', 'point', 'grade', 'motive', 'width', 'height', 'gridSize', 'snapPercent', 'createdAt'] as const;

/** What is worked out from a jigsaw to match it by. */
export class JigsawIndex {
  /** The difficulty of a snap range: the nearest of the levels (a jigsaw that says nothing has the default). */
  static levelOf(snapPercent: number | undefined): Difficulty {
    const percent = snapPercent ?? JigsawSettings.DEFAULT_SNAP_PERCENT;
    return DIFFICULTIES.reduce((best, d) => (Math.abs(d.percent - percent) < Math.abs(best.percent - percent) ? d : best)).key;
  }

  /** The size class of a number of pieces. */
  static sizeClassOf(pieces: number): SizeClass {
    return SIZE_CLASSES.find((s) => pieces <= s.upTo)!.key;
  }

  /** The sizes a jigsaw is found by: its own, or every size for a picture (it is cut in each round, so it can be played at any). */
  static sizeClassesOf(jigsaw: Pick<JigsawSummary, 'kind' | 'width' | 'height' | 'gridSize'>): SizeClass[] {
    return JigsawKinds.isPicture(jigsaw) ? SIZE_CLASSES.map((s) => s.key) : [JigsawIndex.sizeClassOf(JigsawIndex.piecesOf(jigsaw))];
  }

  /** The difficulties a jigsaw is found by: its own, or every difficulty for a picture (each round chooses). */
  static levelsOf(jigsaw: Pick<JigsawSummary, 'kind' | 'snapPercent'>): Difficulty[] {
    return JigsawKinds.isPicture(jigsaw) ? DIFFICULTIES.map((d) => d.key) : [JigsawIndex.levelOf(jigsaw.snapPercent)];
  }

  /** The tags of these categories: each, and the category of each sub-category. */
  static tagsOf(categories: readonly string[] | undefined): string[] {
    const tags = new Set<string>();
    for (const key of JigsawCategories.stored(categories)) {
      const parent = JigsawCategories.of(key)?.parent;
      if (parent) tags.add(parent);
      tags.add(key);
    }
    return [...tags];
  }

  /** How many pieces the jigsaw is cut into. */
  static piecesOf(jigsaw: Pick<JigsawSpec, 'width' | 'height' | 'gridSize'>): number {
    const grid = pieceGrid(jigsaw.width, jigsaw.height, jigsaw.gridSize);
    return grid.columns * grid.rows;
  }

  /** What a jigsaw is matched by (its size and difficulty are not here: a picture has every one, see `sizeClassesOf` and `levelsOf`). */
  static of(jigsaw: Pick<JigsawSpec, 'categories'> & { motive?: MotiveLevel }): JigsawIndexFields {
    const tags = JigsawIndex.tagsOf(jigsaw.categories);
    return { ...(tags.length ? { tags } : {}), ...(jigsaw.motive ? { motive: jigsaw.motive } : {}) };
  }

  /** A summary of a stored document (only the fields a search reads are in it; a document an older version saved gets what it lacked). */
  static summaryOf(id: string, doc: Record<string, unknown>): JigsawSummary {
    const full = JigsawSettings.fromStored(id, doc as Partial<JigsawSpec>) as unknown as Record<string, unknown>;
    return Object.fromEntries(['id', ...SUMMARY_FIELDS].filter((k) => full[k] !== undefined).map((k) => [k, full[k]])) as unknown as JigsawSummary;
  }
}

export type SearchSort = 'new' | 'old' | 'name';

/** The page of the jigsaws of one user (see `JigsawSearch.mine`): the page, and how many jigsaws there are for each choice of who sees them (with the words kept). */
export interface MineAnswer {
  items: JigsawSummary[];
  total: number;
  hasMore: boolean;
  counts: { all: number; everyone: number; shared: number; owner: number; hidden: number; package: number };
}

/** what the list of the user's own pictures can be narrowed to: who sees them, or those of a package */
export type MineShown = 'everyone' | 'shared' | 'owner' | 'hidden' | 'package';

/** How many jigsaws there are for each choice a filter has, the way the person would see it with the other choices made: what to tick, and how many each tick would give. */
export interface JigsawFacets {
  /** how many jigsaws match everything that is chosen */
  total: number;
  /** how many packages match everything that is chosen: the home page shows them beside the pictures (only the counts of the home page's filter have it, see `HomeFeed.counted`) */
  packages?: number;
  /** by key: the categories and the sub-categories (a category counts the jigsaws in its sub-categories too) */
  categories: Record<string, number>;
  /** by key of a location (`Locations.key`): the countries (and the continents pictures say on their own), and the places in the countries. A country counts the pictures in its places too */
  locations: Record<string, number>;
  /** where the pictures and packages are, for the circles of the map: whatever is chosen of where they are from (only the counts of the home page's filter have it) */
  pins?: MapCounts;
  /** only when a circle is asked for: by country, how many have no point, so no circle can find them, with the rest of the filter kept */
  unplaced?: Record<string, number>;
  sizes: Record<string, number>;
  difficulties: Record<string, number>;
  /** by kind: a ready jigsaw or a picture (only the kinds that there are entries of are there); the home page's counts add the packages (`HomeFeed.counted`) */
  kinds: Record<string, number>;
  /** by level of the motive difficulty (only the levels that jigsaws have are there) */
  motives: Record<string, number>;
  /** the users who made the jigsaws, by name, each with how many; the jigsaws from before owners are one more, with `NO_OWNER` as the id and no name, last */
  owners: { id: string; name: string; count: number }[];
}

/**
 * What is asked for. Each list means "any of these"; the lists together mean "and": a jigsaw has to match every list that is there. A list that is not there (or is empty) does
 * not narrow the search.
 */
export interface JigsawQuery {
  /** categories and sub-categories (`nature`, `nature/forest`): a category is every jigsaw in it, a sub-category only those in that sub-category (at most `SEARCH_MAX_CATEGORIES`) */
  categories?: string[];
  /** where they are from: continents, countries and places (`Locations`; at most `SEARCH_MAX_LOCATIONS`; a continent finds its countries when the service has added them) */
  locations?: string[];
  /** a circle searched in (`Locations.within`): only what has a point inside it is found; a filter has this or `locations`, never both */
  around?: Around;
  sizes?: SizeClass[];
  difficulties?: Difficulty[];
  /** the kinds: ready jigsaws, pictures, packages, or any of them (a picture is cut in each round, a ready jigsaw is cut already, a package holds pictures: only its tile matches `package`) */
  kinds?: FilterKind[];
  /** levels of the motive difficulty (a jigsaw that has none is never found by it) */
  motives?: MotiveLevel[];
  /** the users (UIDs) whose jigsaws are looked for (at most `SEARCH_MAX_OWNERS`) */
  owners?: string[];
  /** words that are in the name, the author or the description of the jigsaw (in any language it has them in), in any order and in any case (a part of a word is enough); every word has to be there */
  text?: string;
  /** only the jigsaws the user who asks has ticked as favorites (the route knows them; a jigsaw is a favorite of a user, not a property of itself) */
  favorites?: true;
  /** only the jigsaws the user who asks has solved (a round of theirs is solved; the route finds them) */
  solved?: true;
  /** only the jigsaws that have been played in two rounds or more (the star of a tile, `HomeFeed.ROUNDS_MARKED`; the engine finds them) */
  starred?: true;
  /** the home page only: only what the person who asks follows (the bookmark on the top of the page; the engine knows it, `Follows.isFrom`) */
  followed?: true;
  /** the home page only: the order is shaken a little, as this seed says (`HomeShake`); the same seed gives the same order, none gives the newest first */
  seed?: number;
  /** the home page only: the words are sent only in this language (and the one they were written in): a reader needs no more, and the page asks again when the language is changed */
  language?: string;
  sort: SearchSort;
  limit: number;
  /** from 1 */
  page: number;
}

/** The search for jigsaws: what the address says, what matches, the counts, and how the result is put in order. One class, so the page and the API cannot disagree. */
export class JigsawSearch {
  // **What a jigsaw is searched by is made once**, when it is first asked for, and kept as long as the summary is (a model object never changes): a filter and its counts look at every jigsaw
  // several times, and building and lowering the words of all its languages each time was most of the work
  private static readonly indexes = new WeakMap<object, JigsawIndexFields>();
  private static readonly words = new WeakMap<object, string>();

  /** `JigsawIndex.of` of this jigsaw, worked out the first time. */
  private static indexOf(jigsaw: JigsawSummary): JigsawIndexFields {
    let index = JigsawSearch.indexes.get(jigsaw);
    if (!index) JigsawSearch.indexes.set(jigsaw, (index = JigsawIndex.of(jigsaw)));
    return index;
  }

  /** The checked query of the parameters of an address (all text; a list is written with commas), or why it is not allowed. */
  static parse(raw: Record<string, unknown>): { query: JigsawQuery } | { error: string } {
    const text = (name: string): string | undefined | { error: string } => {
      const v = raw[name];
      if (v === undefined || v === '') return undefined;
      return typeof v === 'string' ? v : { error: `${name} must be text.` };
    };
    const names = ['kinds', 'categories', 'locations', 'around', 'sizes', 'difficulties', 'motives', 'owners', 'text', 'favorites', 'solved', 'starred', 'followed', 'seed', 'language', 'sort', 'limit', 'page'] as const;
    const fields = Object.fromEntries(names.map((n) => [n, text(n)])) as Record<string, string | undefined | { error: string }>;
    for (const v of Object.values(fields)) if (v && typeof v === 'object') return v;
    const f = fields as Partial<Record<(typeof names)[number], string>>;

    /** the values of a list, once each; the reason when one is not allowed */
    const list = (v: string | undefined, name: string, allowed: (x: string) => boolean, most: number): string[] | { error: string } => {
      const values = v === undefined ? [] : [...new Set(v.split(','))];
      const wrong = values.find((x) => !allowed(x));
      if (wrong !== undefined) return { error: `"${wrong}" is not allowed in ${name}.` };
      return values.length > most ? { error: `At most ${most} can be asked for in ${name}.` } : values;
    };
    const kinds = list(f.kinds, 'kinds', (x) => JigsawKinds.isFilter(x), FILTER_KINDS.length);
    if (!Array.isArray(kinds)) return kinds;
    const categories = list(f.categories, 'categories', (x) => JigsawCategories.of(x) !== undefined, SEARCH_MAX_CATEGORIES);
    if (!Array.isArray(categories)) return categories;
    const locations = list(f.locations, 'locations', (x) => Locations.isKey(x), SEARCH_MAX_LOCATIONS);
    if (!Array.isArray(locations)) return locations;
    const around = f.around === undefined ? undefined : Locations.parseAround(f.around);
    if (f.around !== undefined && !around) return { error: 'The circle is a latitude, a longitude and one of the distances offered.' };
    const sizes = list(f.sizes, 'sizes', (x) => SIZE_CLASSES.some((c) => c.key === x), SIZE_CLASSES.length);
    if (!Array.isArray(sizes)) return sizes;
    const difficulties = list(f.difficulties, 'difficulties', (x) => DIFFICULTIES.some((d) => d.key === x), DIFFICULTIES.length);
    if (!Array.isArray(difficulties)) return difficulties;
    const motives = list(f.motives, 'motives', (x) => JigsawMotives.is(x), JigsawMotives.keys().length);
    if (!Array.isArray(motives)) return motives;
    const owners = list(f.owners, 'owners', (x) => x === NO_OWNER || (x.length > 0 && x.length <= 60 && !/[/\s~]/.test(x)), SEARCH_MAX_OWNERS);
    if (!Array.isArray(owners)) return owners;
    const words = (f.text ?? '').trim().replace(/\s+/g, ' ');
    if (words.length > SEARCH_MAX_TEXT) return { error: `The text can be at most ${SEARCH_MAX_TEXT} characters.` };
    if (f.favorites !== undefined && f.favorites !== 'true' && f.favorites !== '1') return { error: 'The favorites must be true.' };
    if (f.solved !== undefined && f.solved !== 'true' && f.solved !== '1') return { error: 'The solved must be true.' };
    if (f.starred !== undefined && f.starred !== 'true' && f.starred !== '1') return { error: 'The starred must be true.' };
    if (f.followed !== undefined && f.followed !== 'true' && f.followed !== '1') return { error: 'The followed must be true.' };
    if (f.language !== undefined && !JigsawLanguages.is(f.language)) return { error: 'The language is not one of the languages.' };
    if (f.sort !== undefined && !['new', 'old', 'name'].includes(f.sort)) return { error: 'The sort must be new, old or name.' };
    const whole = (v: string | undefined, name: string, min: number, max: number): number | { error: string } => {
      if (v === undefined) return -1;
      const n = Number(v);
      return Number.isInteger(n) && n >= min && n <= max ? n : { error: `${name} must be a whole number from ${min} to ${max}.` };
    };
    const limit = whole(f.limit, 'limit', 1, SEARCH_PAGE_MAX);
    if (typeof limit === 'object') return limit;
    const page = whole(f.page, 'page', 1, 1000);
    if (typeof page === 'object') return page;
    const seed = whole(f.seed, 'seed', 1, HomeShake.SEED_MAX);
    if (typeof seed === 'object') return seed;
    return {
      query: {
        ...(kinds.length ? { kinds: kinds as FilterKind[] } : {}),
        ...(categories.length ? { categories } : {}),
        ...(locations.length ? { locations } : {}),
        ...(around ? { around } : {}),
        ...(sizes.length ? { sizes: sizes as SizeClass[] } : {}),
        ...(difficulties.length ? { difficulties: difficulties as Difficulty[] } : {}),
        ...(motives.length ? { motives: motives as MotiveLevel[] } : {}),
        ...(owners.length ? { owners } : {}),
        ...(words ? { text: words } : {}),
        ...(f.favorites !== undefined ? { favorites: true as const } : {}),
        ...(f.solved !== undefined ? { solved: true as const } : {}),
        ...(f.starred !== undefined ? { starred: true as const } : {}),
        ...(f.followed !== undefined ? { followed: true as const } : {}),
        ...(seed !== -1 ? { seed } : {}),
        ...(f.language !== undefined ? { language: f.language } : {}),
        sort: (f.sort as SearchSort | undefined) ?? 'new',
        limit: limit === -1 ? SEARCH_PAGE : limit,
        page: page === -1 ? 1 : page,
      },
    };
  }

  /**
   * The choices of the row "What it is" a jigsaw is among: its kind, and From my packages when it is a picture of a package the asker has added (`added`: the ids of those packages; the service knows them).
   */
  static kindsOf(jigsaw: Pick<JigsawSummary, 'kind' | 'packageId'>, added: ReadonlySet<string> = NO_PACKAGES): FilterKind[] {
    return [JigsawKinds.of(jigsaw), ...(jigsaw.packageId && added.has(jigsaw.packageId) ? (['addedPackage'] as const) : [])];
  }

  /** A value of a question as an address writes it: a list with commas, a circle as "lat,lon,km". */
  static param(value: unknown): string {
    return Array.isArray(value) ? value.join(',') : Locations.isAround(value) ? Locations.aroundText(value) : String(value);
  }

  /**
   * Whether a jigsaw is what the query asks for: any of each list, every list, and the text. `added` are the ids of the packages the person who asks has added: only they make a picture match From my packages (none: no picture does, so a
   * visitor never finds any).
   */
  static matches(jigsaw: JigsawSummary, query: JigsawQuery, added: ReadonlySet<string> = NO_PACKAGES): boolean {
    const index = JigsawSearch.indexOf(jigsaw);
    return (
      (!query.kinds?.length || JigsawSearch.kindsOf(jigsaw, added).some((kind) => query.kinds!.includes(kind))) &&
      (!query.categories?.length || query.categories.some((key) => (index.tags ?? []).includes(key))) &&
      (!query.locations?.length || Locations.matches(query.locations, jigsaw)) &&
      (!query.around || Locations.within(query.around, jigsaw)) &&
      (!query.sizes?.length || JigsawIndex.sizeClassesOf(jigsaw).some((s) => query.sizes!.includes(s))) &&
      (!query.difficulties?.length || JigsawIndex.levelsOf(jigsaw).some((d) => query.difficulties!.includes(d))) &&
      (!query.motives?.length || (!!index.motive && query.motives.includes(index.motive))) &&
      (!query.owners?.length || query.owners.includes(jigsaw.ownerUid ?? NO_OWNER)) &&
      JigsawSearch.hasWords(jigsaw, query.text)
    );
  }

  /** Whether every word of the text is in the name, the author or the description of the jigsaw, in any language it has them in (a part of a word is enough, case does not matter); no text matches all. */
  static hasWords(jigsaw: Pick<JigsawSummary, 'name' | 'author' | 'description' | 'translations'>, text: string | undefined): boolean {
    const wanted = (text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!wanted.length) return true;
    let hay = JigsawSearch.words.get(jigsaw);
    if (hay === undefined) JigsawSearch.words.set(jigsaw, (hay = `${jigsaw.author ?? ''} ${JigsawTexts.all(jigsaw)}`.toLowerCase()));
    return wanted.every((w) => hay.includes(w));
  }

  /**
   * The counts for a filter, over these jigsaws: for each list, how many jigsaws there are for each of its choices when everything else that is chosen is kept and that list is not
   * (so ticking one more in the list is what the number says), and in all how many match everything. A choice that no jigsaw has is not there; the owners are by name.
   */
  static facets(items: readonly JigsawSummary[], query: JigsawQuery, added: ReadonlySet<string> = NO_PACKAGES): JigsawFacets {
    // where from is one choice, ticked places or a circle: the counts of the places are those with neither, since ticking one takes the circle away
    const without = (list: 'kinds' | 'categories' | 'locations' | 'sizes' | 'difficulties' | 'motives' | 'owners') =>
      items.filter((j) => JigsawSearch.matches(j, { ...query, [list]: undefined, ...(list === 'locations' ? { around: undefined } : {}) }, added));
    const count = (found: readonly JigsawSummary[], keysOf: (j: JigsawSummary) => string[]): Record<string, number> => {
      const counts: Record<string, number> = {};
      for (const j of found) for (const key of keysOf(j)) counts[key] = (counts[key] ?? 0) + 1;
      return counts;
    };
    const owners = new Map<string, { id: string; name: string; count: number }>();
    for (const j of without('owners')) {
      const id = j.ownerUid ?? NO_OWNER; // a jigsaw with no owner is counted too, so that the owners add up to all the jigsaws
      const seen = owners.get(id) ?? { id, name: j.ownerUid ? j.author?.trim() || '' : '', count: 0 }; // never the id for a name: ids are not shown
      seen.count++;
      owners.set(id, seen);
    }
    return {
      total: items.filter((j) => JigsawSearch.matches(j, query, added)).length,
      kinds: count(without('kinds'), (j) => JigsawSearch.kindsOf(j, added)),
      categories: count(without('categories'), (j) => JigsawSearch.indexOf(j).tags ?? []),
      locations: JigsawSearch.locationCounts(without('locations')),
      ...(query.around ? { unplaced: JigsawSearch.unplacedCounts(without('locations')) } : {}),
      sizes: count(without('sizes'), (j) => JigsawIndex.sizeClassesOf(j)),
      difficulties: count(without('difficulties'), (j) => JigsawIndex.levelsOf(j)),
      motives: count(without('motives'), (j) => (j.motive ? [j.motive] : [])),
      owners: [...owners.values()].sort((a, b) => (a.id === NO_OWNER ? 1 : 0) - (b.id === NO_OWNER ? 1 : 0) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })), // no owner last
    };
  }

  /** By country (or continent), how many say where they are from but have no point. One with several places (a package) is counted once in each country, and not at all when any of them has a point. */
  static unplacedCounts(items: readonly (Located | readonly Located[])[], counts: Record<string, number> = {}): Record<string, number> {
    for (const item of items) {
      const places = [item].flat() as Located[];
      if (places.some((place) => place.point)) continue;
      for (const location of new Set(places.map((place) => place.location))) if (location) counts[location] = (counts[location] ?? 0) + 1;
    }
    return counts;
  }

  /** How many there are of each location, of each place in a country and of each spot. Names that differ only in their capital letters are one, written as the first one is. One with several places (a package) is counted once for each. */
  static locationCounts(items: readonly (Located | readonly Located[])[], counts: Record<string, number> = {}): Record<string, number> {
    const written = new Map(Object.keys(counts).map((key) => [key.toLowerCase(), key]));
    for (const item of items) {
      const keys = new Set<string>();
      const as = (key: string) => {
        const known = written.get(key.toLowerCase()) ?? key;
        written.set(key.toLowerCase(), known);
        keys.add(known);
        return known;
      };
      for (const { location, place, spot } of [item].flat() as Located[]) {
        if (!location) continue;
        keys.add(location);
        const town = place ? Locations.split(as(Locations.key(location, place))).place : '';
        if (spot) as(Locations.key(location, town, spot));
      }
      for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }

  /**
   * The jigsaws of one user, for the page where the user looks after them (these are all of that user's, also the private and the hidden ones): those with the words of the query in
   * the name, the author or the description, and, when `only` is said, only those that this one sees or the packaged ones; in the order asked for, and a page of them. The counts say how many there
   * are for each choice of who sees them, with the words kept (so they add up to what the list would show with no choice made).
   */
  static mine(items: readonly JigsawSummary[], query: Pick<JigsawQuery, 'text' | 'sort' | 'limit' | 'page'>, only?: MineShown): MineAnswer {
    const withWords = items.filter((j) => JigsawSearch.hasWords(j, query.text));
    const inPackage = (j: JigsawSummary) => !!j.packageId;
    const counts = { all: withWords.length, everyone: 0, shared: 0, owner: 0, hidden: 0, package: withWords.filter(inPackage).length };
    for (const j of withWords) counts[j.visibility ?? 'everyone']++;
    const shown = only === 'package' ? withWords.filter(inPackage) : only ? withWords.filter((j) => (j.visibility ?? 'everyone') === only) : withWords;
    const page = JigsawSearch.page(shown, query as JigsawQuery);
    return { ...page, counts };
  }

  /** The jigsaws in the order asked for (the newest first, the oldest first, or by name; the newer first when they are the same), and the page of them. `first` goes before that order: the lower one comes first (the home page: the class). `moment` is the time a jigsaw is ordered by (when it was made; the home page shakes it, `HomeShake`). */
  static page(
    items: readonly JigsawSummary[],
    query: JigsawQuery,
    first: (jigsaw: JigsawSummary) => number = () => 0,
    moment: (jigsaw: JigsawSummary) => number = (jigsaw) => jigsaw.createdAt,
  ): { items: JigsawSummary[]; total: number; hasMore: boolean } {
    const order: Record<SearchSort, (a: JigsawSummary, b: JigsawSummary) => number> = {
      new: (a, b) => moment(b) - moment(a),
      old: (a, b) => moment(a) - moment(b),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    const sorted = [...items].sort((a, b) => first(a) - first(b) || order[query.sort](a, b) || moment(b) - moment(a));
    const from = (query.page - 1) * query.limit;
    return { items: sorted.slice(from, from + query.limit), total: sorted.length, hasMore: from + query.limit < sorted.length };
  }
}
