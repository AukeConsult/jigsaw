import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { GlobalSearch, Grades, JigsawIndex, JigsawUsers, JigsawSearch, JigsawSummary, SEARCH_MAX_READ, SUMMARY_FIELDS, PackageMoves, JigsawQuery } from "../models";
import { LocaleData } from "./locale-data";
import { apiRouter, askerOf, bad } from "../common/http";
import { TtlCache } from "../common/ttl-cache";
import { FeedEngine, FeedSources, TileSources } from "./feed-engine";
import type { SummaryStore } from "./summaries";

// Looking for jigsaws. **All of them are read**: no limit, so no picture is ever left out of what is found however many there are, whoever made it. They are read from the summaries gathered
// in a few documents (`summaries.ts`), and while those have not been made, from the jigsaws themselves in one question that asks only for the fields a list needs (`select`): the pieces and
// the objects of a jigsaw (`placed`) are never read. What matches, the counts, the order and the pages are worked out here on those summaries, so the
// home page and the counts of the filter are over the same jigsaws, and agree. A query with an equality and an order on another field would need a composite index (not ours to deploy in the
// shared project), so an owner's jigsaws are asked for without an order: when an owner has more than `SEARCH_MAX_READ`, which ones are read is not said. What was read is kept for a few
// seconds, since every page of the home page and every tick of the filter asks again. **All of them are held in the function's memory**, which sets how many there can be.

/** Where the jigsaws are looked for (Firestore in the app, a small fake in the tests). */
export interface JigsawSearchStore {
  /** The summaries of all the jigsaws, the newest first. Private ones are in it too: who may see them is for the caller. */
  load(): Promise<JigsawSummary[]>;
  /** up to `limit` of one owner's, the newest first: for what is only about that owner */
  /** the pictures of one owner; `fresh`: read now, not what was kept a moment ago */
  ofOwner(ownerUid: string, limit: number, fresh?: boolean): Promise<JigsawSummary[]>;
  /** What was kept is not used again: a jigsaw was made, changed or deleted, and the next question reads them anew. */
  forget(): void;
}

type Docs = { docs: { id: string; data(): unknown }[] };
type Selectable = { limit(count: number): { select(...fields: string[]): { get(): Promise<Docs> } } };

/** The part of a Firestore collection that the search uses (the real one fits it, so a test can give a small fake). */
export interface SearchCollectionLike {
  select(...fields: string[]): { get(): Promise<Docs> };
  where(field: string, op: "==", value: string): Selectable;
}

/** How long what was read is kept (milliseconds), and of how many questions at most. */
const KEEP_MS = 10_000;
const KEEP_MAX = 500;

/** The search of a Firestore collection of jigsaws. */
export function firestoreJigsawSearch(
  collection: string,
  query: () => SearchCollectionLike = () => getFirestore().collection(collection) as unknown as SearchCollectionLike,
  now: () => number = Date.now,
  /** the summaries gathered in a few documents (none: the jigsaws are read) */
  parts?: Pick<SummaryStore, "read">,
): JigsawSearchStore {
  const kept = new TtlCache<JigsawSummary[]>(KEEP_MS, KEEP_MAX, now);
  const ask = (from: Selectable, limit: number) => from.limit(limit).select(...SUMMARY_FIELDS).get();
  const ofOwnerQuery = (owner: string) => query().where("ownerUid", "==", owner);
  // (sorted here, not by the question: an order leaves out the documents that lack the field)
  const summaries = (answer: Docs): JigsawSummary[] => answer.docs.map((d) => JigsawIndex.summaryOf(d.id, (d.data() ?? {}) as Record<string, unknown>)).sort((a, b) => b.createdAt - a.createdAt);
  return {
    load: () => kept.get("all", async () => summaries((await parts?.read()) ?? (await query().select(...SUMMARY_FIELDS).get()))),
    ofOwner: (owner, limit, fresh) => {
      const key = `owner:${limit}:${owner}`;
      if (fresh) kept.forget(key);
      return kept.get(key, async () => summaries(await ask(ofOwnerQuery(owner), limit)));
    },
    forget: () => kept.forget(),
  };
}

/** A continent is asked for as its countries too: what a picture says is a country, and only the service knows which continent it is in. */
const withCountries = (query: JigsawQuery): JigsawQuery => (query.locations ? { ...query, locations: LocaleData.withCountries(query.locations) } : query);

/** `account` of a question about the feed of one account: its id, or left out. */
const isAccount = (account: unknown): account is string | undefined => account === undefined || (typeof account === "string" && !JigsawUsers.idError(account));
const NOT_AN_ACCOUNT = "`account` is the id of an account.";

/**
 * The routes of looking for jigsaws (mounted at `/jigsaw-search`). GET `/home` with categories, sizes, difficulties, owners, text, favorites, solved, sort, limit and page: a page of the
 * home page. `/facets` counts the jigsaws for each choice. Both are over what `store.load` reads. **Public jigsaws are found by everybody, and a private one only by those it is private for**:
 * its owner and each player who has a round on it (the one who asks says who they are in `X-Jigsaw-User`; an admin finds only their own). A hidden one is never found here: its owner finds it in
 * their own list (`/mine`), and it is opened by its address.
 */
