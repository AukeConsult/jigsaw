import { FeedItem, FeedItemData, FeedItems, Grades, HomeFeed, HomeShake, JigsawFacets, JigsawQuery, JigsawSearch, JigsawSummary, JigsawTexts, BoughtPackages, PackageItem, SEARCH_MAX_READ } from "../models";
import { PackagePictures, sentTile } from "./jigsaw-feed";
import type { JigsawSearchStore } from "./jigsaw-search";

/** What the engine reads about the pictures and the person who asks. */
export interface FeedSources {
  /** where the jigsaws are read */
  search: JigsawSearchStore;
  /** the accounts whose jigsaws are read */
  owners(): Promise<string[]>;
  favorites(userId: string): Promise<string[]>;
  /** the rounds of a player over all the jigsaws, in one question */
  roundsOf(userId: string): Promise<readonly { jigsawId: string; solved: boolean }[]>;
  /** whether the person is an admin: only an admin is sent the class */
  isAdmin(me: string | undefined): Promise<boolean>;
  /** the packages of the person: the ones they have got or bought, and the ones they made */
  packagesOf(userId: string | undefined): Promise<{ got: ReadonlySet<string>; made: ReadonlySet<string> }>;
  /** how many rounds have been played of each picture, those with none left out (none: the tiles carry no number, and nothing is starred) */
  playedCounts?(): Promise<ReadonlyMap<string, number>>;
}

/** What the engine reads about the other tiles of the home page. */
export interface TileSources {
  /** the documents of the tiles, a source for each kind */
  documents: readonly (() => Promise<readonly object[]>)[];
  packagePictures: PackagePictures;
  /** the packages the person has got: they are not offered to them again, since their pictures are in the list */
  had(userId: string): Promise<ReadonlySet<string>>;
  now(): number;
  /** chooses the pictures a package tile shows one of */
  random(): number;
}

/** A page of the home page as it is sent: the pictures and the other tiles in the order they are shown. */
export interface HomeAnswer {
  entries: ({ picture: JigsawSummary } | { tile: object; at: number })[];
  /** how many pictures match in all */
  total: number;
  hasMore: boolean;
}

/**
 * **The one class that decides what a person finds, and in what order**: the home page and the counts of its filter both ask it, and the app only draws what it answers. Always in the same steps:
 * **fetch** (the pictures, and for the home page the other tiles), **allow** (what this person may see), **filter** (the same question for every kind: `JigsawSearch.matches` for a picture, the tile's
 * `matchesFilter` for the others), **order and place** (`HomeFeed`) and **page**. The rules themselves are in the model, where they are tested by themselves.
 */
export class FeedEngine {
  constructor(
    private readonly sources: FeedSources,
    private readonly tileSources?: TileSources,
  ) {}

  /**
   * Fetch and allow: the pictures the person finds, the newest first: **the public ones only, never a private or hidden one, whoever asks** (the basic rule of the home page: the owner finds theirs in My pictures, a player
   * in their rounds). Of the pictures of packages, those of a
   * package the person has added (whatever its time: what a person has got stays theirs), and none of a package they made: its tile stands for them (`HomeFeed.lists`; with `favorites` or `solved` those are among them too). With `favorites`, those the person
   * has ticked, with `solved`, those the person has solved (none for nobody). With them come **the packages the person has added** (`added`), which make a picture match From my packages (`JigsawSearch.matches`).
   */
  private async pictures(me: string | undefined, only: Pick<JigsawQuery, "favorites" | "solved" | "starred">): Promise<{ listed: JigsawSummary[]; added: ReadonlySet<string> }> {
    const { search, owners, favorites, roundsOf, packagesOf, playedCounts } = this.sources;
    const [all, mine] = await Promise.all([search.load(owners, SEARCH_MAX_READ), only.favorites && me ? favorites(me) : Promise.resolve([] as string[])]);
    const candidates = all.filter((j) => Grades.isPublic(j));
    // the person's packages are asked only when there is a picture of a package to ask about
    const { got, made } = candidates.some((j) => j.packageId) ? await packagesOf(me) : { got: new Set<string>(), made: new Set<string>() };
    const usable = new Set([...got, ...made]);
    const listed = candidates.filter((j) => BoughtPackages.mayUse(j, me, usable) && HomeFeed.lists(j, only, got, made));
    // the person's rounds are one question, whatever the number of pictures, and asked only for the solved ones
    const rounds = me && only.solved ? await roundsOf(me) : [];
    const solved = new Set(rounds.filter((r) => r.solved).map((r) => r.jigsawId));
    const favored = new Set(mine);
    // with `starred`, only the pictures that have enough rounds for the star (the counts are of all the rounds, and kept for a short while)
    const counts = only.starred && playedCounts ? await playedCounts() : undefined;
    const starred = (j: JigsawSummary) => !only.starred || HomeFeed.roundsMark(counts?.get(j.id) ?? 0) !== undefined;
    return { listed: listed.filter((j) => (!only.favorites || favored.has(j.id)) && (!only.solved || solved.has(j.id)) && starred(j)), added: got };
  }

