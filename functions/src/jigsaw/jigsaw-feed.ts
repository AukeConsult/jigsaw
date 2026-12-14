import { getFirestore } from "firebase-admin/firestore";
import express from "express";
import { DocumentStore, documentStore, findById, patchById } from "../common/document-store";
import { AiUsage, FeedItemData, FeedItemInput, FeedItems, Grades, JIGSAW, JIGSAW_LANGUAGES, JigsawIndex, JigsawLanguages, JigsawSummary, POST_IMAGE_GRACE_MS, POST_IMAGES_MAX, PostBodies, PostBody, JigsawVisibilities, PackageFieldChange, StoredFeedKind, SUMMARY_FIELDS, TokenUsages, UserLevels, PackageItem, FeedItem } from "../models";
import { AiFailed, AiUnavailable } from "../common/openai-chat";
import { Translator } from "./translator";
import { randomBytes } from "crypto";
import type { PostBodyStore } from "./post-bodies";
import { MAX_PICTURE_BYTES, etagOf, pictureType } from "./jigsaw-image";
import { PostImageStore, postImageKey, removePostImage, removePostImages } from "./post-images";
import type { BodyTranslator } from "./body-translator";
import { type BodyTranslation, SAVE_BUDGET_MS, translateBodies } from "./body-translate";
import type { Levels } from "./user-levels";
import { apiRouter, askerOf, bad } from "../common/http";
import { TtlCache } from "../common/ttl-cache";
import { REASONS, Reasons } from "../models/shared/reasons";

// The tiles of the home page that are not pictures. Each kind has its own collection (`jigsaw-info`, `jigsaw-offers`), its own routes (`feedManageRouter`: an admin adds, changes and deletes
// their own) and, for now, no more than that; what is shown on the home page is decided when the collections are read (`jigsawFeedRouter`: `GET /jigsaw-feed`), where a rule of who is shown what can
// be added later without touching the collections or the pages. The words of a tile are in every language: the author writes the master language and the AI makes the others when it is saved.

/** Where the tiles of one kind are kept (Firestore in the app, a memory store in the tests). */
export type FeedStore = DocumentStore<FeedItemInput, FeedItemData>;

/** The tiles of one kind in a Firestore collection: the newest 500; a document is read as the model says (a kind that is not this collection's is read as this collection's). */
export function firestoreFeedStore(collection: string, kind: StoredFeedKind): FeedStore {
  return documentStore<FeedItemInput, FeedItemData>(
    () => getFirestore().collection(collection),
    500,
    (id, doc) => FeedItems.stored({ ...doc, id, kind }) as FeedItemData,
  );
}

/** What is saved of a tile: not its id and not the time it was made (the store keeps those). */
const inputOf = (data: FeedItemData): FeedItemInput => {
  const { id: _id, createdAt: _createdAt, ...input } = data; // eslint-disable-line @typescript-eslint/no-unused-vars
  return input;
};

/** The pictures of a package: ordinary pictures (the collection `jigsaw`) whose `packageId` is the package. */
export interface PackagePictures {
  /** the pictures of the package, the newest first, as the lists have them */
  list(packageId: string): Promise<JigsawSummary[]>;
}

/** The pictures of a package in the Firestore collection `jigsaw`: one equality on one field, so no composite index is needed. */
export function firestorePackagePictures(collection: string = JIGSAW): PackagePictures {
  return {
    async list(packageId) {
      const snap = await getFirestore().collection(collection).where("packageId", "==", packageId).select(...SUMMARY_FIELDS).get();
      return snap.docs.map((d) => JigsawIndex.summaryOf(d.id, (d.data() ?? {}) as Record<string, unknown>)).sort((a, b) => b.createdAt - a.createdAt);
    },
  };
}

/** How long what the home page reads of the tiles is kept (milliseconds), and of how many packages. */
const TILES_KEEP_MS = 10_000;
const PACKAGES_KEPT = 500;

/**
 * **What the home page reads of the tiles, kept for some seconds**: every page of it asks for the same tiles, and for the pictures of each package. A tile or a picture that is changed here forgets it all,
 * so whoever changed it sees it at once; another instance of the function sees it within the time. The pages that change the tiles read the database itself; only their writes go through this.
 */
