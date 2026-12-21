import cors from "cors";
import { SHARE_HEADER, SecretSource, ShareKeys, firestoreSecret, shareLinkRouter } from "./share-link";
import express from "express";
import { JigsawStore, jigsawListRouter, firestoreJigsawStore, summarized } from "../common/jigsaw-list";
import { SummaryStore, firestoreSummaries } from "./summaries";
import { JigsawSearchStore, firestoreJigsawSearch, jigsawSearchRouter } from "./jigsaw-search";
import { DailyStore, dailyRouter, firestoreDaily } from "./daily-store";
import { FavoriteStore, firestoreFavoriteStore, jigsawFavoritesRouter } from "./jigsaw-favorites";
import { FollowStore, firestoreFollowStore, jigsawFollowsRouter } from "./jigsaw-follows";
import { BoughtStore, boughtPackages, boughtRouter, firestoreBoughtStore } from "./jigsaw-bought";
import { FeedStore, KeptTiles, PackagePictures, feedManageRouter, firestoreFeedStore, firestorePackagePictures, jigsawFeedRouter, sentTile } from "./jigsaw-feed";
import { feedTranslateRouter } from "./feed-translate";
import { PostBodyStore, firestorePostBodies } from "./post-bodies";
import { postReadRouter } from "./post-read";
import { PostImageStore, postImageRouter, removePostImages, storagePostImages } from "./post-images";
import { BodyTranslator, configuredBodyTranslator } from "./body-translator";
import { bodyTranslateRouter } from "./body-translate";
import { Translator, configuredTranslator } from "./translator";
import { Classifier, configuredClassifier } from "./classifier";
import { jigsawGeocodeRouter } from "./jigsaw-geocode";
import { configuredGeocoder, Geocoder } from "./geocoder";
import { worldMapRouter } from "./world-map";
import { jigsawClassifyRouter } from "./jigsaw-classify";
import { jigsawTranslateRouter } from "./jigsaw-translate";
import { TokenUsageStore, firestoreTokenUsageStore, tokenUsageRouter } from "./token-usage";
import { ALLOWED_ORIGINS, SITE_ORIGIN } from "../common/cors";
import { sharePageRouter } from "./share-page";
import { siteMapRouter } from "./site-map";
import { GuestStore, firestoreGuestStore, sweepGuests, takeGuestRouter } from "./guests";
import { AnonymousDeps, anonymousRouter, expireAnonymous } from "./anonymous";
import { ImageStore, JIGSAW_ROOT, ThumbStore, firestoreJigsawExists, jigsawImageRouter, storageImageStore, storageThumbStore } from "./jigsaw-image";
import { PieceStore, firestorePieceStore, jigsawPiecesRouter } from "./jigsaw-pieces";
import { JigsawSearch, Follows, JigsawIndex, AccountLimits, Anonymous, BoughtPackages, PackageItem, JIGSAW_INFO, JIGSAW_OFFERS, JIGSAW_PACKAGES, FeedItems, JigsawKinds, JigsawSettings, JigsawSpec, JigsawTexts, JigsawVisibilities, JIGSAW, JigsawUsers, JigsawUserSpec, UserLevels, JigsawInput, SHARE_PATH, PackageMoves, SEARCH_MAX_READ, Grades, JigsawFieldChange, FieldWrite, PictureVersions, Licenses } from "../models";
import { UserStore, firestoreUserStore, jigsawUsersRouter } from "./jigsaw-users";
import { LogonDeps, createLogons } from "../logons";
import { PaymentDeps, createPayments } from "../payments";
import { allRoundsRouter, challengesRouter } from "./all-rounds";
import { reviewRouter } from "./review";
import { localeRouter } from "./locale";
import { TtlCache } from "../common/ttl-cache";
import { PlayStore, firestorePlayStore, playsRouter, userPlaysRouter } from "./plays";
import { ChallengeStore, firestoreChallengeStore } from "./challenge-store";
import { ChallengeBook, withChallenges } from "./challenge-book";
import { Levels, intoAccount, userLevelRouter, userLevels } from "./user-levels";
import { answerFailure, apiRouter, askerOf, bad, ROUND_HEADER } from "../common/http";
import { findById, patchById } from "../common/document-store";
import { REASONS } from "../models/shared/reasons";
import { SiteIconFetcher, siteIconFetcher, siteIconRoute } from "./site-icon";

/** How many pictures of an account that is deleted are taken away at the same time. */
const PURGE_AT_ONCE = 10;

/** The address the API of Karin's jigsaw answers on (Hosting forwards the full path to the function). */
export const JIGSAW_API = "/jigsaw/api";

