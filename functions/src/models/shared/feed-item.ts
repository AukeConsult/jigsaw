import { JigsawKinds } from './jigsaw-kind';
import { Grades, KeptGrade } from './grade';
import { JigsawCategories } from './category';
import { GeoPoint, Located, Locations } from './location';
import { JIGSAW_VISIBILITIES, JigsawVisibilities } from './jigsaw-settings';
import { fingerprint } from './fingerprint';
import { DEFAULT_LANGUAGE, JIGSAW_LANGUAGES, JigsawLanguages } from './language';
import { DEFAULT_CURRENCY } from './locale';
import { PostBodies } from './post-body';
import { JigsawIndex, JigsawQuery, JigsawSummary, NO_OWNER } from './jigsaw-search';
import { REASONS, Reasons } from './reasons';
import { UserLevel, UserLevels } from './user-level';

// A tile of the home page. The home page is a list of tiles, and a tile is a picture, a piece of information, an offer or a package. `FeedItem` is the parent: what every tile has is here, and each kind
// overrides small hooks (what is wrong with it, where a press leads, where it goes among the pictures) instead of a branch on the kind anywhere. A picture is made from what a search found
// (`PictureItem.from`) and is not kept as a tile. The others are `KeptItem`s: each kind has its own collection (`jigsaw-info`, `jigsaw-offers`, ...) and its own pages, and what is shown on the home page
// is decided when they are read (`FeedItems.shown`). Like every model object, a tile never changes.
//
// **The words of a kept tile are in every language.** A tile has a master language (the language its author writes in) and an entry for each language in `texts`: the author's own for the master
// language, and the AI's for the others, made when the tile is saved (`FeedItems.toTranslate`, `FeedItems.withTranslations`). What is shown is the entry of the language that is chosen, else the master's.

/** The collections of the kinds that are kept (a picture is a jigsaw, in `jigsaw`). */
export const JIGSAW_INFO = 'jigsaw-info';
export const JIGSAW_OFFERS = 'jigsaw-offers';
export const JIGSAW_PACKAGES = 'jigsaw-packages';

export const FEED_KINDS = ['picture', 'offer', 'info', 'package'] as const;
export type FeedKind = (typeof FEED_KINDS)[number];
/** The kinds that are kept as documents. */
export const STORED_FEED_KINDS = ['info', 'offer', 'package'] as const;
export type StoredFeedKind = (typeof STORED_FEED_KINDS)[number];

export const FEED_TITLE_MAX = 80;
export const FEED_TEXT_MAX = 600;
export const FEED_LABEL_MAX = 24;
/** The most a package can cost, in the smallest unit of its currency (cents). */
export const FEED_PRICE_MAX = 100_000_000;

/** What a press on a tile does. The page turns it into where to go (the model knows nothing of the pages). */
export type FeedAction =
  | { type: 'jigsaw'; jigsawId: string; asPicture: boolean }
  | { type: 'package'; packageId: string }
  | { type: 'route'; to: string }
  | { type: 'link'; url: string }
  | { type: 'none' };

/** The words of a tile in one language. `by`: written by the author, or made by the AI from the master language. */
export interface FeedText {
  language: string;
  title: string;
  text?: string;
  /** a short mark on an offer ("-20 %") */
  label?: string;
  by: 'author' | 'ai';
}

/** The words that are translated. */
export interface FeedWords {
  title: string;
  text?: string;
  label?: string;
}