export class KeptTiles {
  private readonly documents: TtlCache<FeedItemData[]>;
  private readonly found: TtlCache<JigsawSummary[]>;

  constructor(now: () => number = Date.now) {
    this.documents = new TtlCache(TILES_KEEP_MS, Infinity, now);
    this.found = new TtlCache(TILES_KEEP_MS, PACKAGES_KEPT, now);
  }

  forget(): void {
    this.documents.forget();
    this.found.forget();
  }

  /** the tiles of one kind, as the home page reads them */
  list(kind: StoredFeedKind, store: FeedStore): Promise<FeedItemData[]> {
    return this.documents.get(kind, () => store.list());
  }

  pictures(of: PackagePictures): PackagePictures {
    return { list: (packageId) => this.found.get(packageId, () => of.list(packageId)) };
  }

  /** the store as the tiles are changed through it: what was kept is forgotten once the write is made */
  writing(store: FeedStore): FeedStore {
    const then = <T>(write: Promise<T>) => write.finally(() => this.forget());
    const patch = store.patch;
    return { ...store, add: (input) => then(store.add(input)), update: (id, input) => then(store.update(id, input)), remove: (id) => then(store.remove(id)), ...(patch ? { patch: (id, write) => then(patch(id, write)) } : {}) };
  }
}

/** The pictures that anybody may see: not the private and not the hidden ones. */
const shownPictures = (all: readonly JigsawSummary[]) => all.filter((p) => !JigsawVisibilities.restricted(p.visibility));

export interface FeedDeps {
  levels: Levels;
  translator: Translator;
  /** keeps what a call used for the account that pays for it (the token use); a failure here never fails the save */
  keepUsage?(userId: string, usage: ReturnType<typeof TokenUsages.record>): Promise<unknown>;
  now: () => number;
  /** makes the bodies of a post in the other languages when it is saved (none: they are not made, and a reader's page makes the one it needs) */
  bodyTranslator?: BodyTranslator;
  /** how long a save waits for them (milliseconds) */
  bodyBudgetMs?: number;
}

/** How the translation of a save went: nothing to make, made, the AI could not be asked (no settings), or it failed. The tile is saved in every case. */
export type TranslationResult = "none" | "done" | "unavailable" | "failed";

/**
 * The routes of one kind of tile, for who may write it (`/jigsaw-info` and `/jigsaw-offers`: an admin; `/jigsaw-packages`: a publisher too): the list with a search and a status, one tile, and add, change and delete. **A publisher sees and changes
 * their own, an admin any** (`FeedItems.mayChange`). Every save checks the tile with the one rule (`error()`), and has the AI make the words of the languages that have none or are out of date
 * (`FeedItems.toTranslate`) from the master language; if that cannot be done the tile is saved as it is and the answer says so.
 * **A post** (an information, given `post`): the text of the post is sent with the tile as `markdown` and kept apart from it, in the master language (`PostBodyStore`); sending none leaves the body as it is, sending it empty
 * takes it away. Its images are uploaded to it (`POST /:id/images`, at most `POST_IMAGES_MAX`; listed by `GET /:id/images`, deleted one by one): plain files that belong to the post (`post-images.ts`). **A save that sends
 * a text takes away the images no body names**, except those stored in the last day (one uploaded before the text that names it is saved is not lost), and deleting the post takes away all of them.
 */