/** The Express app behind the `jigsawApi` Cloud Function (also used directly by the tests): the jigsaws, their pieces and pictures, the users and their plays. */
export function createJigsawApp(stores: { jigsaw?: JigsawStore; jigsawImages?: ImageStore; jigsawOriginals?: ImageStore; jigsawThumbs?: ThumbStore; accountPictures?: ImageStore; siteIcons?: SiteIconFetcher; jigsawPieces?: PieceStore; jigsawSearch?: JigsawSearchStore; daily?: DailyStore; summaries?: SummaryStore; favorites?: FavoriteStore; follows?: FollowStore; feedInfo?: FeedStore; postBodies?: PostBodyStore; postImages?: PostImageStore; bodyTranslator?: BodyTranslator; bodyBudgetMs?: number; feedOffers?: FeedStore; feedPackages?: FeedStore; packagePictures?: PackagePictures; bought?: BoughtStore; translator?: Translator; classifier?: Classifier; geocoder?: Geocoder; tokenUsage?: TokenUsageStore; jigsawExists?: (id: string) => Promise<boolean>; plays?: PlayStore; challenges?: ChallengeStore; users?: UserStore; logons?: LogonDeps; shareSecret?: SecretSource; site?: string; shareCard?: (picture: Buffer) => Promise<Buffer>; guests?: GuestStore; levels?: Levels; payments?: PaymentDeps; now?: () => number; random?: () => number } = {}): express.Express {
  const app = express();
  app.use(cors({ origin: ALLOWED_ORIGINS }));
  // **an answer is asked about every time, unless its route says otherwise** (the pictures, the pages of a posted link): said here, since Hosting passes on what the function says (its header rules leave the API alone)
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-cache");
    next();
  });
  const users = stores.users ?? firestoreUserStore();
  // paying (`functions/src/payments/`); the webhook comes before the JSON parser, since Stripe signs the exact bytes it sends
  const payments = createPayments(users, { now: stores.now, ...stores.payments });
  app.use(`${JIGSAW_API}/payments/webhook`, payments.webhook);
  app.use(express.json({ limit: "600kb" }));

  const router = apiRouter();
  router.get("/health", (_req, res) => {
    res.json({ status: "ok", app: "jigsaw" });
  });
  // a jigsaw: its settings are a document in Firestore; its pieces are documents under it, and its picture is a file in
  // Storage. A jigsaw that is deleted takes all of that with it.
  // every write of a jigsaw puts its summary right (`summaries.ts`); a test that gives its own store of the jigsaws has none unless it gives one
  const summaries = stores.summaries ?? (stores.jigsaw ? undefined : firestoreSummaries());
  const jigsawStore = stores.jigsaw ?? firestoreJigsawStore(JIGSAW);
  const jigsaw = summaries ? summarized(jigsawStore, (id) => summaries.refresh(id)) : jigsawStore;
  const pieces = stores.jigsawPieces ?? firestorePieceStore();
  const jigsawExists = stores.jigsawExists ?? firestoreJigsawExists;
  const images = stores.jigsawImages ?? storageImageStore();
  // the whole picture each was cut from, kept so the owner can cut it anew
  const originals = stores.jigsawOriginals ?? storageImageStore(JIGSAW_ROOT, "original");
  // the small copies the tiles and lists show
  const thumbs = stores.jigsawThumbs ?? storageThumbStore();
  // one jigsaw by its id: read by itself (the list is only the newest), so an old jigsaw is found too
  const jigsawById = (id: string) => findById(jigsaw, id);
  // the rounds, and the challenges made of them (a document each, under the account that made it): **a round that is finished, deleted or made private or public works its challenge out again** (`withChallenges`)
  const challengeStore = stores.challenges ?? firestoreChallengeStore();
  const playStore = stores.plays ?? firestorePlayStore();
  const challenges = new ChallengeBook(playStore, challengeStore, jigsawById, stores.now);
  const plays = withChallenges(playStore, challenges);
  // the jigsaw of the address, read once for a call however many ask about it on its way through
  const jigsawOfCall = (req: express.Request, res: express.Response): Promise<JigsawSpec | null> => (res.locals.jigsaw ??= jigsawById(String(req.params.id)));
  // these jigsaws and no others
  const jigsawsByIds = async (ids: readonly string[]): Promise<JigsawSpec[]> => (jigsaw.byIds ? jigsaw.byIds(ids) : (await Promise.all(ids.map(jigsawById))).filter((j): j is JigsawSpec => !!j));
  // how many jigsaws an account owns, however old: counted by the database, none is read
  const countOwned = async (ownerUid: string): Promise<number> => (jigsaw.countOwned ? jigsaw.countOwned(ownerUid) : (await jigsaw.list()).filter((j) => j.ownerUid === ownerUid).length);
  // the plays of a jigsaw: one game each, by one user; a play chooses only the difficulty and the look, never the size, the picture or the pieces
  // a jigsaw user that has verified Firebase accounts is used only by somebody signed in with one of them: the gate looks at the token that comes with every call, and the user the call acts as decides
  // whether it is needed (`functions/src/logons/`); a user with none is used as before
  const logons = createLogons(users, { ...stores.logons, now: stores.now });
  router.use(logons.gate);
  router.use(intoAccount); // an admin who is in an account has the rights of an admin for the call (see `intoAccount`)
  // the level of an account (user, publisher, admin): what it may do beyond playing; it counts only for an account that needs a login, which the gate has checked (`UserLevels.of`)
  const levels = stores.levels ?? userLevels(users, stores.now);
  const isAdmin = async (me: string | undefined) => UserLevels.isAdmin(await levels.of(me));
  // the secret of the keys of the links to private pictures
  const shareSecret = stores.shareSecret ?? firestoreSecret();
  router.use("/jigsaw-levels", userLevelRouter(users, levels, logons.forget));
  const playerOf = (userId: string) => users.get(userId);
  // the account of a visitor without a name (`anonymous.ts`): an account like any other, made when first needed; the guests of an earlier version are moved into one
  const guests = stores.guests ?? firestoreGuestStore();
  // (how long an unused one is kept: 30 days; `ANONYMOUS_KEEP_SECONDS` is for a test on this computer, set in `functions/.env.local`, which only the emulator reads)
  const anonymous: AnonymousDeps = { users, purge: (userId) => purgeAccount(userId), sweep: () => sweepGuests(guests, plays, (stores.now ?? Date.now)()), now: stores.now, keepMs: Anonymous.keepMs(process.env.ANONYMOUS_KEEP_SECONDS) };
  router.use("/jigsaw-users/anonymous", anonymousRouter(anonymous));
  router.get("/jigsaw-users/:id", expireAnonymous(anonymous));
  router.use("/jigsaw-users/:id/take-guest", logons.identify, takeGuestRouter(guests, plays, (userId) => users.get(userId)));
  // the games of a user over all the jigsaws (before the users, whose own routes would take the address first)
  router.use("/jigsaw-users/:id/plays", userPlaysRouter(plays, { jigsaws: jigsawsByIds, userOf: playerOf, noShare: (c) => noShare(c) }));
  // what the AI has used for a user, kept under the user (written by the classification, read here)
  const tokenUsage = stores.tokenUsage ?? firestoreTokenUsageStore();
  router.use("/jigsaw-users/:id/token-usage", tokenUsageRouter(tokenUsage));
  router.use("/jigsaw-users/:id/bought-packages", (req, res, next) => packagesOfAccount(req, res, next));
  router.use("/jigsaw-users/:id/logons", logons.link); // the logins of one user: add, take away, link codes
  router.use("/logon-codes", logons.redeem); // a link code used: the code says which user
  router.get("/jigsaw-users", logons.sweepList);
  router.post("/jigsaw-users", logons.attachLogon);
  const accountPictures = stores.accountPictures ?? storageImageStore(`${JIGSAW_ROOT}/accounts`);
  router.get("/jigsaw-users/:id/link-icon", siteIconRoute(users, stores.siteIcons ?? siteIconFetcher(), stores.now));
  router.use("/jigsaw-users", jigsawUsersRouter(users, accountPictures, {
    named: (userId, name) => renameAccount(userId, name),
    // an account that is deleted: not while it has packages; everything else it has goes with it
    packages: async (userId) => (await feedPackages.list()).filter((p) => p.ownerUid === userId).length,
    async purge(userId) {
      await purgeAccount(userId);
      await removeTiles(userId);
    },
  }, stores.now, levels));
  // the packages of the home page, and what each account has got or bought of them (`jigsaw-users/<id>/bought-packages`): the pictures of a package are for those who have it
  const feedPackages = stores.feedPackages ?? firestoreFeedStore(JIGSAW_PACKAGES, "package");
  const bought = boughtPackages(stores.bought ?? firestoreBoughtStore(), stores.now ?? Date.now);
  const packageById = (id: string) => findById(feedPackages, id);
  /** whether the account is one this picture is for as far as packages go: it owns the picture or the package, or has the package (a picture in no package is for anybody) */
  const ownsOrHas = async (c: { packageId?: string; ownerUid?: string }, me: string | undefined): Promise<boolean> => {
    if (!c.packageId || BoughtPackages.mayUse(c, me, await bought.ids(me))) return true;
    if (!me) return false;
    const pack = await packageById(c.packageId);
    return BoughtPackages.mayUse(c, me, new Set(), (pack as { ownerUid?: string } | null)?.ownerUid);
  };
  /** whether the account may see this picture as far as packages go: as above, and an admin */
  const hasPicture = async (c: { packageId?: string; ownerUid?: string }, me: string | undefined) => (await ownsOrHas(c, me)) || (await isAdmin(me));
  /** the package of this id as the home page has it, when this account may get it now */
  const packageFor = async (packageId: string, me: string): Promise<PackageItem | null> => {
    const found = await packageById(packageId);
    return (FeedItems.shown(found ? [found as unknown as Record<string, unknown>] : [], (stores.now ?? Date.now)(), me)[0] as PackageItem | undefined) ?? null;
  };
  const packagesOfAccount = boughtRouter({ bought, packageFor, accountOf: async (userId) => (await users.get(userId)) ?? null, isAdmin: (me) => isAdmin(me), now: stores.now ?? Date.now });
  // a link to a private picture opens it for whoever has the link (`share-link.ts`)
  const shareKeys = new ShareKeys(shareSecret, async (ownerUid) => Anonymous.is(await users.get(ownerUid)), // an account without a name shares nothing
    async (jigsawId, playId) => (plays.playOf ? plays.playOf(jigsawId, playId) : ((await plays.get(jigsawId, playId))?.play ?? null)));
  // A jigsaw only its owner sees (`visibility: "owner"`) is seen by its owner and by the players who have a round on it (they keep what they started); nobody else sees it,
  // its rounds either. A player who is not the owner cannot start another round of it. (The header `X-Jigsaw-User` is the UID of who asks.)
  const isOwnerOf = (c: { ownerUid?: string }, me: string | undefined) => !!me && c.ownerUid === me;
  const hasRoundOn = async (c: { id: string }, me: string | undefined) => !!me && (await plays.list(c.id, me)).length > 0;
  // an admin sees all pictures: also the private ones of others (a hidden one is never in a list, but is opened by its address
  const canSee = async (c: { id: string; visibility?: string; ownerUid?: string; packageId?: string }, me: string | undefined) =>
    (await hasPicture(c, me)) && (!JigsawVisibilities.restricted(c.visibility) || isOwnerOf(c, me) || (await isAdmin(me)) || (await hasRoundOn(c, me)));
  /** the call carries what a link that opens this picture holds: the key of a link to the picture, or the id of the round of a challenge */
  const byLink = async (c: { id: string; visibility?: string; ownerUid?: string }, req: express.Request) => (await shareKeys.opens(c, req.get(SHARE_HEADER))) || (await shareKeys.opensByRound(c, req.get(ROUND_HEADER)));
  // looking at one is more than that: a picture of a package (neither private nor hidden, in a package that is not hidden) is looked at by anybody who has its address, as a link to it is sent by whoever has the package;
  // playing it needs the package, or a link to it (`mayStart`)
  const mayLook = async (c: JigsawSpec, me: string | undefined) =>
    (await canSee(c, me)) || (!!c.packageId && !JigsawVisibilities.restricted(c.visibility) && !(await noShare(c)));
  router.use("/jigsaw/:id/plays", async (req, res, next) => {
    const c = await jigsawOfCall(req, res);
    // taking a round away asks nothing of the picture: it may be gone, or not the person's to see any more (a package), and the round is still theirs to delete (the round route sees that it is theirs; all the
    // rounds of a picture are its owner's alone, further down)
    if (req.method === "DELETE") return next();
    if (!c || (!JigsawVisibilities.restricted(c.visibility) && !c.packageId)) return next();
    const me = askerOf(req);
    // the rounds of a picture of a package are looked at by anybody (a challenge shows its picture and its result to who has not got the package); starting one is for who has it, or holds a link (below)
    if (req.method === "GET" && c.packageId && (await mayLook(c, me))) return next();
    const linked = await byLink(c, req);
    if (!linked && !(await canSee(c, me))) return bad(res, REASONS.noJigsaw, 404);
    if (JigsawVisibilities.restricted(c.visibility) && req.method === "POST" && !linked && !isOwnerOf(c, me) && !(await isAdmin(me))) return bad(res, REASONS.onlyOwnerRound, 403);
    next();
  });
  router.use("/jigsaw/:id/share", logons.identify, shareLinkRouter(shareKeys, jigsawById, async (c, me) => c.ownerUid === me || (!!c.packageId && (await ownsOrHas(c, me))), (c) => noShare(c)));
  router.use("/jigsaw/:id/plays", logons.identify, playsRouter(plays, { jigsaw: jigsawById, pieces, userOf: playerOf, mayManage: isAdmin, mayStart: async (c, userId, req) => (await ownsOrHas(c, userId)) || (await byLink(c, req)), random: stores.random, challenges }));
  // whether an account has a public page: one without a verified login has none (`AccountLimits.hasFeed`), so nothing is found there
  const hasFeed = async (account: string) => AccountLimits.hasFeed(await users.get(account));
  // everybody's rounds (`/play/rounds`): of others only public ones of jigsaws that are neither private nor hidden (of a picture of a package only for who has it), and always the asker's own
  const roundLists = { jigsaws: jigsawsByIds, listed: async (c: JigsawSpec, me: string | undefined) => !JigsawVisibilities.restricted(c.visibility) && (await canSee(c, me)), noShare: (c: JigsawSpec) => noShare(c),
    // the pictures of an account whose rounds its page of games can list: so those of no game are not read (the counts are kept for a short while)
    playedOf: async (account: string, me: string | undefined) => {
      const [own, played, mine] = await Promise.all([hasFeed(account).then((has) => (has ? search.ofOwner(account, SEARCH_MAX_READ) : [])), roundCounts.get("all", () => plays.playedCounts()), me ? plays.listOfUser(me) : []]);
      const asked = new Set(mine.map((r) => r.jigsawId));
      return own.filter((j) => played.has(j.id) || asked.has(j.id)).map((j) => j.id);
    },
  };
  router.use("/jigsaw-locale", localeRouter());
  router.use("/jigsaw-map", worldMapRouter());
  router.use("/jigsaw-rounds", allRoundsRouter(plays, roundLists));
  // everybody's challenges (the second tab of `/play/rounds`): one entry for each challenge document, with the rounds of it the asker may see
  router.use("/jigsaw-challenges", challengesRouter(plays, challengeStore, roundLists));
  // the owner of a jigsaw is a user that exists (chosen from the users); the author of the jigsaw is then that user's name, put there here, not taken from the request
  const stampOwner: express.RequestHandler = async (req, res, next) => {
    const body = (req.body ?? {}) as { ownerUid?: unknown; author?: unknown };
    if (body.ownerUid === undefined) return next();
    const user = typeof body.ownerUid === "string" && !JigsawUsers.idError(body.ownerUid) ? await users.get(body.ownerUid) : null;
    if (!user) return bad(res, "The owner must be an account that exists: choose the author from the accounts.");
    body.author = user.name;
    next();
  };
  // Who may change a jigsaw, said once and used by every route that changes it (the header `X-Jigsaw-User` is the UID of who asks; there is no sign-in yet, so this keeps the
  // app honest, it is not a lock):
  //  - only its owner (or an admin) changes or deletes a jigsaw; one from before owners has none, and is any account's (`accountOnly`);
  //  - only an admin puts a jigsaw on the front page: the others choose owner public, private or hidden (`publishRefusal`);
  //  - once somebody has started a round of it, nobody (the owner too) changes what every round shares: its size, pieces, picture, difficulty and clock.
  const ownerOnly = (what: string): express.RequestHandler => async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    if (now?.ownerUid && askerOf(req) !== now.ownerUid && !(await isAdmin(askerOf(req)))) return bad(res, `Only the owner of a jigsaw can ${what} it.`, 403);
    next();
  };
  const notWhenPlayed: express.RequestHandler = async (req, res, next) => {
    if (await plays.has(req.params.id)) return bad(res, JigsawSettings.PLAYED_MESSAGE, 409);
    next();
  };
  // making, changing and deleting a jigsaw, its picture, its pieces and what the AI says of it are for an account that exists (or an admin's login): a call that names none would be counted against no limit.
  // Before every route that writes these.
  const accountOf = async (me: string | undefined) => (me && !JigsawUsers.idError(me) ? users.get(me) : null);
  const accountOnly: express.RequestHandler = async (req, res, next) => {
    const me = askerOf(req);
    if ((await isAdmin(me)) || (await accountOf(me))) return next();
    bad(res, REASONS.needAccount, 403);
  };
  router.post(["/jigsaw", "/jigsaw/:id/classify"], accountOnly);
  router.put(["/jigsaw/:id", "/jigsaw-image/:id", "/jigsaw-image/:id/original", "/jigsaw-pieces/:id"], accountOnly);
  router.delete(["/jigsaw/:id", "/jigsaw/:id/plays"], accountOnly);
  // the editors' look at what others see, where they put it on the front page: an admin's
  router.use("/jigsaw-review", accountOnly, reviewRouter({
    isAdmin,
    pictures: () => search.load(),
    packages: () => feedPackages.list(),
    told: (item, me) => sentTile(FeedItems.of(item), packagePictures, stores.random ?? Math.random, me, true),
  }));
  // the favorites of the users: a jigsaw ticked with a heart, one document for each user and jigsaw in `jigsaw-favorites`; they go with a jigsaw that is deleted
  const favorites = stores.favorites ?? firestoreFavoriteStore();
  // what an account follows, accounts and single pictures, in `jigsaw-follows`; a follow goes with what it names and with who follows
  const follows = stores.follows ?? firestoreFollowStore();
  const followedBy = async (userId: string) => Follows.of(await follows.list(userId));
  router.use(
    "/jigsaw-follows",
    jigsawFollowsRouter(follows, {
      userExists: async (userId) => !!(await users.get(userId)),
      mayFollow: async (kind, id, userId) => {
        if (kind === "account") return await hasFeed(id); // one with a page of its own: a verified account (`AccountLimits.hasFeed`), see "What needs a verified login", L5
        const c = await jigsawById(id);
        return !!c && c.ownerUid !== userId && JigsawVisibilities.listedAlone(c);
      },
      // what the page Following lists: the accounts that are still there, and the pictures that are still public or owner public
      shown: async ({ accounts, pictures }) => {
        const [found, theirs] = await Promise.all([Promise.all([...accounts].map((id) => users.get(id))), jigsawsByIds([...pictures])]);
        return {
          accounts: found.flatMap((u) => (u?.username && AccountLimits.hasFeed(u) ? [{ id: u.id, name: u.name, username: u.username, pictureAt: u.pictureAt }] : [])),
          pictures: theirs.filter((c) => JigsawVisibilities.listedAlone(c)).map((c) => Grades.without(JigsawIndex.summaryOf(c.id, c as unknown as Record<string, unknown>))), // (the class is for admins)
        };
      },
      now: stores.now ?? Date.now,
    }),
  );
  // looking for jigsaws by category, size, difficulty, language, owner and words, and the counts of each choice: over all the jigsaws, read in one question and kept for a few seconds
  // (before the routes of one jigsaw)
  const search = stores.jigsawSearch ?? firestoreJigsawSearch(JIGSAW, undefined, undefined, summaries);
  const daily = stores.daily ?? firestoreDaily();
  // the places that pictures everybody sees have (`NO/Lofoten`): told to the AI, so that it writes a place as it is written already
  const places = async (): Promise<string[]> => {
    const found = await search.load();
    return Object.keys(JigsawSearch.locationCounts(found.filter((j) => JigsawVisibilities.onFrontPage(j.visibility)))).filter((key) => key.includes("/"));
  };
  const keptTiles = new KeptTiles(stores.now ?? Date.now);
  router.use(
    "/jigsaw-favorites",
    jigsawFavoritesRouter(favorites, {
      userExists: async (userId) => !!(await users.get(userId)),
      mayFavor: async (id, userId) => {
        const c = await jigsawById(id);
        return !!c && (await canSee(c, userId));
      },
      now: stores.now ?? Date.now,
    }),
  );
  // a jigsaw goes with its pieces, rounds, hearts, the follows of it and its files. What of them could not be taken away is written to the log: nobody sees it otherwise, since the jigsaw is gone all the same
  const removeJigsaw = async (id: string): Promise<boolean> => {
    if (!(await written(jigsaw.remove(id)))) return false;
    const done = await Promise.allSettled([pieces.removeAll(id), plays.removeAll(id), favorites.removeAllOf(id), follows.removeAllOf(id), images.remove(id), originals.remove(id), thumbs.remove(id)]);
    for (const one of done) if (one.status === "rejected") console.error(`Something of the jigsaw ${id} that was deleted is left`, one.reason);
    return true;
  };
  // everything an account has: its pictures (with the follows of them), its rounds on others', its hearts, what it followed and the follows of it
  const purgeAccount = async (userId: string): Promise<void> => {
    // all its pictures, a few at a time, also more than one question gives: asked again (read anew) until there is none that has not been taken
    const taken = new Set<string>();
    for (;;) {
      const owned = (await search.ofOwner(userId, SEARCH_MAX_READ, true)).map((j) => j.id).filter((id) => !taken.has(id));
      if (!owned.length) break;
      for (let i = 0; i < owned.length; i += PURGE_AT_ONCE) {
        const next = owned.slice(i, i + PURGE_AT_ONCE);
        next.forEach((id) => taken.add(id));
        await Promise.all(next.map(removeJigsaw));
      }
    }
    await logons.forgetCodes(userId); // a link code of it that was not used
    await challenges.removeOwnedBy(userId); // the challenges it made (before its rounds, which would work them out again)
    await Promise.all((await plays.listOfUser(userId)).map((r) => plays.remove(r.jigsawId, r.play.id)));
    await Promise.all((await favorites.list(userId)).map((jigsawId) => favorites.remove(userId, jigsawId)));
    await follows.removeAllBy(userId);
    await follows.removeAllOf(userId);
  };
  // an account without a name that got one: its pictures and rounds say it (the rounds made without one stay private)
  const renameAccount = async (userId: string, name: string): Promise<void> => {
    // only the author is written: what the search gives is a summary, and saving that as the whole jigsaw would lose the rest of it
    for (const owned of await search.ofOwner(userId, SEARCH_MAX_READ, true)) await written(patchById(jigsaw, owned.id, { set: { author: name }, remove: [] }));
    await Promise.all((await plays.listOfUser(userId)).map((r) => plays.update(r.jigsawId, r.play.id, (cur) => ({ ...cur, play: { ...cur.play, userName: name, private: true as const } }))));
  };
  // how many rounds have been played of each picture, for the star on its tile of the home page and the choice of the starred ones: one question over all the rounds, kept for a short while, since every page asks it
  const roundCounts = new TtlCache<ReadonlyMap<string, number>>(30_000, 1);
  // the accounts that have a name, for the search of everything: read for each search otherwise, so kept for some seconds (a new name is found within them)
  const namedAccounts = new TtlCache<JigsawUserSpec[]>(15_000, 1);
  // the rounds of a player over all the jigsaws, in one question: what the home page asks about the private pictures of others and the solved ones
  const roundsOf = async (userId: string) => (await plays.listOfUser(userId)).map((r) => ({ jigsawId: r.jigsawId, solved: r.play.status === "solved" }));
  // the tiles of the home page that are not pictures: information and offers each have a collection and routes of their own (an admin writes them; the AI makes the words of the other
  // languages when one is saved), the packages are made up for now, and `GET /jigsaw-feed` gives the ones to show (see `jigsaw-feed.ts`)
  const feedInfo = stores.feedInfo ?? firestoreFeedStore(JIGSAW_INFO, "info");
  const feedOffers = stores.feedOffers ?? firestoreFeedStore(JIGSAW_OFFERS, "offer");
  const translator = stores.translator ?? configuredTranslator();
  const bodyTranslator = stores.bodyTranslator ?? configuredBodyTranslator();
  const feedDeps = { levels, translator, bodyTranslator, bodyBudgetMs: stores.bodyBudgetMs, keepUsage: (userId: string, usage: Parameters<typeof tokenUsage.add>[1]) => tokenUsage.add(userId, usage), now: stores.now ?? Date.now };
  const packagePictures = stores.packagePictures ?? firestorePackagePictures();
  const postBodies = stores.postBodies ?? firestorePostBodies();
  const postImages = stores.postImages ?? storagePostImages();
  router.use("/jigsaw-info", feedManageRouter("info", keptTiles.writing(feedInfo), feedDeps, undefined, { bodies: postBodies, images: postImages }));
  router.use("/jigsaw-offers", feedManageRouter("offer", keptTiles.writing(feedOffers), feedDeps));
  router.use("/jigsaw-packages", feedManageRouter("package", keptTiles.writing(feedPackages), feedDeps, packagePictures));
  // the information and offers an account has written go with it when it is deleted (its packages are deleted by hand first: `JigsawUsers.removeError`)
  const removeTiles = async (userId: string): Promise<void> => {
    for (const store of [keptTiles.writing(feedInfo), keptTiles.writing(feedOffers)]) {
      await Promise.all(
        (await store.list())
          .filter((t) => t.ownerUid === userId)
          .map(async (t) => {
            if (t.hasBody) await postBodies.removeAll(t.id); // the bodies of a post are not deleted with its tile
            if (t.hasImages) await removePostImages(postImages, t.id); // nor are its images
            await store.remove(t.id);
          }),
      );
    }
  };
  // what the home page reads of the tiles, kept for some seconds
  const tileDocuments = [() => keptTiles.list("info", feedInfo), () => keptTiles.list("offer", feedOffers), () => keptTiles.list("package", feedPackages)];
  const tilePictures = keptTiles.pictures(packagePictures);
  router.use("/jigsaw-feed", jigsawFeedRouter(tileDocuments, stores.now ?? Date.now, tilePictures, stores.random, {
    isAdmin,
    ids: (me) => bought.ids(me),
    find: packageById,
  }));
  // the words of a tile in a language it lacks, made when a reader's page asks (a language that came after the tile was saved): only for a tile that is shown to whoever asks
  const findShownTile = async (id: string, me: string | undefined) => {
    for (const store of [keptTiles.writing(feedInfo), keptTiles.writing(feedOffers), keptTiles.writing(feedPackages)]) {
      const data = await findById(store, id);
      if (!data) continue;
      return FeedItems.shown([data as unknown as Record<string, unknown>], feedDeps.now(), me).length ? { data, write: (write: FieldWrite) => patchById(store, id, write) } : null;
    }
    return null;
  };
  router.use("/jigsaw-feed", feedTranslateRouter({ translator, find: findShownTile, keepUsage: feedDeps.keepUsage, now: feedDeps.now }));
  // the body of a post in a language it lacks, made when a reader's page asks: one language, only for a post that is shown to whoever asks
  const postStore = keptTiles.writing(feedInfo);
  // a post: opened by whoever it is shown to, and by its owner and an admin when it is not (`FeedItems.postAccess`); this is what both the page and the translation of its body ask
  const findPost = async (id: string, me: string | undefined) => {
    const data = await findById(postStore, id);
    return data && FeedItems.postAccess(data, feedDeps.now(), me, !!me && (await isAdmin(me))) ? { data, write: (write: FieldWrite) => patchById(postStore, id, write) } : null;
  };
  router.use("/jigsaw-feed", postReadRouter({ bodies: postBodies, find: (id) => findById(postStore, id), isAdmin, now: feedDeps.now }));
  router.use("/jigsaw-feed", bodyTranslateRouter({ translator: bodyTranslator, bodies: postBodies, find: findPost, keepUsage: feedDeps.keepUsage, now: feedDeps.now }));
  // the images of a post are read by their address, as the pictures are (an `<img>` carries no account, and the app is not a safe): who sees the post is the page's rule (`postReadRouter`), not the file's
  router.use("/jigsaw-feed", postImageRouter({ store: postImages, find: (id) => findById(postStore, id) }));
  router.use("/jigsaw-search", jigsawSearchRouter(search, (userId) => favorites.list(userId), roundsOf, async (userId) => {
    // what the home page lists of packages' pictures hangs on both: added (listed) and made (the tile stands for them)
    const [got, packages] = await Promise.all([bought.ids(userId), userId ? keptTiles.list("package", feedPackages) : Promise.resolve([])]);
    return { got, made: new Set(packages.filter((p) => (p as { ownerUid?: string }).ownerUid === userId).map((p) => p.id)) };
  }, async () => {
    // the packages whose time is past: their pictures are not in the list of the owner's pictures (they are looked at on the page of the package)
    const now = (stores.now ?? Date.now)();
    return new Set((await keptTiles.list("package", feedPackages)).filter((p) => FeedItems.of(p).status(now) === "expired").map((p) => p.id));
  }, isAdmin, {
    documents: tileDocuments,
    packagePictures: tilePictures,
    had: (userId) => bought.ids(userId),
    publishes: async (account) => UserLevels.mayPublish(await levels.of(account)),
    hasFeed,
    now: stores.now ?? Date.now,
    random: stores.random ?? Math.random,
  }, () => roundCounts.get("all", () => plays.playedCounts()), followedBy, daily, () => namedAccounts.get("all", () => users.list())));
  router.use("/jigsaw-daily", dailyRouter({ store: daily, search, isAdmin, now: stores.now ?? Date.now }));
  // a picture that was made, changed or deleted: what was read of the pictures is not used again, once the write is made
  const written = <T>(write: Promise<T>): Promise<T> => write.finally(() => (search.forget(), keptTiles.forget()));
  // a change of a picture, saved with the base language it got when it was made, and with its translations while its words are the same (`JigsawTexts.keptOver`): what the page sends of either is not used
  // (and with the class it had: an admin sets it by itself, and what a form sends of it is not used)
  const saveChange = async (id: string, input: JigsawInput, before: JigsawSpec | null) => written(jigsaw.update(id, before ? PictureVersions.keptOver(before, Grades.keptOver(before, JigsawTexts.keptOver(before, input))) : input));
  // a picture that was stored: when, is kept with the jigsaw and is part of the picture's address (`PictureVersions`), so nothing draws or cuts from a copy of an older one
  const pictureStored = async (id: string): Promise<number> => {
    const pictureAt = (stores.now ?? Date.now)();
    await written(patchById(jigsaw, id, { set: { pictureAt }, remove: [] }));
    return pictureAt;
  };
  // whether nothing of it may be shared: it is hidden, or in a hidden package (the packages as the home page has them read, kept for some seconds)
  const noShare = async (c: JigsawSpec): Promise<boolean> =>
    JigsawVisibilities.noSharing(c, c.packageId ? ((await keptTiles.list("package", feedPackages)).find((p) => p.id === c.packageId) as { visibility?: string } | undefined) : null);
  // a jigsaw as an answer: with `noShare` when nothing of it may be shared, and only an admin is sent its class
  const told = async (c: JigsawSpec, me: string | undefined): Promise<JigsawSpec> => {
    const answer = (await noShare(c)) ? { ...c, noShare: true as const } : c;
    return (await isAdmin(me)) ? answer : Grades.without(answer);
  };
  // a picture that is uploaded already is chosen for a package and **moved** into it (`PackageMoves`): by somebody who may change the package, with a picture of their own. It is then owner public, as the pictures of a package are, so one that is on the front page is an admin's to move.
  router.put("/jigsaw/:id/package", accountOnly, async (req, res) => {
    const me = askerOf(req);
    const picture = await jigsawById(req.params.id);
    if (!picture) return bad(res, REASONS.noJigsaw, 404);
    const packageId = (req.body as { packageId?: unknown } | undefined)?.packageId;
    const pack = typeof packageId === "string" ? await packageById(packageId) : null;
    if (!pack) return bad(res, "That package does not exist.");
    if (!FeedItems.mayChange(pack, me, await isAdmin(me))) return bad(res, "Only the owner of a package can put pictures in it.", 403);
    const into = PackageMoves.into(pack.id);
    const refused = PackageMoves.error(picture, me) ?? (await visibilityRefusal(req, into.visibility, picture));
    if (refused) return bad(res, refused, 403);
    await saveChange(picture.id, new JigsawSettings({ ...picture, ...into }).stored(), picture);
    res.status(204).end();
  });
  // and **taken out** again: by somebody who may change the package (of a package that is gone: by the picture's owner, or an admin). It is then private, in no package.
  router.delete("/jigsaw/:id/package", accountOnly, async (req, res) => {
    const me = askerOf(req);
    const picture = await jigsawById(req.params.id);
    if (!picture) return bad(res, REASONS.noJigsaw, 404);
    const refused = PackageMoves.outError(picture);
    if (refused) return bad(res, refused);
    const pack = await packageById(picture.packageId!);
    const may = pack ? FeedItems.mayChange(pack, me, await isAdmin(me)) : isOwnerOf(picture, me) || (await isAdmin(me));
    if (!may) return bad(res, "Only the owner of a package can take pictures out of it.", 403);
    await saveChange(picture.id, new JigsawSettings({ ...picture, ...PackageMoves.out() }).stored(), picture);
    res.status(204).end();
  });
  // the name and the description of a picture in the other languages, made by the AI when the page asks (before the routes of one jigsaw)
  router.use(
    "/jigsaw/:id/translate",
    jigsawTranslateRouter({
      translator,
      jigsawById,
      maySee: async (c, req) => (await byLink(c, req)) || (await mayLook(c, askerOf(req))),
      keep: async (id, translations) => void (await written(patchById(jigsaw, id, { set: { translations }, remove: [] }))),
      keepUsage: (userId, usage) => tokenUsage.add(userId, usage),
      now: stores.now,
    }),
  );
  // the AI classification of one jigsaw by its picture (categories and name); its settings are read when it is asked for (before the routes of one jigsaw)
  router.use(
    "/jigsaw/:id/classify",
    jigsawClassifyRouter({
      classifier: stores.classifier ?? configuredClassifier(),
      places,
      jigsawById,
      pictureOf: (id) => images.get(id),
      update: async (id, input) => saveChange(id, input, await jigsawById(id)),
      keepUsage: (userId, usage) => tokenUsage.add(userId, usage),
      now: stores.now,
    }),
  );
  // places searched for and tapped spots, asked of OpenStreetMap (`jigsaw-geocode.ts`)
  router.use("/jigsaw-geocode", jigsawGeocodeRouter(stores.geocoder ?? configuredGeocoder(), stores.now));
  router.delete("/jigsaw/:id", ownerOnly("delete"));
  // the owner takes away all the rounds of a jigsaw (also other players'), so its picture, size, pieces and difficulty can be changed again
  router.delete("/jigsaw/:id/plays", ownerOnly("take away the rounds of"), async (req, res) => {
    if (!(await jigsawOfCall(req, res))) return bad(res, REASONS.noJigsaw, 404);
    await plays.removeAll(req.params.id);
    res.status(204).end();
  });
  // **why the one who asks may not give a jigsaw this visibility, or ''** (`UserLevels.visibilityError`): public is an admin's, owner public is for an account with a sign-in
  const visibilityRefusal = async (req: express.Request, visibility: unknown, was: JigsawSpec | null): Promise<string> => {
    const me = askerOf(req);
    return UserLevels.visibilityError(await levels.of(me), visibility, was, AccountLimits.verified(await accountOf(me)));
  };
  // one that is public already can stay so (its owner may still change its name); asked after the owner check, so it says nothing about a jigsaw the person may not see
  const publishing: express.RequestHandler = async (req, res, next) => {
    const was = req.method === "PUT" ? await jigsawOfCall(req, res) : null;
    if (req.method === "PUT" && !was) return next(); // no such jigsaw: the route says so
    const body = (req.body ?? {}) as { visibility?: unknown };
    const error = await visibilityRefusal(req, body.visibility, was);
    if (error) return bad(res, error, 403);
    next();
  };
  // a picture that belongs to a package says which (`packageId`): the package has to be there, and the one who makes the picture has to be the one who may change the package (its owner, or an admin)
  const inPackage: express.RequestHandler = async (req, res, next) => {
    const id = (req.body as { packageId?: unknown } | undefined)?.packageId;
    if (id === undefined || id === null || id === "") return next();
    const me = askerOf(req);
    const pack = typeof id === "string" ? await packageById(id) : null;
    if (!pack) return bad(res, "That package does not exist.");
    if (!FeedItems.mayChange(pack, me, await isAdmin(me))) return bad(res, "Only the owner of a package can put pictures in it.", 403);
    // a new picture of a package is stamped with the language of the package: it is the base language of its words, whatever the page says
    if (req.method === "POST") req.body = { ...(req.body as object), language: (pack as { masterLanguage?: string }).masterLanguage };
    next();
  };
  // how many pictures an account can have (`AccountLimits`: few when it is not verified; a user who is no publisher has a limit on the ones that are not public, a higher one with the full license): a new one for it is refused when it is full, and so is giving it one that was another's (an admin is not stopped)
  const pictureLimit: express.RequestHandler = async (req, res, next) => {
    const me = askerOf(req);
    if (await isAdmin(me)) return next();
    const given = (req.body as { ownerUid?: unknown } | undefined)?.ownerUid;
    const owner = typeof given === "string" ? given : req.method === "POST" ? me : undefined;
    if (!owner || (req.method === "PUT" && (await jigsawOfCall(req, res))?.ownerUid === owner)) return next();
    const account = await users.get(owner);
    if (!account) return next();
    if (AccountLimits.verified(account)) {
      // a user who is no publisher has a limit on the pictures that are not public
      const visibility = (req.body as { visibility?: string } | undefined)?.visibility;
      const level = await levels.of(owner);
      if (UserLevels.mayPublish(level) || JigsawVisibilities.onFrontPage(visibility)) return next();
      const mine = jigsaw.countNotPublic ? await jigsaw.countNotPublic(owner) : (await jigsaw.list()).filter((j) => j.ownerUid === owner && !JigsawVisibilities.onFrontPage(j.visibility)).length;
      const full = AccountLimits.privateError(level, visibility, mine, Licenses.has(account));
      if (full) return bad(res, full, 403);
      return next();
    }
    const has = await countOwned(owner);
    const error = AccountLimits.pictureError(account, has);
    if (error) return bad(res, error, 403);
    next();
  };
  // a new jigsaw has an owner, the one who asks when it names none: one with no owner is counted against no limit
  const ownedByAsker: express.RequestHandler = async (req, _res, next) => {
    const body = (req.body ?? {}) as { ownerUid?: unknown };
    const me = askerOf(req);
    if (body.ownerUid === undefined && (await accountOf(me))) req.body = { ...body, ownerUid: me };
    next();
  };
  router.post("/jigsaw", publishing, ownedByAsker, stampOwner, inPackage, pictureLimit);
  router.put("/jigsaw/:id", stampOwner, inPackage);
  // a jigsaw only its owner sees can be changed by its owner only (for anyone else it is not there)
  router.put("/jigsaw/:id", async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    if (now && JigsawVisibilities.restricted(now.visibility) && askerOf(req) !== now.ownerUid && !(await isAdmin(askerOf(req)))) return bad(res, REASONS.noJigsaw, 404);
    next();
  });
  router.put("/jigsaw/:id", ownerOnly("change"), publishing, pictureLimit);
  // a picture of a package stays in it: a change replaces the whole document, and the forms do not send `packageId`, so what the picture has is put back (a change does not move it to another package).
  // So is the owner when a change names none: a jigsaw is not made nobody's, which would take it out of its owner's limits
  router.put("/jigsaw/:id", async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    const body = (req.body ?? {}) as { ownerUid?: unknown };
    if (now?.ownerUid && body.ownerUid === undefined) req.body = { ...body, ownerUid: now.ownerUid, author: now.author };
    if (now) req.body = { ...(req.body as object), packageId: now.packageId };
    next();
  });
  // a jigsaw that has been played keeps what every round shares (see `JigsawSettings.changesWhatPlayersShare`): a change of it is refused
  router.put("/jigsaw/:id", async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    if (!now) return next();
    if (!(await plays.has(req.params.id))) {
      await plays.removeFresh(req.params.id); // not played: the rounds that are only opened go, their pieces would be out of date after the change
      return next();
    }
    if (JigsawSettings.changesWhatPlayersShare(now, (req.body ?? {}) as Record<string, unknown>)) return bad(res, JigsawSettings.PLAYED_MESSAGE, 409);
    next();
  });
  // nor can its picture or its cut into pieces be put in again once it has been played (the pieces of every round are the ones it has); a jigsaw that
  // is not played can have them put in by whoever is making it (a jigsaw can be made for another user, who is then its owner)
  // a picture is not cut: its pieces are cut in each round, so none is put in for the picture itself
  const notPicture: express.RequestHandler = async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    if (now && JigsawKinds.isPicture(now)) return bad(res, "A picture is not cut: its games are.", 409);
    next();
  };
  // the files and the pieces of a jigsaw are its owner's to write, as the jigsaw itself is
  router.put(["/jigsaw-image/:id", "/jigsaw-image/:id/original", "/jigsaw-pieces/:id"], ownerOnly("change"), notWhenPlayed);
  router.put("/jigsaw-pieces/:id", notPicture);
  // **only some fields of a jigsaw are saved** (`PATCH`, `JigsawFieldChange`: the name, the description, the categories, who sees it and the class); nothing else of it is written. Who may is said by the model;
  // who sees it has the same rules as in a save of the whole
  const mayPatch: express.RequestHandler = async (req, res, next) => {
    const now = await jigsawOfCall(req, res);
    const me = askerOf(req);
    const admin = await isAdmin(me);
    if (!now || (JigsawVisibilities.restricted(now.visibility) && me !== now.ownerUid && !admin)) return bad(res, REASONS.noJigsaw, 404);
    const read = JigsawFieldChange.read(req.body);
    if ("error" in read) return bad(res, read.error);
    const refused = JigsawFieldChange.refusal(now, read.change, { me, admin }) || ("visibility" in read.change ? await visibilityRefusal(req, read.change.visibility, now) : "");
    if (refused) return bad(res, refused, 403);
    const write = JigsawFieldChange.write(now, read.change);
    if ("error" in write) return bad(res, write.error);
    res.locals.write = write;
    next();
  };
  router.patch("/jigsaw/:id", accountOnly, mayPatch, async (req, res) => {
    const id = String(req.params.id);
    if (!(await written(patchById(jigsaw, id, res.locals.write as FieldWrite)))) return bad(res, REASONS.noJigsaw, 404);
    res.json(await told((await jigsawById(id))!, askerOf(req)));
  });
  router.use(
    "/jigsaw",
    jigsawListRouter(
      {
        // what the search has read is forgotten when a jigsaw is made, changed or deleted, so the next question sees it
        add: async (input) => written(jigsaw.add(PictureVersions.without(Grades.without(JigsawTexts.asNew(input))))),
        update: async (id, input) => {
          const before = await jigsawById(id);
          const saved = await saveChange(id, input, before);
          // a ready jigsaw that is made a picture (it can only be while nobody has played it) loses its pieces: a picture is cut in each round
          if (saved && before && JigsawKinds.isPicture(input) && !JigsawKinds.isPicture(before)) await pieces.replaceAll(id, []);
          return saved;
        },
        list: () => jigsaw.list(),
        get: jigsawById, // one jigsaw by its id (also an old one), not found in the list of all of them
        remove: async (id) => {
          return removeJigsaw(id);
        },
      },
      async (c, me, req) => (!!req && (await byLink(c, req))) || (await mayLook(c, me)), // one jigsaw by its id: a link opens it too
      told,
    ),
  );
  // the original shows what was cut away: its owner's and an admin's alone (not opened by a link)
  router.get("/jigsaw-image/:id/original", async (req, res, next) => {
    const c = await jigsawById(req.params.id);
    if (!c || !(isOwnerOf(c, askerOf(req)) || (await isAdmin(askerOf(req))))) return bad(res, "No picture.", 404);
    next();
  });
  router.use("/jigsaw-image", jigsawImageRouter(images, originals, jigsawExists, thumbs, pictureStored));
  router.use("/jigsaw-pieces", jigsawPiecesRouter(pieces, jigsawExists));
  // signing in with Firebase, beside the users above (which are not changed): the account is shared with Seven Friends
  router.use("/session", logons.session);
  router.use("/payments", payments.router);
  app.use(JIGSAW_API, router);
  // the page behind a link that is posted on social media (`share-page.ts`): not part of the API, nobody acts as anybody there
  const site = stores.site ?? (process.env.FUNCTIONS_EMULATOR === "true" ? "http://localhost:4210" : SITE_ORIGIN);
  app.use(SHARE_PATH, sharePageRouter({ site, jigsawById, keys: shareKeys, noShare: (c) => noShare(c), pictures: images, accountById: (id) => users.get(id), accountPictures, packageById: async (id) => (await packageById(id)) ?? null, picturesOfPackage: async (id) => (await packagePictures.list(id)).filter((j) => !JigsawVisibilities.restricted(j.visibility)).map((j) => ({ id: j.id, pictureAt: j.pictureAt })), picturesOf: async (id) => (await search.ofOwner(id, SEARCH_MAX_READ)).filter((j) => !JigsawVisibilities.restricted(j.visibility) && !j.packageId).sort((a, b) => b.createdAt - a.createdAt).map((j) => ({ id: j.id, pictureAt: j.pictureAt })), card: stores.shareCard, now: stores.now }));
  // what a search engine is told of (`site-map.ts`): the front page's pictures, packages and accounts, and the guide
  app.use(siteMapRouter({ site, pictures: () => search.load(), packages: () => keptTiles.list("package", feedPackages), accounts: () => namedAccounts.get("all", () => users.list()), now: stores.now ?? Date.now }));
  app.use(answerFailure); // what nothing caught: the page is told at once, not left waiting
  return app;
}