/** A kept tile, as it is stored and sent (only these fields are known). */
export interface FeedItemData {
  id: string;
  kind: StoredFeedKind;
  /** the language the author writes in: its entry in `texts` is the author's */
  masterLanguage: string;
  texts: FeedText[];
  /** what the master words were when the AI entries were made: when they are not that any more, the AI entries are out of date */
  sourceHash?: string;
  /** where an information or an offer leads: a page of the site (a route) or, for an offer, another site (https) */
  route?: string;
  link?: string;
  /** an information: it is a post, with a body to read (kept apart from the tile, `PostBody`); set by the service when a body is saved, never by what an author sends */
  hasBody?: boolean;
  /** an information: an image has been uploaded to it (`jigsaw/posts/<id>/…`): only then are its images looked for when it is saved or deleted; set by the service when one is stored, never by what an author sends, and never sent to readers */
  hasImages?: boolean;
  /** an information that is a post: the id of one of its own images, shown on its tile as its icon (a choice of the author's, sent with the form; the service checks that the image is the post's) */
  icon?: string;
  /** a package: what it costs, in the smallest unit of its currency (cents); none, or 0, is free */
  price?: number;
  /** a package: the currency of the price, as three capital letters (EUR when it says nothing) */
  currency?: string;
  /** a package: the categories it is in, the same as a picture's (`JigsawCategories`), by which the person's search finds it */
  categories?: string[];
  /** a package: where it is from, its own (not worked out from its pictures), the same three as a picture's (`Locations`); it is found by its pictures' places too (`PackageItem.places`) */
  location?: string;
  place?: string;
  point?: GeoPoint;
  /** its class (`Grades`; nothing is C): a package's is set by an admin, the class of information and of an offer is chosen in its form (where it comes among the others of its place) */
  grade?: KeptGrade;
  /** **sent, never kept**: a package says how many pictures it holds and the ids of a few of them (chosen at random each time it is asked), so a tile can show one */
  pictureCount?: number;
  coverIds?: string[];
  /** **worked out, never kept nor sent**: where the pictures anybody may see in a package are from, set by the service while it looks for packages */
  pictureLocations?: Located[];
  /** a package the account that reads has got (said by `GET /jigsaw-feed`, never saved): the home page does not list it */
  had?: boolean;
  /** after how many pictures it comes (nothing: its kind says) */
  slot?: number;
  /** milliseconds since 1970: it is shown from and to this time (the day it is shown from, and the day it expires) */
  from?: number;
  to?: number;
  /** who sees it on the home page: public (what none says), `owner` (private: only the one who made it, with a banner that says so, to check how it looks) or `hidden` (nobody: it is only in the list of its owner) */
  visibility?: 'shared' | 'owner' | 'hidden';
  /** the UID of the account that made it: who may change or delete it (and an admin) */
  ownerUid?: string;
  createdAt?: number;
  updatedAt?: number;
}

/** What is saved of a tile when it is added or replaced (the store gives the id and the time it was made). */
export type FeedItemInput = Omit<FeedItemData, 'id' | 'createdAt'>;

export type FeedStatus = 'upcoming' | 'active' | 'expired';

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const whole = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : undefined);
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** The words of a tile in the languages: what is shown, what is made by the AI and when it is out of date. */
export class FeedTexts {
  /** A short fingerprint of the master words (FNV-1a), to tell that the AI entries were made from them. */
  static hashOf(words: FeedWords): string {
    return fingerprint(JSON.stringify([words.title, words.text ?? '', words.label ?? '']));
  }

  /** The entries as they are kept: only the known ones, one for each language, the words trimmed and cut. */
  static read(raw: unknown): FeedText[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: FeedText[] = [];
    for (const r of raw as Record<string, unknown>[]) {
      const language = r?.['language'];
      if (!JigsawLanguages.is(language) || seen.has(language)) continue;
      seen.add(language);
      out.push(clean({ language, title: text(r['title'], FEED_TITLE_MAX) ?? '', text: text(r['text'], FEED_TEXT_MAX), label: text(r['label'], FEED_LABEL_MAX), by: r['by'] === 'ai' ? ('ai' as const) : ('author' as const) }));
    }
    return out;
  }

  static entryOf(texts: readonly FeedText[], language: string): FeedText | undefined {
    return texts.find((t) => t.language === language);
  }