export function feedManageRouter(kind: StoredFeedKind, store: FeedStore, deps: FeedDeps, pictures?: PackagePictures, post?: { bodies: PostBodyStore; images: PostImageStore }): express.Router {
  const router = apiRouter();
  const bodies = post?.bodies;
  const byId = (id: string) => findById(store, id);

  /** who asks, when they may write tiles of this kind (`FeedItems.mayWrite`): information and offers an admin, packages a publisher too */
  const who: express.RequestHandler = async (req, res, next) => {
    const me = askerOf(req);
    const level = await deps.levels.of(me);
    if (!me || !FeedItems.mayWrite(kind, level)) return bad(res, kind === "package" ? REASONS.publisherOnly : REASONS.adminOnly, 403);
    res.locals.me = me;
    res.locals.admin = UserLevels.isAdmin(level);
    next();
  };
  router.use(who);

  /** a tile or a picture as this account is sent it: only an admin is sent the class */
  const told = <T extends object>(res: express.Response, item: T): T => (res.locals.admin ? item : Grades.without(item));
  /** a tile of the editor: the class of information and of an offer is the author's own, a package's is an admin's alone */
  const toldTile = <T extends { kind?: string }>(res: express.Response, item: T): T => (item.kind === 'package' ? told(res, item) : item);

  /** The words of the languages that are missing or out of date are made by the AI; the tile as it is then, how it went, and what the call used (kept for who saves once the tile has its id). */
  const translated = async (data: FeedItemData): Promise<{ data: FeedItemData; result: TranslationResult; spent?: { usage: AiUsage; status: "ok" | "failed" } }> => {
    const to = FeedItems.toTranslate(data);
    const master = data.texts.find((t) => t.language === data.masterLanguage);
    if (!to.length || !master) return { data, result: "none" };
    try {
      const answer = await deps.translator.translate({ title: master.title, text: master.text, label: master.label }, data.masterLanguage, to);
      return { data: FeedItems.withTranslations(data, answer.made), result: "done", ...(answer.usage ? { spent: { usage: answer.usage, status: "ok" as const } } : {}) };
    } catch (err) {
      if (err instanceof AiUnavailable) return { data, result: "unavailable" };
      return { data, result: "failed", ...(err instanceof AiFailed && err.usage ? { spent: { usage: err.usage, status: "failed" as const } } : {}) };
    }
  };

  /** What a call used is kept for the account that saved; a failure here never fails the save. */
  const keep = async (payer: string, feedId: string, spent: { usage: AiUsage; status: "ok" | "failed" } | undefined) => {
    if (spent && deps.keepUsage) await deps.keepUsage(payer, TokenUsages.record(spent.usage, { userId: payer, kind: "translate", feedId, status: spent.status, applied: spent.status === "ok", now: deps.now() })).catch(() => undefined);
  };

  /** The language the author says they write in must be one of the languages (nothing said: the one the tile has, or English). */
  const languageError = (body: Record<string, unknown>) => (body["masterLanguage"] === undefined || JigsawLanguages.is(body["masterLanguage"]) ? "" : JigsawLanguages.error(body["masterLanguage"]));

  /** The tile of the address when whoever asks may change it; else the answer says why not (`notYours`) and nothing is given. */
  const mine = async (req: express.Request, res: express.Response, notYours: string): Promise<FeedItemData | null> => {
    const { me, admin } = res.locals as { me: string; admin: boolean };
    const data = await byId(String(req.params.id));
    if (!data) bad(res, "No such tile.", 404);
    else if (!FeedItems.mayChange(data, me, admin)) bad(res, notYours, 403);
    else return data;
    return null;
  };

  /** Why what was sent cannot be saved as this tile ('' when it can). */
  const sentError = (body: Record<string, unknown>, made: FeedItemData): string =>
    languageError(body) || FeedItems.visibilityError(body["visibility"]) || (kind === "package" ? FeedItems.categoriesError(body["categories"]) : "") || (bodies ? FeedItems.bodyError(body["markdown"]) : "") || FeedItems.of(made).error();

  // who may give which visibility (`UserLevels.visibilityError`); who writes packages is a publisher or an admin, and both have a sign-in
  const visibilityRefusal = (res: express.Response, visibility: unknown, was: FeedItemData | null): string => UserLevels.visibilityError(res.locals.admin ? "admin" : "publisher", visibility, was, true);

  /** The text of the post that was sent with the tile (trimmed; empty means no body); nothing when none was sent or this is not a kind that has posts. */
  const textOf = (body: Record<string, unknown>): string | undefined => (bodies && typeof body["markdown"] === "string" ? body["markdown"].trim() : undefined);

  /** Keeps the text that was sent as the body in the master language of the tile; an empty text takes every body of the tile away. The bodies of the other languages stay as they are. */
  const keepBody = async (id: string, data: FeedItemData, markdown: string | undefined) => {
    if (markdown === undefined || !bodies) return;
    if (!markdown) await bodies.removeAll(id);
    else await bodies.put(id, { language: data.masterLanguage, markdown, by: "author" });
  };

  /**
   * Takes away the images of a post that no body of it names and that are not its icon (not those stored in the last day). Only a post that has had an image uploaded is looked at, and a failure is told and goes on: the save is done.
   */
  const pruneImages = async (tile: FeedItemData, icon?: string): Promise<void> => {
    if (!post || !bodies || !tile.hasImages) return;
    try {
      const named = new Set((await bodies.list(tile.id)).flatMap((b) => PostBodies.references(b.markdown).images));
      if (icon) named.add(icon); // the icon of the tile is in use too
      const recent = deps.now() - POST_IMAGE_GRACE_MS;
      for (const image of await post.images.list(tile.id)) if (!named.has(image.id) && image.storedAt < recent) await removePostImage(post.images, tile.id, image.id);
    } catch (err) {
      console.warn(`The unused images of the post ${tile.id} were not taken away`, err);
    }
  };

  /**
   * The text that was sent is made in the languages that have no body or one made from other words, within a time (`SAVE_BUDGET_MS`): the post is saved whatever comes of it, and what is not made is made when a
   * reader's page first asks for the language (`body-translate.ts`). The answer says how it went; nothing when no text was sent. The account that saves pays.
   */
  const bodyTranslated = async (id: string, data: FeedItemData, markdown: string | undefined, me: string): Promise<BodyTranslation | undefined> => {
    if (!markdown || !bodies || !deps.bodyTranslator) return undefined;
    const master = { language: data.masterLanguage, markdown, by: "author" as const };
    const missing = PostBodies.outOfDate(await bodies.list(id), master.language, JIGSAW_LANGUAGES.map((l) => l.code));
    const done = await translateBodies({ translator: deps.bodyTranslator, bodies, keepUsage: deps.keepUsage, now: deps.now }, { id, payer: me }, master, missing, deps.bodyBudgetMs ?? SAVE_BUDGET_MS);
    return done.result;
  };

  router.get("/", async (req, res) => {
    const { me, admin } = res.locals as { me: string; admin: boolean };
    const now = deps.now();
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const items = (await store.list())
      .filter((d) => d.kind === kind && FeedItems.mayChange(d, me, admin) && FeedItems.matches(d, search) && (!status || FeedItems.of(d).status(now) === status));
    res.json({ items: items.map((item) => toldTile(res, item)), now });
  });

  router.get("/:id", async (req, res) => {
    const data = await mine(req, res, "This is not yours.");
    if (data) res.json({ item: toldTile(res, data), now: deps.now() });
  });

  router.post("/", async (req, res) => {
    const { me } = res.locals as { me: string };
    const body = (req.body ?? {}) as Record<string, unknown>;
    const made = FeedItems.edited(null, kind, body, me, deps.now());
    const error = sentError(body, { ...made, id: "new" });
    if (error) return bad(res, error, 400);
    const refused = visibilityRefusal(res, made.visibility, null);
    if (refused) return bad(res, refused, 403);
    if (made.icon) return bad(res, "No such image.", 400); // a new post has no images yet
    const { data, result, spent } = await translated(made);
    const saved = await store.add(inputOf(data));
    try {
      await keepBody(saved.id, data, textOf(body));
    } catch (err) {
      await store.remove(saved.id).catch(() => undefined); // a tile that says it has a body and has none is not left
      throw err;
    }
    await keep(me, saved.id, spent);
    const bodyTranslation = await bodyTranslated(saved.id, data, textOf(body), me);
    res.status(201).json({ item: toldTile(res, saved), translation: result, ...(bodyTranslation ? { bodyTranslation } : {}) });
  });

  router.put("/:id", async (req, res) => {
    const { me } = res.locals as { me: string };
    const before = await mine(req, res, REASONS.itsOwnerChange);
    if (!before) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const made = FeedItems.edited(before, kind, body, me, deps.now());
    const refused = visibilityRefusal(res, made.visibility, before);
    if (refused) return bad(res, refused, 403);
    const error = sentError(body, made);
    if (error) return bad(res, error, 400);
    if (made.icon && !(post && before.hasImages && (await post.images.list(before.id)).some((i) => i.id === made.icon))) return bad(res, "No such image.", 400); // the icon is one of the post's own images
    // `?translate=no`: an autosave of the editor, which saves and leaves the languages as they are (the author's press on Save and translate makes them)
    const later = req.query.translate === "no";
    const { data, result, spent } = later ? { data: made, result: "none" as const, spent: undefined } : await translated(made);
    await keepBody(before.id, data, textOf(body));
    if (textOf(body) !== undefined) await pruneImages(before, data.icon);
    const saved = await store.update(before.id, inputOf(data));
    if (!saved) return bad(res, "No such tile.", 404);
    await keep(me, saved.id, spent);
    const bodyTranslation = later ? undefined : await bodyTranslated(saved.id, data, textOf(body), me);
    res.json({ item: toldTile(res, saved), translation: result, ...(bodyTranslation ? { bodyTranslation } : {}) });
  });

  // a package: only some fields are saved (`PackageFieldChange`: the title, the categories and the class); a new title is translated anew
  if (kind === "package") {
    router.patch("/:id", async (req, res) => {
      const { me, admin } = res.locals as { me: string; admin: boolean };
      const before = await mine(req, res, REASONS.itsOwnerChange);
      if (!before) return;
      const read = PackageFieldChange.read(req.body);
      if ("error" in read) return bad(res, read.error);
      const refused = PackageFieldChange.refusal(before, read.change, { me, admin }) || ("visibility" in read.change ? visibilityRefusal(res, read.change.visibility, before) : "");
      if (refused) return bad(res, refused, 403);
      const changed = PackageFieldChange.apply(before, read.change, deps.now());
      const error = FeedItems.of(changed).error();
      if (error) return bad(res, error);
      const { data, result, spent } = PackageFieldChange.renames(before, changed) ? await translated(changed) : { data: changed, result: "none" as const, spent: undefined };
      if (!(await patchById(store, before.id, PackageFieldChange.write(before, data, read.change)))) return bad(res, "No such tile.", 404);
      await keep(me, before.id, spent);
      res.json({ item: toldTile(res, (await byId(before.id))!), translation: result });
    });
  }

  // a package: its pictures (the owner's page shows them, the upload makes them, each is linked to the package)
  if (pictures) {
    router.get("/:id/pictures", async (req, res) => {
      const data = await mine(req, res, "This is not yours.");
      if (data) res.json({ pictures: (await pictures.list(data.id)).map((picture) => told(res, picture)) });
    });
  }

  // a post: its bodies in every language, for the editor (who may change the tile)
  if (bodies) {
    router.get("/:id/body", async (req, res) => {
      const data = await mine(req, res, "This is not yours.");
      if (data) res.json({ bodies: data.hasBody ? await bodies.list(data.id) : [] });
    });
  }

  // a post: the text in another language corrected by hand (it is then the author's and never overwritten), or given back to the AI to make again. The text in the master language is the form's.
  if (bodies) {
    const other = async (req: express.Request, res: express.Response, notYours: string): Promise<{ data: FeedItemData; language: string; master: PostBody } | null> => {
      const data = await mine(req, res, notYours);
      if (!data) return null;
      const language = String(req.params.language);
      const refused = !JigsawLanguages.is(language) ? JigsawLanguages.error(language) || "Say which language." : language === data.masterLanguage ? "The text in the main language is changed in the form." : "";
      if (refused) {
        bad(res, refused);
        return null;
      }
      const master = PostBodies.entryOf(data.hasBody ? await bodies.list(data.id) : [], data.masterLanguage);
      if (!master) {
        bad(res, "This is no post.", 404);
        return null;
      }
      return { data, language, master };
    };
    router.put("/:id/body/:language", async (req, res) => {
      const found = await other(req, res, REASONS.itsOwnerChange);
      if (!found) return;
      const markdown = (req.body as { markdown?: unknown } | undefined)?.markdown;
      if (typeof markdown !== "string" || !markdown.trim()) return bad(res, "Send the text.");
      const wrong = PostBodies.error(markdown);
      if (wrong) return bad(res, wrong);
      if (!PostBodies.sameTargets(found.master.markdown, markdown)) return bad(res, REASONS.postLinksChanged);
      const body: PostBody = { language: found.language, markdown: markdown.trim(), by: "author" };
      await bodies.put(found.data.id, body);
      res.json({ body });
    });
    router.delete("/:id/body/:language", async (req, res) => {
      const found = await other(req, res, REASONS.itsOwnerDelete);
      if (!found) return;
      await bodies.remove(found.data.id, found.language);
      res.status(204).end();
    });
  }

  // a post: its images, plain files that belong to it (who may change the tile uploads, lists and deletes them; readers get them by `postImageRouter`)
  if (post) {
    const { images } = post;
    router.get("/:id/images", async (req, res) => {
      const data = await mine(req, res, "This is not yours.");
      if (data) res.json({ images: data.hasImages ? await images.list(data.id) : [] });
    });
    router.post("/:id/images", express.raw({ type: () => true, limit: MAX_PICTURE_BYTES }), async (req, res) => {
      const data = await mine(req, res, REASONS.itsOwnerChange);
      if (!data) return;
      const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!bytes.length) return bad(res, "Send the image as the request body.");
      const mime = pictureType(bytes);
      if (!mime) return bad(res, REASONS.unsupported, 415);
      if ((await images.list(data.id)).length >= POST_IMAGES_MAX) return bad(res, Reasons.say("postImagesFull", { max: POST_IMAGES_MAX }));
      const id = randomBytes(9).toString("base64url");
      await images.images.put(postImageKey(data.id, id), bytes, mime);
      if (!data.hasImages) await patchById(store, data.id, { set: { hasImages: true }, remove: [] }); // from now on this post's images are looked after when it is saved or deleted
      res.status(201).json({ id, mime, bytes: bytes.length, etag: etagOf(bytes) });
    });
    router.delete("/:id/images/:image", async (req, res) => {
      const data = await mine(req, res, REASONS.itsOwnerDelete);
      if (!data) return;
      const image = String(req.params.image);
      if (!data.hasImages || !(await images.list(data.id)).some((i) => i.id === image)) return bad(res, "No such image.", 404);
      await removePostImage(images, data.id, image);
      if (data.icon === image) await patchById(store, data.id, { set: {}, remove: ["icon"] }); // a tile never names an image that is gone
      res.status(204).end();
    });
  }

  router.delete("/:id", async (req, res) => {
    const before = await mine(req, res, REASONS.itsOwnerDelete);
    if (!before) return;
    if (pictures && (await pictures.list(before.id)).length) return bad(res, REASONS.packagePictures, 409); // none is left without its package
    if (bodies && before.hasBody) await bodies.removeAll(before.id); // a subcollection is not deleted with its document
    if (post && before.hasImages) await removePostImages(post.images, before.id);
    await store.remove(before.id);
    res.status(204).end();
  });

  return router;
}