export function jigsawSearchRouter(
  store: JigsawSearchStore,
  favorites: (userId: string) => Promise<string[]>,
  /** the rounds of a player, over all the jigsaws */
  roundsOf: FeedSources["roundsOf"],
  /** the packages of the person: got or bought, and made */
  packagesOf: FeedSources["packagesOf"],
  /** the packages whose time is past: their pictures are not in the list of the owner's pictures */
  expiredPackages: () => Promise<ReadonlySet<string>>,
  /** only an admin is sent the class */
  isAdmin: FeedSources["isAdmin"],
  /** the other tiles of the home page (none: the home page is the pictures alone) */
  tileSources?: TileSources,
  /** how many rounds have been played of each picture: the star on its tile, and the choice of only those */
  playedCounts?: FeedSources["playedCounts"],
  follows?: FeedSources["follows"],
  /** what an admin chose for the daily picture */
  daily?: FeedSources["daily"],
  /** the accounts that have a name, for the search of everything */
  accounts?: FeedSources["accounts"],
): express.Router {
  const router = apiRouter();
  // what a person finds, how it is filtered, ordered and paged is the engine's (`FeedEngine`): the routes only read the question and send its answer
  const engine = new FeedEngine({ search: store, favorites, follows, roundsOf, packagesOf, isAdmin, playedCounts, daily, accounts }, tileSources);
  // the jigsaws of the user who asks (`X-Jigsaw-User`), all of them also the private and the hidden ones, with words, a choice of who sees them, an order and a page: the page where a
  // user looks after their jigsaws (up to `SEARCH_MAX_READ` of them are read); 401 without the header
  router.get("/mine", async (req, res) => {
    const me = askerOf(req);
    if (!me) return bad(res, "Say who you are.", 401);
    const parsed = JigsawSearch.parse(req.query as Record<string, unknown>);
    if ("error" in parsed) return bad(res, parsed.error);
    const only = req.query.visibility;
    const shownOnly = (["everyone", "shared", "owner", "hidden", "package"] as const).find((choice) => choice === only);
    if (only !== undefined && only !== "" && !shownOnly) return bad(res, "The visibility must be everyone, shared, owner, hidden or package.");
    // (`movable`: only the pictures that can be chosen for a package, `PackageMoves`)
    // opening the list (its first page, no words) reads it anew: what was kept a moment ago may lack a picture that was just saved, since another instance of the function saved it; paging and typing use what was kept
    const opening = parsed.query.page === 1 && !parsed.query.text;
    // (the pictures of a package whose time is past are not in the list: they are on the page of the package; it is asked only when a picture is in a package)
    const read = await store.ofOwner(me, SEARCH_MAX_READ, opening);
    const expired = read.some((j) => j.packageId) ? await expiredPackages() : new Set<string>();
    // (`favorites`: only the ones the user has ticked with a heart)
    const favored = parsed.query.favorites ? new Set(await favorites(me)) : undefined;
    // (`solved`: only the ones the user has solved)
    const solved = parsed.query.solved ? new Set((await roundsOf(me)).filter((r) => r.solved).map((r) => r.jigsawId)) : undefined;
    const own = read.filter((j) => !(j.packageId && expired.has(j.packageId)) && (!req.query.movable || PackageMoves.may(j, me)) && (!favored || favored.has(j.id)) && (!solved || solved.has(j.id)));
    const answer = JigsawSearch.mine(own, parsed.query, shownOnly);
    // with the descriptions: this list shows them, and changes them where they are read (a list without them would offer to write one over the one there is)
    res.json({ ...answer, items: (await isAdmin(me)) ? answer.items : answer.items.map((summary) => Grades.without(summary)) });
  });
  // how many jigsaws there are for each choice of the filter, with the rest of it kept (what the Find page shows beside each tick)
  router.get("/facets", async (req, res) => {
    const parsed = JigsawSearch.parse(req.query as Record<string, unknown>);
    if ("error" in parsed) return bad(res, parsed.error);
    const { account } = req.query;
    if (!isAccount(account)) return bad(res, NOT_AN_ACCOUNT);
    res.json(await engine.facets(askerOf(req), withCountries(parsed.query), account));
  });
  // a page of the home page: the pictures with the other tiles placed among them; with `account`, the page of that one account
  router.get("/home", async (req, res) => {
    const parsed = JigsawSearch.parse(req.query as Record<string, unknown>);
    if ("error" in parsed) return bad(res, parsed.error);
    const { account } = req.query;
    if (!isAccount(account)) return bad(res, NOT_AN_ACCOUNT);
    res.json(await engine.home(askerOf(req), withCountries(parsed.query), account));
  });
  // **the search of everything**: accounts, pictures and packages that fit the words, as they are found on the home page and on the pages of the accounts (`FeedEngine.search`); `text` of at least two letters, `language` trims the words
  router.get("/global", async (req, res) => {
    const parsed = GlobalSearch.parse(req.query as Record<string, unknown>);
    if ("error" in parsed) return bad(res, parsed.error);
    res.json(await engine.search(askerOf(req), parsed.text, parsed.language));
  });
  // the daily picture: one for everybody, the same all day (UTC); `language` trims its words to that language; no picture when none may be
  router.get("/daily", async (req, res) => {
    const { language } = req.query;
    res.json(await engine.daily(tileSources?.now() ?? Date.now(), typeof language === "string" && language ? language : undefined));
  });
  return router;
}