  /** One field of the words, in the language, else in the master's (per field: a half translated tile shows what it can). */
  static pick(texts: readonly FeedText[], language: string, master: string, field: 'title' | 'text' | 'label'): string | undefined {
    return FeedTexts.entryOf(texts, language)?.[field] || FeedTexts.entryOf(texts, master)?.[field] || undefined;
  }
}

/** The parent of the tiles. */
export abstract class FeedItem {
  abstract readonly kind: FeedKind;
  readonly id: string;
  readonly slot?: number;
  readonly from?: number;
  readonly to?: number;

  constructor(common: { id: string; slot?: number; from?: number; to?: number }) {
    this.id = common.id;
    this.slot = common.slot;
    this.from = common.from;
    this.to = common.to;
  }

  /** Where it comes in the order of the classes (`Grades.rank`): a tile that has no class is as one of class C. */
  get rank(): number {
    return Grades.rank({});
  }

  /** The words in this language (the master's where there are none). */
  abstract titleFor(language: string): string;
  abstract textFor(language: string): string | undefined;
  abstract labelFor(language: string): string | undefined;
  /** What a press on the tile does. */
  abstract action(): FeedAction;

  /**
   * Whether the tile is shown with what the person looks for (the filter of the home page). What is not content (an information, an offer) is always shown, and the pictures are filtered by the search
   * before they are tiles; a package overrides this.
   */
  matchesFilter(_filter: Partial<JigsawQuery>, _followed?: boolean): boolean {
    return true;
  }

  /** After how many pictures a tile of this kind comes when it has no place of its own; `order` is its number among the tiles of its kind (0 is the first). */
  defaultSlot(order: number): number {
    return 8 + order * 16;
  }

  /** What is wrong with the kind's own part, or ''. */
  protected extraError(): string {
    return '';
  }

  /** The reason this tile is not allowed, or ''. One rule for the form, the page and the API. */
  error(): string {
    if (!ID.test(this.id)) return 'Not a tile id.';
    if (this.slot !== undefined && (!Number.isInteger(this.slot) || this.slot < 0)) return 'A place is a whole number of pictures, 0 or more.';
    if (this.from !== undefined && this.to !== undefined && this.to < this.from) return REASONS.expiresFirst;
    return this.extraError();
  }

  /** Whether it is time to show it: not before the day it is shown from, and not after the day it expires. */
  isShown(now: number): boolean {
    return this.status(now) === 'active';
  }

  /** Upcoming (not yet), active, or expired. */
  status(now: number): FeedStatus {
    if (this.from !== undefined && now < this.from) return 'upcoming';
    if (this.to !== undefined && now > this.to) return 'expired';
    return 'active';
  }
}

/** A jigsaw or a picture found by a search, as a tile. It is not kept as a tile. */
export class PictureItem extends FeedItem {
  readonly kind = 'picture';

  constructor(readonly summary: JigsawSummary) {
    super({ id: summary.id });
  }

  static from(summary: JigsawSummary): PictureItem {
    return new PictureItem(summary);
  }

  titleFor(): string {
    return this.summary.name;
  }

  textFor(): string | undefined {
    return undefined;
  }

  labelFor(): string | undefined {
    return undefined;
  }

  action(): FeedAction {
    return { type: 'jigsaw', jigsawId: this.summary.id, asPicture: JigsawKinds.isPicture(this.summary) };
  }
}

/** A tile that is kept (a document of its kind's own collection): it has its words in the languages, an owner and the dates it is shown. */
export abstract class KeptItem extends FeedItem {

  abstract override readonly kind: StoredFeedKind;

  constructor(readonly data: FeedItemData) {
    super(data);
  }

  override get rank(): number {
    return Grades.rank(this.data);
  }

  /** When it was made: its place among the pictures of its class on the home page. */
  get createdAt(): number {
    return this.data.createdAt ?? 0;
  }