/** How many pictures of a package are named to a tile, to show one of them. */
const COVER_IDS = 8;

/** Up to `count` of the items, chosen at random (the order is not kept). */
function sampled<T>(items: readonly T[], count: number, random: () => number): T[] {
  const left = [...items];
  const out: T[] = [];
  while (out.length < count && left.length) out.push(left.splice(Math.floor(random() * left.length), 1)[0]);
  return out;
}

/** A tile as it is sent: a package with how many pictures it shows and the ids of a few of them, chosen at random each time, so the tile can show one. */
export async function sentTile(item: ReturnType<typeof FeedItems.of>, pictures: PackagePictures | undefined, random: () => number, me: string | undefined, admin = false): Promise<FeedItemData> {
  const told = FeedItems.publicOf(item.data, me, admin); // what is shown, never how it is published
  if (item.kind !== "package" || !pictures) return told;
  const found = shownPictures(await pictures.list(item.id));
  return { ...told, pictureCount: found.length, coverIds: sampled(found, COVER_IDS, random).map((p) => p.id) };
}

/** A package with the places of the pictures anybody may see in it, so it is found by those too (`PackageItem.places`); they are never sent (`publicOf`). Any other tile as it is. */
export async function withPictureLocations(item: FeedItem, pictures: PackagePictures): Promise<FeedItem> {
  if (item.kind !== "package") return item;
  const inside = shownPictures(await pictures.list(item.id))
    .filter((p) => p.location)
    .map(({ location, place, point }) => ({ location, place, point }));
  return inside.length ? FeedItems.of({ ...(item as PackageItem).data, pictureLocations: inside }) : item;
}

