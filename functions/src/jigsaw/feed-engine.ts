import { DailyPictures, FeedTexts, GlobalAnswer, GlobalSearch, JigsawUserSpec, PlayChoice, FeedItem, FeedItemData, FeedItems, Grades, HomeFeed, HomeShake, JigsawVisibilities, JigsawFacets, JigsawQuery, JigsawSearch, JigsawSummary, JigsawTexts, BoughtPackages, PackageItem, SEARCH_MAX_READ, Followed, Follows, MapPins } from "../models";
import { PackagePictures, sentTile, withPictureLocations } from "./jigsaw-feed";
import type { JigsawSearchStore } from "./jigsaw-search";
import type { DailyStore } from "./daily-store";

/** What the engine reads about the pictures and the person who asks. */
export interface FeedSources {
  /** where the jigsaws are read */
  search: JigsawSearchStore;
  favorites(userId: string): Promise<string[]>;
  /** what the person follows (none: nothing is followed) */
  follows?(userId: string): Promise<Followed>;
  /** the rounds of a player over all the jigsaws, in one question */
  roundsOf(userId: string): Promise<readonly { jigsawId: string; solved: boolean }[]>;
  /** whether the person is an admin: only an admin is sent the class */
  isAdmin(me: string | undefined): Promise<boolean>;
  /** the packages of the person: the ones they have got or bought, and the ones they made */
  packagesOf(userId: string | undefined): Promise<{ got: ReadonlySet<string>; made: ReadonlySet<string> }>;
  /** how many rounds have been played of each picture, those with none left out (none: the tiles carry no number, and nothing is starred) */
  playedCounts?(): Promise<ReadonlyMap<string, number>>;
  /** what an admin chose for the daily picture (none: it is always by chance) */
  daily?: Pick<DailyStore, "get">;
  /** the accounts that have a name, for the search of everything (none: no account is found) */
  accounts?(): Promise<readonly JigsawUserSpec[]>;
}

/** What the engine reads about the other tiles of the home page. */
export interface TileSources {
  /** the documents of the tiles, a source for each kind */
  documents: readonly (() => Promise<readonly object[]>)[];
  packagePictures: PackagePictures;
  /** the packages the person has got: they are not offered to them again, since their pictures are in the list */
  had(userId: string): Promise<ReadonlySet<string>>;
  /** whether an account is a publisher or an admin: the page of no other account has packages */
  publishes(account: string): Promise<boolean>;
  /** whether an account has a public page at all (`AccountLimits.hasFeed`): nothing is found on the page of one that has none */
  hasFeed(account: string): Promise<boolean>;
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
   * has ticked, with `solved`, those the person has solved (none for nobody). **What a follow of theirs reaches is listed also when it is owner public** (which also places it as class A), and with `followed` only what comes from what they follow. With them come **the packages the person has added** (`added`), which make a picture match From my packages (`JigsawSearch.matches`).
   */
  private async pictures(me: string | undefined, only: Pick<JigsawQuery, "favorites" | "solved" | "starred" | "followed">, following: Promise<Followed>, account?: string): Promise<{ listed: JigsawSummary[]; added: ReadonlySet<string>; followed: Followed }> {
    const { search, packagesOf } = this.sources;
    // the page of one account: its front page and public pictures, those of its packages behind their tiles; the same for everybody, the owner too, but for what the person asks of their own with the heart, the check and the star
    if (account) {
      if (this.tileSources && !(await this.tileSources.hasFeed(account))) return { listed: [], added: new Set(), followed: Follows.NOTHING };
      const [theirs, asked] = await Promise.all([search.ofOwner(account, SEARCH_MAX_READ), this.asked(me, only)]);
      return { listed: theirs.filter((j) => JigsawVisibilities.listedAlone(j) && asked(j)), added: new Set(), followed: Follows.NOTHING };
    }
    const [all, asked, followed] = await Promise.all([search.load(), this.asked(me, only), following]);
    const candidates = all.filter((j) => Grades.isPublic(j));
    // the person's packages are asked only when there is a picture of a package to ask about
    const { got, made } = candidates.some((j) => j.packageId) ? await packagesOf(me) : { got: new Set<string>(), made: new Set<string>() };
    const usable = new Set([...got, ...made]);
    const listed = candidates.filter((j) => BoughtPackages.mayUse(j, me, usable) && HomeFeed.lists(j, only, got, made, followed));
    return { listed: listed.filter((j) => asked(j) && (!only.followed || Follows.isFrom(followed, j))), added: got, followed };
  }