  /** Private: only its owner sees it, in their own lists, never on the home page (it has a banner that says so, so it is not forgotten). */
  get isPrivate(): boolean {
    return this.data.visibility === 'owner';
  }

  /** Public, what none says: the only kind that is on the home page, for everybody (`FeedEngine`); owner public is not. */
  get isOnFrontPage(): boolean {
    return JigsawVisibilities.onFrontPage(this.data.visibility);
  }

  /** Whether this account (nobody: no account) may see the tile in the lists that are not the home page (`GET /jigsaw-feed`, a package's page): a public one everybody, a private one only its owner, a hidden one nobody. */
  isVisibleTo(me: string | undefined): boolean {
    if (this.data.visibility === 'hidden') return false;
    return this.data.visibility !== 'owner' || (!!me && me === this.data.ownerUid);
  }

  /** The words the author wrote. */
  get master(): FeedText | undefined {
    return FeedTexts.entryOf(this.data.texts, this.data.masterLanguage);
  }

  titleFor(language: string): string {
    return FeedTexts.pick(this.data.texts, language, this.data.masterLanguage, 'title') ?? '';
  }

  textFor(language: string): string | undefined {
    return FeedTexts.pick(this.data.texts, language, this.data.masterLanguage, 'text');
  }

  labelFor(language: string): string | undefined {
    return FeedTexts.pick(this.data.texts, language, this.data.masterLanguage, 'label');
  }

  protected override extraError(): string {
    const d = this.data;
    if (!JigsawLanguages.is(d.masterLanguage)) return `The language you write in must be one of ${JIGSAW_LANGUAGES.map((l) => l.code).join(', ')}.`;
    if (!this.master || !this.master.title.trim()) return Reasons.say('titleLength', { max: FEED_TITLE_MAX });
    if (d.texts.length !== new Set(d.texts.map((t) => t.language)).size) return 'One entry for each language.';
    return this.kindError();
  }

  /** What is wrong with the part that belongs to the kind, or ''. */
  protected kindError(): string {
    return '';
  }
}

/** Words to read: a welcome, a tip, news. It may lead to a page of the site. */
export class InfoItem extends KeptItem {
  readonly kind = 'info';

  /** **A post leads to its own page** (`/play/post/:id`, whatever route it also has); any other information leads where its route says, or nowhere. */
  action(): FeedAction {
    if (this.data.hasBody) return { type: 'route', to: `/play/post/${this.data.id}` };
    return this.data.route ? { type: 'route', to: this.data.route } : { type: 'none' };
  }

  protected override kindError(): string {
    if (!this.master?.text) return Reasons.say('infoWords', { max: FEED_TEXT_MAX });
    return FeedItems.routeError(this.data.route);
  }

  /** An information comes first: the first at the top, then one after every sixth picture. */
  override defaultSlot(order: number): number {
    return order * 6;
  }
}

/** Something to be offered, with a short mark ("-20 %") and a place to go. */
export class OfferItem extends KeptItem {
  readonly kind = 'offer';

  action(): FeedAction {
    if (this.data.link) return { type: 'link', url: this.data.link };
    return this.data.route ? { type: 'route', to: this.data.route } : { type: 'none' };
  }

  protected override kindError(): string {
    if (!this.master?.label) return Reasons.say('offerMark', { max: FEED_LABEL_MAX });
    if (!this.data.route && !this.data.link) return REASONS.offerLeads;
    if (this.data.link && !/^https:\/\/[^\s]+$/.test(this.data.link)) return REASONS.httpsLink;
    return FeedItems.routeError(this.data.route);
  }

  /** An offer comes after the seventh picture, and then after every twelfth. */
  override defaultSlot(order: number): number {
    return 7 + order * 12;
  }
}

/** A collection of pictures that can be played together, free or with a price. The pictures are ordinary pictures (the collection `jigsaw`) that are linked to the package by `packageId`; the package does not list them. */
export class PackageItem extends KeptItem {
  readonly kind = 'package';