  /** The pictures of a page with the number of their rounds where there are enough of them for the star (`HomeFeed.roundsMark`). */
  private async withRounds(pictures: JigsawSummary[]): Promise<JigsawSummary[]> {
    const counts = await this.sources.playedCounts?.();
    if (!counts) return pictures;
    return pictures.map((picture) => {
      const rounds = HomeFeed.roundsMark(counts.get(picture.id) ?? 0);
      return rounds === undefined ? picture : { ...picture, rounds };
    });
  }

  /** Fetch, allow and filter the pictures: all that match, the newest first. */
  private async found(me: string | undefined, query: JigsawQuery): Promise<JigsawSummary[]> {
    const { listed, added } = await this.pictures(me, query);
    return listed.filter((j) => JigsawSearch.matches(j, query, added));
  }

  /** The counts of a filter, over what the home page shows: the pictures and the packages. */
  async facets(me: string | undefined, query: JigsawQuery): Promise<JigsawFacets> {
    const [{ listed, added }, packages] = await Promise.all([this.pictures(me, query), this.tiles(me, (tile) => tile.kind === "package")]);
    return HomeFeed.counted(JigsawSearch.facets(listed, query, added), packages.map((p) => p.tile as PackageItem), query);
  }

  /**
   * The other tiles this person may see, those `wanted`: the ones that are right and on show now (`FeedItems.shown`), without the packages they have added (their pictures are in the list) and without a
   * package that has no picture to show. A package they made is there, added or not: it stands for its pictures. Each with what is sent of it.
   */
  private async tiles(me: string | undefined, wanted: (tile: FeedItem) => boolean, admin = false): Promise<{ tile: FeedItem; sent: object }[]> {
    const sources = this.tileSources;
    if (!sources) return [];
    const documents = (await Promise.all(sources.documents.map((read) => read()))).flat() as Record<string, unknown>[];
    // only public tiles are on the home page: a private one is its owner's, in their own lists, and a hidden one nobody's
    const shown: FeedItem[] = FeedItems.shown(documents, sources.now(), me).filter((tile) => tile.isPublic);
    const had = me && shown.some((tile) => tile.kind === "package") ? await sources.had(me) : new Set<string>();
    const made = (tile: FeedItem) => tile.kind === "package" && !!me && (tile as PackageItem).data.ownerUid === me;
    const offered = shown.filter((tile) => wanted(tile) && (tile.kind !== "package" || made(tile) || !had.has(tile.id)));
    const ready = await Promise.all(offered.map(async (tile) => ({ tile, sent: await sentTile(tile as Parameters<typeof sentTile>[0], sources.packagePictures, sources.random, me, admin) })));
    return ready.filter(({ tile, sent }) => tile.kind !== "package" || !!(sent as { pictureCount?: number }).pictureCount);
  }

  /**
   * **A page of the home page**: the pictures that match, by class (A first, `Grades.rank`) and the newest first within a class, **shaken a little when the question has a seed** (`HomeShake`: made 3 to 14 days earlier
   * than they were, so those made close in time change places; a new seed for each opening of the page), with the packages in that same order among them and the other tiles at their places (`HomeFeed.page`).
   * The same question (the same seed) always gives the same answer, so a page read later agrees with the one read before.
   */
  async home(me: string | undefined, query: JigsawQuery): Promise<HomeAnswer> {
    const admin = await this.sources.isAdmin(me);
    const [found, tiles] = await Promise.all([this.found(me, query), this.tiles(me, (tile) => tile.matchesFilter(query), admin)]);
    // the time a picture is ordered by is shaken by the seed of the question (`HomeShake`; none: when it was made), the same for the order of the pictures and for where the packages go among them
    const moment = (jigsaw: JigsawSummary) => HomeShake.time(jigsaw.createdAt, jigsaw.id, query.seed);
    const page = JigsawSearch.page(found, query, (jigsaw) => Grades.rank(jigsaw), moment);
    const sent = new Map(tiles.map((t) => [t.tile.id, t.sent]));
    const shown = await this.withRounds(page.items);
    const all = found.map((jigsaw) => ({ rank: Grades.rank(jigsaw), createdAt: moment(jigsaw) }));
    const entries = HomeFeed.page(admin ? shown : shown.map((summary) => Grades.without(summary)), { from: (query.page - 1) * query.limit, all, seed: query.seed }, tiles.map((t) => t.tile));
    // only the words a reader needs are sent (the language they chose, and the one the words were written in); the search above has used them all
    const only = <T extends object>(value: T, trim: (value: T, language: string) => T): T => (query.language ? trim(value, query.language) : value);
    return {
      entries: entries.map((entry) => ("tile" in entry ? { tile: only(sent.get(entry.tile.id)! as FeedItemData, FeedItems.inLanguage), at: entry.at } : { ...entry, picture: only(entry.picture, JigsawTexts.inLanguage) })),
      total: page.total,
      hasMore: page.hasMore,
    };
  }
}