  /** **Whether a picture is among those the person asks for with the heart, the check and the star**, on the home page and on the page of an account alike: their favorites and what they have solved (nothing for nobody), and the pictures with the star. */
  private async asked(me: string | undefined, only: Pick<JigsawQuery, "favorites" | "solved" | "starred">): Promise<(jigsaw: JigsawSummary) => boolean> {
    const { favorites, roundsOf, playedCounts } = this.sources;
    // the person's rounds are one question, whatever the number of pictures, and asked only for the solved ones; the counts for the star are of all the rounds, and kept for a short while
    const [mine, rounds, counts] = await Promise.all([only.favorites && me ? favorites(me) : [], only.solved && me ? roundsOf(me) : [], only.starred && playedCounts ? playedCounts() : undefined]);
    const favored = new Set<string>(mine);
    const solved = new Set<string>(rounds.filter((r) => r.solved).map((r) => r.jigsawId));
    return (j) => (!only.favorites || favored.has(j.id)) && (!only.solved || solved.has(j.id)) && (!only.starred || HomeFeed.roundsMark(counts?.get(j.id) ?? 0) !== undefined);
  }

  /** What the person follows: nothing for nobody. */
  private async followed(me: string | undefined): Promise<Followed> {
    return (me && (await this.sources.follows?.(me))) || Follows.NOTHING;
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
  private async found(me: string | undefined, query: JigsawQuery, following: Promise<Followed>, account?: string): Promise<{ items: JigsawSummary[]; followed: Followed }> {
    const { listed, added, followed } = await this.pictures(me, query, following, account);
    return { items: listed.filter((j) => JigsawSearch.matches(j, query, added)), followed };
  }

  /** The counts of a filter, over what the home page shows: the pictures and the packages. **With `account`, over the feed of that one account**. */
  async facets(me: string | undefined, query: JigsawQuery, account?: string): Promise<JigsawFacets> {
    const following = account ? Promise.resolve(Follows.NOTHING) : this.followed(me);
    const [{ listed, added, followed }, packages] = await Promise.all([this.pictures(me, query, following, account), this.tiles(me, (tile) => tile.kind === "package", following, false, account)]);
    const found = packages.map((p) => p.tile as PackageItem);
    const reached = this.followedTiles(found, followed);
    // the circles of the map show where everything is: every choice but the ones of where from is kept
    const anywhere = { ...query, locations: undefined, around: undefined };
    const pins = MapPins.of(
      listed.filter((j) => JigsawSearch.matches(j, anywhere, added)),
      found.filter((p) => p.matchesFilter(anywhere, reached.has(p.id))).map((p) => p.places),
    );
    return { ...HomeFeed.counted(JigsawSearch.facets(listed, query, added), found, query, reached), pins };
  }

  /**
   * **The daily picture** (`DailyPictures`): the same for everybody, so it does not depend on who asks. What an admin chose for the day, else one by chance. Sent as any public picture is, without its class, and with the
   * words only in the language asked for, and with the cut it is played with. Nothing is stored here: the pictures are the ones the search keeps for some seconds, and the day is the service's own (`now`).
   */
  async daily(now: number, language?: string): Promise<{ picture?: JigsawSummary; choice?: PlayChoice }> {
    const day = DailyPictures.dayOf(now);
    const [pictures, entry] = await Promise.all([this.sources.search.load(), this.sources.daily?.get(day)]);
    const chosen = DailyPictures.of(pictures, day, entry);
    if (!chosen) return {};
    const picture = Grades.without(chosen.picture);
    return { picture: language ? JigsawTexts.inLanguage(picture, language) : picture, choice: chosen.choice };
  }

  /** The packages that are there because their account is followed. */
  private followedTiles(tiles: readonly FeedItem[], followed: Followed): ReadonlySet<string> {
    return new Set(tiles.filter((t) => t.kind === "package" && Follows.reaches(followed, (t as PackageItem).data)).map((t) => t.id));
  }

  /**
   * The other tiles this person may see, those `wanted`: the ones that are right and on show now (`FeedItems.shown`), without the packages they have added (their pictures are in the list) and without a
   * package that has no picture to show. A package they made is there, added or not: it stands for its pictures. Each with what is sent of it.
   */
  private async tiles(me: string | undefined, wanted: (tile: FeedItem, followed: boolean) => boolean, following: Promise<Followed>, admin = false, account?: string, everywhere = false): Promise<{ tile: FeedItem; sent: object }[]> {
    const sources = this.tileSources;
    if (!sources) return [];
    // only a publisher or an admin makes packages: the page of any other account has none (those of one that was a publisher once stay where they were)
    if (account && !(await sources.publishes(account))) return [];
    const [read, followed] = await Promise.all([Promise.all(sources.documents.map((source) => source())), following]);
    const documents = read.flat() as Record<string, unknown>[];
    const theirs = (tile: FeedItem) => tile.kind === "package" && Follows.reaches(followed, (tile as PackageItem).data);
    // only public tiles are on the home page: an owner public one is found elsewhere (on its publisher's pages), a private one is its owner's, in their own lists, and a hidden one nobody's
    // (the page of one account has its front page and public packages, those the person has added too, and no information or offers)
    // (`everywhere`, the search of everything: the packages of the home page and of the pages of the accounts, public and owner public, whoever made them; the packages the person has added are among them)
    const shown: FeedItem[] = FeedItems.shown(documents, sources.now(), me).filter((tile) =>
      account ? tile.kind === "package" && (tile as PackageItem).data.ownerUid === account && !JigsawVisibilities.restricted((tile as PackageItem).data.visibility) : everywhere ? tile.kind === "package" && !JigsawVisibilities.restricted((tile as PackageItem).data.visibility) : tile.isOnFrontPage || theirs(tile),
    );
    const had = !account && !everywhere && me && shown.some((tile) => tile.kind === "package") ? await sources.had(me) : new Set<string>();
    const made = (tile: FeedItem) => tile.kind === "package" && !!me && (tile as PackageItem).data.ownerUid === me;
    // a package is looked for by the places of its pictures too, so they are read before the filter is asked
    const open = shown.filter((tile) => tile.kind !== "package" || made(tile) || !had.has(tile.id));
    const placed = await Promise.all(open.map((tile) => withPictureLocations(tile, sources.packagePictures)));
    const fits = placed.filter((tile) => wanted(tile, theirs(tile)));
    // an owner public package is on its publisher's pages, so it is found only while the publisher has pages (a public one is on the front page whatever its publisher)
    const paged = everywhere ? await Promise.all(fits.map(async (tile) => JigsawVisibilities.onFrontPage((tile as PackageItem).data.visibility) || (await sources.hasFeed((tile as PackageItem).data.ownerUid ?? "")))) : fits.map(() => true);
    const offered = fits.filter((_tile, i) => paged[i]);
    const ready = await Promise.all(offered.map(async (tile) => ({ tile, sent: await sentTile(tile as Parameters<typeof sentTile>[0], sources.packagePictures, sources.random, me, admin) })));
    return ready.filter(({ tile, sent }) => tile.kind !== "package" || !!(sent as { pictureCount?: number }).pictureCount);
  }

  /**
   * **The search of everything** (`GET /jigsaw-search/global`): accounts, pictures and packages that fit the words, each as it is found where it lives. **The same rules as the pages they are found on, no others**: the pictures and packages of the home
   * page (public, those of a package the person has added, what they follow), and what the pages of the accounts list (the public and owner public pictures and packages, `JigsawVisibilities.listedAlone`; an owner public one only while its
   * owner has a public page, `AccountLimits.hasFeed`), and the accounts that have such a page. **Never a private or hidden picture, a hidden package or what is private of an account.** Each kind is sent best fit first, at most `GLOBAL_SENT`, with how
   * many there were; only the words of the language asked for, and the class only to an admin.
   */
  async search(me: string | undefined, text: string, language?: string): Promise<GlobalAnswer> {
    const admin = await this.sources.isAdmin(me);
    const following = this.followed(me);
    const { query } = JigsawSearch.parse({ text }) as { query: JigsawQuery };
    const wanted = (tile: FeedItem, followed: boolean) => tile.kind === "package" && tile.matchesFilter({ text }, followed);
    const [{ items: onHome }, alone, tiles, users] = await Promise.all([this.found(me, query, following), this.ownerPublic(text), this.tiles(me, wanted, following, admin, undefined, true), this.sources.accounts?.() ?? []]);
    const seen = new Set(onHome.map((j) => j.id));
    // only the words a reader needs are sent, and the class only to an admin (as the home page does)
    const picture = (j: JigsawSummary) => { const sent = admin ? j : Grades.without(j); return language ? JigsawTexts.inLanguage(sent, language) : sent; };
    const tile = (sent: object) => (language ? FeedItems.inLanguage(sent as FeedItemData, language) : (sent as FeedItemData));
    return {
      accounts: GlobalSearch.accounts(users, text),
      pictures: (({ items, total }) => ({ items: items.map(picture), total }))(GlobalSearch.group([...onHome, ...alone.filter((j) => !seen.has(j.id))], "pictures", (j) => j.name, text)),
      packages: (({ items, total }) => ({ items: items.map((t) => tile(t.sent)), total }))(GlobalSearch.group(tiles, "packages", (t) => FeedTexts.entryOf((t.sent as FeedItemData).texts, (t.sent as FeedItemData).masterLanguage)?.title ?? "", text)),
    };
  }

  /** The owner public pictures that fit the words, that stand alone (not in a package, which stands for them) and whose owner has a public page: they are on that page, so anybody may find them (the front page ones are found by `found`). */
  private async ownerPublic(text: string): Promise<JigsawSummary[]> {
    const hasFeed = this.tileSources?.hasFeed;
    if (!hasFeed) return [];
    const shared = (await this.sources.search.load()).filter((j) => j.visibility === "shared" && JigsawVisibilities.listedAlone(j) && JigsawSearch.hasWords(j, text));
    const owners = new Map<string, Promise<boolean>>();
    const paged = (owner: string) => owners.get(owner) ?? owners.set(owner, hasFeed(owner)).get(owner)!;
    const allowed = await Promise.all(shared.map((j) => (j.ownerUid ? paged(j.ownerUid) : false)));
    return shared.filter((_j, i) => allowed[i]);
  }

  /**
   * **A page of the home page**: the pictures that match, by class (A first, `Grades.rank`) and the newest first within a class, **shaken a little when the question has a seed** (`HomeShake`: made 3 to 14 days earlier
   * than they were, so those made close in time change places; a new seed for each opening of the page), with the packages in that same order among them and the other tiles at their places (`HomeFeed.page`).
   * The same question (the same seed) always gives the same answer, so a page read later agrees with the one read before. **With `account`, the page of that one account** (`/play/<alias>/list`).
   */
  async home(me: string | undefined, query: JigsawQuery, account?: string): Promise<HomeAnswer> {
    const admin = await this.sources.isAdmin(me);
    const following = account ? Promise.resolve(Follows.NOTHING) : this.followed(me); // (the page of one account is the same for everybody)
    const [{ items: found, followed }, tiles] = await Promise.all([this.found(me, query, following, account), this.tiles(me, (tile, followed) => tile.matchesFilter(query, followed), following, admin, account)]);
    const rank = (jigsaw: JigsawSummary) => (Follows.reaches(followed, jigsaw) ? 0 : Grades.rank(jigsaw)); // what is followed comes with class A
    // the time a picture is ordered by is shaken by the seed of the question (`HomeShake`; none: when it was made), the same for the order of the pictures and for where the packages go among them
    const moment = (jigsaw: JigsawSummary) => HomeShake.time(jigsaw.createdAt, jigsaw.id, query.seed);
    const page = JigsawSearch.page(found, query, rank, moment);
    const sent = new Map(tiles.map((t) => [t.tile.id, t.sent]));
    const shown = await this.withRounds(page.items);
    const all = found.map((jigsaw) => ({ rank: rank(jigsaw), createdAt: moment(jigsaw) }));
    const entries = HomeFeed.page(admin ? shown : shown.map((summary) => Grades.without(summary)), { from: (query.page - 1) * query.limit, all, seed: query.seed, ahead: this.followedTiles(tiles.map((t) => t.tile), followed) }, tiles.map((t) => t.tile));
    // only the words a reader needs are sent (the language they chose, and the one the words were written in); the search above has used them all
    const only = <T extends object>(value: T, trim: (value: T, language: string) => T): T => (query.language ? trim(value, query.language) : value);
    return {
      entries: entries.map((entry) => ("tile" in entry ? { tile: only(sent.get(entry.tile.id)! as FeedItemData, FeedItems.inLanguage), at: entry.at } : { ...entry, picture: only(entry.picture, JigsawTexts.inLanguage) })),
      total: page.total,
      hasMore: page.hasMore,
    };
  }
}