  /** What it costs in the smallest unit of its currency (0: free). */
  get price(): number {
    return this.data.price ?? 0;
  }

  get isFree(): boolean {
    return this.price === 0;
  }

  get categories(): readonly string[] {
    return this.data.categories ?? [];
  }

  /** Where the package is found from: its own place, and those of the pictures in it (`pictureLocations`). */
  get places(): readonly Located[] {
    return [this.data, ...(this.data.pictureLocations ?? [])];
  }

  /** the person has got the package (the answer about them says so) */
  get had(): boolean {
    return !!this.data.had;
  }

  /**
   * **Whether the filter lets the package through.** It is looked for as a picture is: in one of the chosen categories (a category chosen finds its sub-categories too), with every word of the search text in its
   * words, in any language, and by who made it. It is a package, so **only when the kind Package is chosen or no kind is** (Picture and Ready jigsaw alone leave it out), and not when something is asked that a package can not have
   * (a size, a difficulty, a motive difficulty, being a favorite, solved or starred). With only what is followed, its account has to be (`followed`). Where it is from is its own place or that of any picture in it (`places`).
   */
  override matchesFilter(filter: Partial<JigsawQuery>, followed = false): boolean {
    if (filter.favorites || filter.solved || filter.starred || filter.sizes?.length || filter.difficulties?.length || filter.motives?.length) return false;
    if (filter.followed && !followed) return false;
    if (filter.kinds?.length && !filter.kinds.includes('package')) return false;
    if (filter.owners?.length && !filter.owners.includes(this.data.ownerUid ?? NO_OWNER)) return false;
    if (filter.locations?.length && !this.places.some((place) => Locations.matches(filter.locations!, place))) return false;
    if (filter.around && !this.places.some((place) => Locations.within(filter.around!, place))) return false;
    const tags = JigsawIndex.tagsOf(this.data.categories);
    return (!filter.categories?.length || filter.categories.some((key) => tags.includes(key))) && FeedItems.matches(this.data, filter.text ?? '');
  }

  get currency(): string {
    return this.data.currency ?? DEFAULT_CURRENCY;
  }

  action(): FeedAction {
    return { type: 'package', packageId: this.id };
  }

  protected override kindError(): string {
    const d = this.data;
    if (d.price !== undefined && (!Number.isInteger(d.price) || d.price < 0 || d.price > FEED_PRICE_MAX)) return REASONS.price;
    if (d.currency !== undefined && !/^[A-Z]{3}$/.test(d.currency)) return REASONS.currency;
    if (d.categories !== undefined && JigsawCategories.error(d.categories)) return JigsawCategories.error(d.categories);
    const located = Locations.error(d);
    if (located) return located;
    return '';
  }
}

/** The tiles that are kept: made from what is stored or what an author sent, checked, searched and shown. */
export class FeedItems {
  /** The reason a route is not allowed (a page of the site: it starts with one `/`), or ''. */
  static routeError(route: string | undefined): string {
    return route === undefined || /^\/(?!\/)[^\s]*$/.test(route) ? '' : 'A route is a page of the site: it starts with one /.';
  }