/** What the page of a package asks about the person: what they have got, and the package even when it is not on the home page any more. */
export interface PackageAccess {
  /** only an admin is sent the class */
  isAdmin(me: string | undefined): Promise<boolean>;
  ids(me: string | undefined): Promise<ReadonlySet<string>>;
  find(packageId: string): Promise<FeedItemData | null>;
}

/**
 * What the home page shows of the tiles that are not pictures: the collections are read and each tile that is right and whose time it is, is given (`GET /jigsaw-feed`, open to every visitor). This is where
 * a rule of who is shown what, or how many offers, will be added; the collections and their pages do not change for it. **A package comes with how many pictures it holds and the ids of a few of them,
 * chosen at random each time**, so the tile can show one; `GET /jigsaw-feed/package/:id` gives a package with all its pictures, for its page, and says whether the person has got it (`bought`). A package that is active is there for everybody who may see it; one a person has got stays there for them also when it is not.
 */
export function jigsawFeedRouter(
  sources: readonly (() => Promise<readonly object[]>)[],
  now: () => number,
  pictures?: PackagePictures,
  random: () => number = Math.random,
  access?: PackageAccess,
): express.Router {
  const router = apiRouter();
  const read = async (me: string | undefined) => FeedItems.shown((await Promise.all(sources.map((source) => source()))).flat() as Record<string, unknown>[], now(), me);
  const isAdmin = async (me: string | undefined) => !!access && access.isAdmin(me);
  const sent = async (item: ReturnType<typeof FeedItems.of>, me: string | undefined) => sentTile(item, pictures, random, me, await isAdmin(me));
  router.get("/", async (req, res) => {
    const me = askerOf(req);
    const items = await read(me);
    // the packages the person has got say so (asked only when there is a package to ask about)
    const mine = access && me && items.some((i) => i.kind === "package") ? await access.ids(me) : new Set<string>();
    res.json({ items: await Promise.all(items.map(async (item) => ({ ...(await sent(item, me)), ...(item.kind === "package" && mine.has(item.id) ? { had: true } : {}) }))) });
  });
  /** a package a person has got, also when it is not on the home page any more (null: it is deleted) */
  const keptPackage = async (id: string) => {
    const kept = access ? await access.find(id) : null;
    const data = kept ? FeedItems.stored(kept as unknown as Record<string, unknown>) : null;
    return data?.kind === "package" ? FeedItems.of(data) : null;
  };
  // the packages a person has got, as tiles: for the list of them (My pictures)
  router.get("/mine", async (req, res) => {
    const me = askerOf(req);
    const ids = access && me ? [...(await access.ids(me))] : [];
    const shown = ids.length ? await read(me) : [];
    const found = await Promise.all(ids.map(async (id) => shown.find((i) => i.kind === "package" && i.id === id) ?? (await keptPackage(id))));
    const items = found.filter((item): item is NonNullable<typeof item> => !!item);
    res.json({ items: await Promise.all(items.map(async (item) => ({ ...(await sent(item, me)), had: true }))) });
  });
  router.get("/package/:id", async (req, res) => {
    const me = askerOf(req);
    const bought = !!access && (await access.ids(me)).has(req.params.id);
    let item = (await read(me)).find((i) => i.kind === "package" && i.id === req.params.id);
    if (!item) {
      // what a person has got stays theirs to look at, and so does their own package whose time is past or not come (an admin may look at any): not a hidden one, which nobody sees
      const kept = await keptPackage(req.params.id);
      const own = !!kept && kept.data.visibility !== "hidden" && ((!!me && kept.data.ownerUid === me) || (await isAdmin(me)));
      if (kept && (bought || own)) item = kept;
    }
    if (!item || !pictures) return bad(res, REASONS.noPackage, 404);
    const all = shownPictures(await pictures.list(item.id));
    const found = req.query.pictures === undefined ? all : all.slice(0, Math.max(0, Math.floor(Number(req.query.pictures)) || 0)); // (`?pictures=3`: only the first few, for a card that shows three)
    res.json({ item: await sent(item, me), pictures: (await isAdmin(me)) ? found : found.map((picture) => Grades.without(picture)), bought, ...(item.status(now()) === "expired" ? { expired: true } : {}) }); // (that its time is past, which its page says on top; never the days)
  });
  return router;
}