  /**
   * A tile as it is kept: only the known fields. A document from before the words were in every language (a title, words and a mark at the top) is read as the English words of its author. A
   * document that is no tile of a kept kind gives null.
   */
  static stored(raw: Record<string, unknown>): FeedItemData | null {
    const kind = raw['kind'];
    if (!STORED_FEED_KINDS.some((k) => k === kind)) return null;
    const masterLanguage = JigsawLanguages.is(raw['masterLanguage']) ? raw['masterLanguage'] : DEFAULT_LANGUAGE;
    let texts = FeedTexts.read(raw['texts']);
    if (!texts.length && text(raw['title'], FEED_TITLE_MAX)) {
      texts = FeedTexts.read([{ language: masterLanguage, title: raw['title'], text: raw['text'], label: raw['label'], by: 'author' }]); // from before the languages
    }
    const price = kind === 'package' ? whole(raw['price']) : undefined;
    return clean({
      id: typeof raw['id'] === 'string' ? raw['id'] : '',
      kind: kind as StoredFeedKind,
      masterLanguage,
      texts,
      sourceHash: text(raw['sourceHash'], 16),
      route: text(raw['route'], 200),
      link: text(raw['link'], 300),
      hasBody: kind === 'info' && raw['hasBody'] === true ? true : undefined, // only an information can be a post
      hasImages: kind === 'info' && raw['hasImages'] === true ? true : undefined,
      icon: kind === 'info' ? FeedItems.iconId(raw['icon']) : undefined,
      price: price !== undefined && price !== 0 ? price : undefined, // free is what none says (a price below 0 is kept, so `error()` can say it is wrong)
      currency: price !== undefined && price > 0 ? (text(raw['currency'], 3)?.toUpperCase() ?? DEFAULT_CURRENCY) : undefined,
      slot: whole(raw['slot']),
      from: whole(raw['from']),
      to: whole(raw['to']),
      categories: kind === 'package' && JigsawCategories.stored(raw['categories']).length ? JigsawCategories.stored(raw['categories']) : undefined, // only the known ones
      ...(kind === 'package' ? Locations.kept(raw) : {}),
      grade: Grades.kept(raw['grade']),
      visibility: JigsawVisibilities.kept(raw['visibility']), // public is what none says
      ownerUid: text(raw['ownerUid'], 128),
      createdAt: whole(raw['createdAt']),
      updatedAt: whole(raw['updatedAt']),
    });
  }

  /** The object of a kept tile. The kind decides which class it is; this is the one place that knows the kinds. */
  static of(data: FeedItemData): KeptItem {
    switch (data.kind) {
      case 'info':
        return new InfoItem(data);
      case 'offer':
        return new OfferItem(data);
      case 'package':
        return new PackageItem(data);
    }
  }

  /** The tiles to show at this time to this account (nobody: a visitor), as the objects: the ones that are right, whose time it is and that the account may see (a private one only to its owner, a hidden one to nobody). */
  static shown(documents: readonly Record<string, unknown>[], now: number, viewer?: string): KeptItem[] {
    return documents
      .map((d) => FeedItems.stored(d))
      .filter((d): d is FeedItemData => d !== null)
      .map((d) => FeedItems.of(d))
      .filter((item) => item.error() === '' && item.isShown(now) && item.isVisibleTo(viewer));
  }

  /**
   * What an author sent (the words in the master language, where it leads, the dates) put into the tile: a new tile, or the one that is changed. The master entry is the author's; **every other entry
   * is kept** (the AI's, which `toTranslate` says are out of date when the master words changed, and an author's own correction, which is never overwritten). The owner stays the one who made it.
   */
  static edited(before: FeedItemData | null, kind: StoredFeedKind, body: Record<string, unknown>, me: string | undefined, now: number): FeedItemData {
    const masterLanguage = JigsawLanguages.is(body['masterLanguage']) ? body['masterLanguage'] : (before?.masterLanguage ?? DEFAULT_LANGUAGE);
    const title = text(body['title'], FEED_TITLE_MAX) ?? '';
    // a post (an information with a text of its own): **the words of its tile are the beginning of its text** (`PostBodies.ingressOf`), so there is no short text to write; the tile cuts them to its room and says "Read more"
    const markdown = body['markdown'];
    const fromText = kind === 'info' && typeof markdown === 'string' ? PostBodies.ingressOf(markdown, FEED_TEXT_MAX, title) : '';
    const kept = kind === 'info' && before?.hasBody && typeof markdown !== 'string' ? FeedTexts.entryOf(before.texts, masterLanguage)?.text : undefined; // a save that does not send the text leaves the tile's words as they were
    const master: FeedText = clean({ language: masterLanguage, title, text: fromText || text(body['text'], FEED_TEXT_MAX) || kept, label: kind === 'offer' ? text(body['label'], FEED_LABEL_MAX) : undefined, by: 'author' as const });
    const others = (before?.texts ?? []).filter((t) => t.language !== masterLanguage);
    const own: Record<StoredFeedKind, readonly string[]> = { info: ['route'], offer: ['route', 'link'], package: ['price', 'currency', 'categories', 'location', 'place', 'point'] };
    const fields = [...own[kind], 'slot', 'from', 'to'];
    const sent = Object.fromEntries(fields.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));
    // a post: sending its text (`markdown`) makes it one, sending it empty takes the body away, and sending none leaves it as it is (a form that does not know the body cannot lose it)
    const hasBody = typeof markdown === 'string' ? !!markdown.trim() : before?.hasBody;
    return FeedItems.stored({
      ...sent,
      id: before?.id ?? '',
      kind,
      hasBody,
      hasImages: before?.hasImages, // set when an image is stored, never by a save of the form
      icon: kind === 'info' && body['icon'] !== undefined ? body['icon'] : before?.icon, // the form sends the id of the icon, or an empty one to take it away; a save that sends none leaves it
      masterLanguage,
      texts: [master, ...others],
      sourceHash: before?.sourceHash,
      grade: kind === 'package' ? before?.grade : body['grade'] !== undefined ? body['grade'] : before?.grade, // a package's class is set by an admin by itself (a save of the form keeps it); the class of information and of an offer is in its form (none sent leaves it)
      visibility: FeedItems.visibilityOf(body['visibility'], before),
      ownerUid: before?.ownerUid ?? me,
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    }) as FeedItemData;
  }

  /** The id of an image as it is kept (letters, digits, `-` and `_`, as the service makes them); anything else is no icon. */
  static iconId(value: unknown): string | undefined {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : undefined;
  }

  /** The reason the categories an author sent are not allowed (nothing sent is fine), or ''. Asked of what was sent, before it is cut to what is kept. */
  static categoriesError(value: unknown): string {
    return value === undefined ? '' : JigsawCategories.error(value);
  }

  /** The reason the text of a post an author sent is not allowed (nothing sent is fine), or ''. */
  static bodyError(value: unknown): string {
    return value === undefined ? '' : PostBodies.error(value);
  }

  /** The reason a visibility sent is not allowed (nothing sent is fine), or ''. */
  static visibilityError(value: unknown): string {
    return value === undefined || (JIGSAW_VISIBILITIES as readonly unknown[]).includes(value) ? '' : 'A tile is public, owner public, private or hidden.';
  }

  /** What an author chose (`everyone`, `owner` or `hidden`) as it is kept; nothing chosen is what the tile has, and **a new tile is private to begin with**, so its owner looks at it and makes it public when it is good. */
  private static visibilityOf(chosen: unknown, before: FeedItemData | null): FeedItemData['visibility'] {
    if (chosen === undefined) return before ? before.visibility : 'owner';
    return JigsawVisibilities.kept(chosen);
  }

  /** What is sent to a reader of one language: the words in the master language and in that language, not in the other twelve (the tile asks for what is missing). */
  static inLanguage<T extends { masterLanguage: string; texts: FeedText[] }>(data: T, language: string): T {
    return { ...data, texts: data.texts.filter((t) => t.language === data.masterLanguage || t.language === language) };
  }

  /** The languages the AI has to make words for: those with no entry, and those whose AI entry was made from other master words. An entry the author wrote is never in the list. */
  static toTranslate(data: FeedItemData): string[] {
    const master = FeedTexts.entryOf(data.texts, data.masterLanguage);
    if (!master) return [];
    const current = FeedTexts.hashOf(master) === data.sourceHash;
    return JIGSAW_LANGUAGES.map((l) => l.code).filter((code) => {
      if (code === data.masterLanguage) return false;
      const entry = FeedTexts.entryOf(data.texts, code);
      return !entry || (entry.by === 'ai' && !current);
    });
  }

  /** The tile with the words the AI made put in (`by: 'ai'`), and the fingerprint of the master words they were made from. */
  static withTranslations(data: FeedItemData, made: Record<string, FeedWords>): FeedItemData {
    const master = FeedTexts.entryOf(data.texts, data.masterLanguage);
    if (!master) return data;
    const language = new Set(Object.keys(made).filter((l) => JigsawLanguages.is(l) && l !== data.masterLanguage));
    const kept = data.texts.filter((t) => !language.has(t.language));
    const added = [...language].map((l) => ({ language: l, title: made[l].title, text: made[l].text, label: made[l].label, by: 'ai' as const }));
    return { ...data, texts: FeedTexts.read([...kept, ...added]), sourceHash: FeedTexts.hashOf(master) };
  }

  /** Whether the tile matches the words that were searched for: all of them, in any language of the tile (not the case of the letters). Nothing searched matches every tile. */
  static matches(data: FeedItemData, search: string): boolean {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = data.texts.map((t) => [t.title, t.text, t.label].filter(Boolean).join(' ')).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  }

  /**
   * **What whoever looks at a tile is sent of it: what is shown.** Never how it is published (the days it is shown from and to, its place and class, who sees it, when it was made and changed): that is for
   * whoever may change it, who reads it by the routes of the editor. Only its owner and an admin are told who sees it, and only an admin the class. Only the fields named here go out: a new one does not until it is added.
   */
  static publicOf(data: FeedItemData, me?: string, admin = false): FeedItemData {
    const shown = ['id', 'kind', 'masterLanguage', 'texts', 'route', 'link', 'hasBody', 'icon', 'price', 'currency', 'categories', 'location', 'place', 'point', 'ownerUid', 'pictureCount', 'coverIds', 'had'] as const;
    const out = Object.fromEntries(shown.filter((field) => data[field] !== undefined).map((field) => [field, data[field]])) as unknown as FeedItemData;
    if (admin && data.grade) out.grade = data.grade;
    // who sees it is told to who may change that: its owner (private and owner public) and an admin
    const own = !!me && data.ownerUid === me;
    return data.visibility && (admin || own) ? { ...out, visibility: data.visibility } : out;
  }

  /**
   * **Who may open the page of a post** (a tile with a body): `'shown'` when it is shown to this reader (public, its time, nothing wrong with it: the same as the feed), `'own'` for its owner and an admin when it is
   * not (private, not yet published, expired), and null for anybody else. **A hidden post is opened by nobody** (as a hidden package: it is kept in its owner's list, and put right in the editor), and a tile with no body is no post.
   */
  static postAccess(data: FeedItemData, now: number, me: string | undefined, admin: boolean): 'shown' | 'own' | null {
    if (data.kind !== 'info' || !data.hasBody || data.visibility === 'hidden') return null;
    if (FeedItems.shown([data as unknown as Record<string, unknown>], now, me).length) return 'shown';
    return !!me && !!data.ownerUid && FeedItems.mayChange(data, me, admin) ? 'own' : null;
  }

  /** **Who may write a tile of this kind**: information (a blog post) and an offer speak for the app, so they are an admin's alone; a package is what a publisher (or an admin) sells. */
  static mayWrite(kind: StoredFeedKind, level: UserLevel): boolean {
    return kind === 'package' ? UserLevels.mayPublish(level) : UserLevels.isAdmin(level);
  }

  /** Whether this account may change the tile: the one who made it, and an admin. A tile from before owners has none, and is anybody's who may publish. */
  static mayChange(data: FeedItemData, me: string | undefined, admin: boolean): boolean {
    return admin || !data.ownerUid || data.ownerUid === me;
  }
}
