import { Grades, KeptGrade } from './grade';
import { Puzzle } from './puzzle';
import { PlacedFigure, PlacedObject, STORE_LEFT } from './placed';
import { JigsawCategories } from './category';
import { GeoPoint, Locations } from './location';
import { DEFAULT_LANGUAGE, JigsawLanguages } from './language';
import { JigsawTexts, Translations } from './jigsaw-texts';
import { JigsawMotives, MotiveLevel } from './motive';
import { JigsawKind, JigsawKinds, PICTURE_MAX_SIDE } from './jigsaw-kind';
import { CutShape, CutShapes } from './cut-shape';
import { PictureVersions } from './picture-version';
import { REASONS, Reasons } from './reasons';

// A saved jigsaw: its settings, and the check of what comes from outside.

/** The Firestore collection that holds the jigsaws. */
export const JIGSAW = 'jigsaw';

/** The smallest and largest side of a jigsaw, in pixels. */
export const JIGSAW_MIN_SIDE = 1;
export const JIGSAW_MAX_SIDE = 10000;
export const JIGSAW_MAX_NAME = 60;
/** The longest name of the picture file that is kept with a jigsaw. */
export const JIGSAW_MAX_PICTURE_NAME = 200;
/** The longest description of a jigsaw (a few sentences about the picture). */
export const JIGSAW_MAX_DESCRIPTION = 500;
/** The grid: pixels between two grid points. 0 = no grid. */
export const JIGSAW_MAX_GRID = 1000;
/** The grid of a jigsaw that an older version saved before the grid was a setting: what it had then. */
const LEGACY_GRID = 5;

/** How many times the height of the picture area the store frame of a jigsaw is: its pieces are spread over it and it scrolls. */
export const STORE_HEIGHT_FACTOR = 3;

/** The furthest down a place on the board can be (the working area round the picture, which follows the screen). */
export const BOARD_MAX_PX = 2 * JIGSAW_MAX_SIDE;

/** who sees a jigsaw in the lists: everyone (public), its owner and its players (private), or only its owner in the list of the owner's own jigsaws (hidden) */
export type JigsawVisibility = 'everyone' | 'shared' | 'owner' | 'hidden';
export const JIGSAW_VISIBILITIES: readonly JigsawVisibility[] = ['everyone', 'shared', 'owner', 'hidden'];

/** What the kinds of visibility mean (what a document without one means is `everyone`). */
export class JigsawVisibilities {
  /** **Public** (`everyone`, which is also what none says): on the front page. Only an admin gives it (`UserLevels.visibilityError`). **Owner public** (`shared`) is found and played by others, and is not there. */
  static onFrontPage(visibility: string | undefined): boolean {
    return visibility === undefined || visibility === 'everyone';
  }

  /** what is stored of a visibility: nothing for public */
  static kept(value: unknown): 'shared' | 'owner' | 'hidden' | undefined {
    return value === 'shared' || value === 'owner' || value === 'hidden' ? value : undefined;
  }

  /** only its owner, and the players who have a round on it, may see it (private and hidden) */
  static restricted(visibility: string | undefined): boolean {
    return visibility === 'owner' || visibility === 'hidden';
  }

  /** others are shown it as a thing of its own: it is not private or hidden, and not in a package (which stands for it) */
  static listedAlone(item: { readonly visibility?: string; readonly packageId?: string }): boolean {
    return !item.packageId && !JigsawVisibilities.restricted(item.visibility);
  }

  /** **Nothing hidden is ever shared** (no Share, no Challenge, not by its owner either): not a hidden picture or jigsaw, and not a picture of a hidden package (`pack`: its package, when it is in one). */
  static noSharing(jigsaw: { visibility?: string }, pack?: { visibility?: string } | null): boolean {
    return jigsaw.visibility === 'hidden' || pack?.visibility === 'hidden';
  }
}

/** A jigsaw: a name and its size in pixels. */
export interface JigsawSpec {
  id: string;
  name: string;
  /** a jigsaw: who made it (the name of the author, as typed; without it, none is shown) */
  author?: string;
  /** a jigsaw: the UID of its owner, the user who is its author (chosen from the users; the API puts that user's name in `author`); without it, a jigsaw from before owners */
  ownerUid?: string;
  /** a jigsaw: `picture` is only a stored picture (the pieces and the difficulty are chosen in each round: no grid, store or snap range of its own); without it, a ready jigsaw (every document from before kinds) */
  kind?: JigsawKind;
  /** a jigsaw: who sees it: `everyone` (public, on the front page; also when it says nothing), `shared` (owner public: not on the front page), `owner` (private: its owner and its players) or `hidden` (only in the list of its owner's own jigsaws, nowhere else); the last two need an owner */
  visibility?: JigsawVisibility;
  /** a jigsaw: a clock counts how long each round takes (also when it says nothing: the default); `false` means no clock */
  timed?: boolean;
  /** a jigsaw: when its picture was last stored, which is part of the picture's address (`PictureVersions`); set by the service only */
  pictureAt?: number;
  /** a jigsaw: the name of the picture file it was made from (kept as information; not shown while playing) */
  pictureName?: string;
  /** a picture that belongs to a package: the id of the package (a package, `jigsaw-packages`, is a tile of the home page that holds pictures; they are linked by this and are not in the general list); none for an ordinary jigsaw */
  packageId?: string;
  /** a jigsaw: a few words about the picture, shown on its page (a place, a day, a memory; optional) */
  description?: string;
  /** a jigsaw: **its base language**, what its name and description are written in (a code of `JIGSAW_LANGUAGES`; **always stored**, English when none is said, and read as English for a picture saved before it was kept): set when it is made (the language of the user who made it) and the same ever after (see `JigsawTexts`) */
  language?: string;
  /** a jigsaw: its name and description in the other languages, made by the service from the words as written (see `JigsawTexts`); what a page sends of it is not used */
  translations?: Translations;
  /** a jigsaw: the keys of the categories it is in (see `JigsawCategories`; none when it says nothing, at most `CATEGORIES_MAX_PER_JIGSAW`) */
  categories?: string[];
  /** a jigsaw: where it is from, the code of a country or a continent (see `Locations`; none when it says nothing) */
  location?: string;
  /** a jigsaw: a region, a city or a spot in that country */
  place?: string;
  /** a jigsaw: a known spot, a street or a part of town (in the place, or in the country when it has no town) */
  spot?: string;
  /** a jigsaw: the point of the place or of the photo, rounded to about 10 km */
  point?: GeoPoint;
  /** a jigsaw: its class, A or B, set by an admin (see `Grades`; nothing is C). A save of the whole jigsaw keeps what is there */
  grade?: KeptGrade;
  /** a jigsaw: the motive difficulty, how hard the picture itself is to put together (see `JigsawMotives`; none when nobody has said it): a property of the jigsaw, not a category */
  motive?: MotiveLevel;
  /** horizontal size in pixels */
  width: number;
  /** vertical size in pixels */
  height: number;
  /** pixels between two grid points; 0 = no grid */
  gridSize: number;
  /** whether the grid points are shown (the grid size is kept when they are hidden) */
  gridVisible: boolean;
  /** the objects placed on the picture area */
  placed: PlacedObject[];
  /** a jigsaw: how wide its store frame is in pixels (without it, 0: no store; see `JigsawSettings.storeFrame`) */
  storeWidth?: number;
  /** a jigsaw, a game setting: the difficulty, how easy it is to make a piece click into place. The number only names the level (10 hard, 25 medium, 40 easy; the nearest is taken) and 0 means a piece never clicks; the distance each level gives is `SnapReach` (without it, `JigsawSettings.DEFAULT_SNAP_PERCENT`) */
  snapPercent?: number;
  /** what the tabs of a ready jigsaw look like (`CutShapes`); none: classic */
  cutShape?: CutShape;
  /** a jigsaw: how thick the frame around the picture area is, in pixels (0: no frame; without it, `JigsawSettings.DEFAULT_FRAME_WIDTH`); chosen when the jigsaw is made */
  frameWidth?: number;
  /** a jigsaw: how thick the line round each piece is, in pixels (0: none; without it, `JigsawSettings.DEFAULT_LINE_WIDTH`) */
  lineWidth?: number;
  /** a jigsaw: the colour of the line round each piece, as #rrggbb (without it, `JigsawSettings.DEFAULT_LINE_COLOR`) */
  lineColor?: string;
  /** a jigsaw: the background colour of the picture area inside the frame, as #rrggbb (without it, `JigsawSettings.DEFAULT_BACK_COLOR`) */
  backColor?: string;
  /** milliseconds since 1970 */
  createdAt: number;
  /** OUTPUT ONLY, never stored: nothing of it may be shared (`JigsawVisibilities.noSharing`), said by the API in the answers a page offers sharing from */
  noShare?: true;
}

/** What the page sends to make a jigsaw. */
export type JigsawInput = Pick<JigsawSpec, 'name' | 'author' | 'ownerUid' | 'kind' | 'visibility' | 'timed' | 'pictureAt' | 'pictureName' | 'packageId' | 'description' | 'categories' | 'location' | 'place' | 'spot' | 'point' | 'grade' | 'motive' | 'language' | 'translations' | 'width' | 'height' | 'gridSize' | 'gridVisible' | 'placed' | 'storeWidth' | 'snapPercent' | 'cutShape' | 'frameWidth' | 'lineWidth' | 'lineColor' | 'backColor'>;

/** The stored fields of a jigsaw except `placed` (the objects on its board, most of a big document) and the id: what a list that only names, counts or ranks jigsaws reads. A test keeps it in step with `JigsawInput`. */
export const JIGSAW_HEAD_FIELDS = ['name', 'author', 'ownerUid', 'kind', 'visibility', 'timed', 'pictureAt', 'pictureName', 'packageId', 'description', 'categories', 'location', 'place', 'spot', 'point', 'grade', 'motive', 'language', 'translations', 'width', 'height', 'gridSize', 'gridVisible', 'storeWidth', 'snapPercent', 'cutShape', 'frameWidth', 'lineWidth', 'lineColor', 'backColor', 'createdAt'] as const satisfies readonly (keyof JigsawInput | 'createdAt')[];

/** A jigsaw as it comes from outside (the page, the API): it checks itself. */
export class JigsawSettings {
  constructor(readonly input: { name?: unknown; author?: unknown; ownerUid?: unknown; kind?: unknown; visibility?: unknown; timed?: unknown; pictureAt?: unknown; pictureName?: unknown; packageId?: unknown; description?: unknown; categories?: unknown; location?: unknown; place?: unknown; spot?: unknown; point?: unknown; grade?: unknown; motive?: unknown; language?: unknown; translations?: unknown; width?: unknown; height?: unknown; gridSize?: unknown; gridVisible?: unknown; placed?: unknown; storeWidth?: unknown; snapPercent?: unknown; cutShape?: unknown; frameWidth?: unknown; lineWidth?: unknown; lineColor?: unknown; backColor?: unknown }) {}

  /**
   * A side of a jigsaw whose grid points are half a step in from the edge, made to fit the grid: a whole number of steps (at least one, at most
   * what a jigsaw can be), so the last row and column of points are as far from the far edge as the first are from the near one. No grid: as it is.
   */
  static fittedSide(side: number, grid: number): number {
    if (!(grid > 0) || !Number.isFinite(side)) return side;
    let steps = Math.max(1, Math.round(side / grid));
    while (steps > 1 && steps * grid > JIGSAW_MAX_SIDE) steps--;
    return steps * grid;
  }

  /**
   * The store of a jigsaw (where its pieces wait), as its places are counted: from `STORE_LEFT` across (not where it is drawn, the board decides that), as high
   * as `STORE_HEIGHT_FACTOR` times the height of the picture area and `storeWidth` wide; null when there is no store.
   */
  static storeFrame(height: number, storeWidth: number | undefined): { left: number; width: number; height: number } | null {
    return storeWidth && storeWidth > 0 ? { left: STORE_LEFT, width: storeWidth, height: STORE_HEIGHT_FACTOR * height } : null;
  }

  /** The room the board draws between the picture area and the store frame beside it: an eighth of a grid step (a tiny gap, so the frame is close to the picture). */
  static storeGap(grid: number): number {
    return Math.round(Math.max(0, grid) / 8);
  }

  /** Every place an object can have: on the picture area and round it, and in the store when there is one (one box, so an object is checked against it). */
  static extent(width: number, height: number, storeWidth: number | undefined): { width: number; height: number } {
    const store = JigsawSettings.storeFrame(height, storeWidth);
    return store ? { width: store.left + store.width, height: Math.max(store.height, BOARD_MAX_PX) } : { width, height };
  }

  /** How close a piece has to be dropped to its own grid point to click into place when the jigsaw says nothing: half a grid step (50 %). */
  static readonly DEFAULT_SNAP_PERCENT = 25;

  /** How thick the frame around the picture area of a jigsaw is when the jigsaw says nothing: 4 pixels, a frame that can be seen. */
  static readonly DEFAULT_FRAME_WIDTH = 4;
  /** The thickest frame, in pixels. */
  static readonly MAX_FRAME_WIDTH = 20;

  /** How thick the line round each piece is when the jigsaw says nothing: 1 pixel. */
  static readonly DEFAULT_LINE_WIDTH = 1;
  /** The thickest line round a piece, in pixels. */
  static readonly MAX_LINE_WIDTH = 6;
  /** The colour of the line round each piece when the jigsaw says nothing (drawn a little see-through). */
  static readonly DEFAULT_LINE_COLOR = '#212529';
  /** The background colour of the picture area of a jigsaw when the jigsaw says nothing: white. */
  static readonly DEFAULT_BACK_COLOR = '#ffffff';

  /** What is said when a change is refused because the jigsaw has been played. */
  static readonly PLAYED_MESSAGE = REASONS.played;

  /**
   * Whether a change of a jigsaw that has been played touches what every round of it shares: its size, its cut into pieces (the grid and the store), its difficulty or its
   * clock. A jigsaw that says nothing about its difficulty or clock has the default (the default difficulty, timed), so saying the default is not a change. Everything else
   * (the name, the description, the author, who sees it, the look) can still change.
   */
  static changesWhatPlayersShare(
    before: Pick<JigsawSpec, 'width' | 'height' | 'gridSize' | 'storeWidth' | 'snapPercent' | 'timed' | 'cutShape'> & { kind?: unknown },
    after: { width?: unknown; height?: unknown; gridSize?: unknown; storeWidth?: unknown; snapPercent?: unknown; timed?: unknown; cutShape?: unknown; kind?: unknown },
  ): boolean {
    return (
      JigsawKinds.of(after) !== JigsawKinds.of(before) ||
      after.width !== before.width ||
      after.height !== before.height ||
      after.gridSize !== before.gridSize ||
      (after.storeWidth ?? 0) !== (before.storeWidth ?? 0) ||
      (after.snapPercent ?? JigsawSettings.DEFAULT_SNAP_PERCENT) !== (before.snapPercent ?? JigsawSettings.DEFAULT_SNAP_PERCENT) ||
      (after.timed !== false) !== (before.timed !== false) ||
      CutShapes.of(after.cutShape) !== CutShapes.of(before.cutShape)
    );
  }

  /** The jigsaw as it is stored, for a jigsaw that is allowed (`error()` is ''): only the known fields, the name trimmed, the objects as `PlacedFigure.stored` gives them. */
  stored(): JigsawInput {
    const i = this.input;
    const picture = JigsawKinds.isPicture(i); // a picture has no grid, store or snap range: its rounds have them
    return {
      name: (i.name as string).trim(),
      ...(typeof i.author === 'string' && i.author.trim() ? { author: i.author.trim() } : {}),
      ...(typeof i.ownerUid === 'string' && i.ownerUid ? { ownerUid: i.ownerUid } : {}),
      ...(picture ? { kind: 'picture' as const } : {}), // a ready jigsaw is what none says
      ...(JigsawVisibilities.kept(i.visibility) ? { visibility: JigsawVisibilities.kept(i.visibility) } : {}), // `everyone` is what none says
      ...(i.timed === false ? { timed: false } : {}), // timed is what none says
      ...(PictureVersions.kept(i.pictureAt) ? { pictureAt: PictureVersions.kept(i.pictureAt) } : {}),
      ...(typeof i.pictureName === 'string' && i.pictureName.trim() ? { pictureName: i.pictureName.trim() } : {}),
      ...(typeof i.packageId === 'string' && i.packageId ? { packageId: i.packageId } : {}),
      ...(typeof i.description === 'string' && i.description.trim() ? { description: i.description.trim() } : {}),
      ...(JigsawCategories.stored(i.categories).length ? { categories: JigsawCategories.stored(i.categories) } : {}),
      ...Locations.kept(i),
      ...(Grades.kept(i.grade) ? { grade: Grades.kept(i.grade) } : {}), // C is what none says
      ...(JigsawMotives.is(i.motive) ? { motive: i.motive } : {}),
      language: JigsawLanguages.is(i.language) ? i.language : DEFAULT_LANGUAGE, // every picture has a base language: the one it was made with, English when none is said
      ...(JigsawTexts.stored(i.translations) ? { translations: JigsawTexts.stored(i.translations) } : {}),
      width: i.width as number,
      height: i.height as number,
      gridSize: picture ? 0 : (i.gridSize as number),
      gridVisible: picture ? false : (i.gridVisible as boolean),
      placed: picture ? [] : (i.placed as PlacedObject[]).map((p) => PlacedFigure.stored(p)),
      ...(i.storeWidth && !picture ? { storeWidth: i.storeWidth as number } : {}),
      ...(i.snapPercent !== undefined && !picture ? { snapPercent: i.snapPercent as number } : {}),
      ...(CutShapes.kept(i.cutShape) && !picture ? { cutShape: i.cutShape as CutShape } : {}),
      ...(i.frameWidth !== undefined ? { frameWidth: i.frameWidth as number } : {}),
      ...(i.lineWidth !== undefined ? { lineWidth: i.lineWidth as number } : {}),
      ...(i.lineColor !== undefined ? { lineColor: (i.lineColor as string).toLowerCase() } : {}),
      ...(i.backColor !== undefined ? { backColor: (i.backColor as string).toLowerCase() } : {}),
    };
  }

  /** A saved jigsaw as it is now: one that an older version saved lacked the grid (it gets the default, shown), and its objects are read as `PlacedFigure.fromStored` says. */
  static fromStored(id: string, doc: Partial<JigsawSpec>): JigsawSpec {
    return {
      id,
      name: doc.name ?? '',
      ...(doc.author ? { author: doc.author } : {}),
      ...(doc.ownerUid ? { ownerUid: doc.ownerUid } : {}),
      ...(JigsawKinds.isPicture(doc) ? { kind: 'picture' as const } : {}),
      ...(JigsawVisibilities.kept(doc.visibility) ? { visibility: JigsawVisibilities.kept(doc.visibility) } : {}),
      ...(doc.timed === false ? { timed: false } : {}),
      ...(PictureVersions.kept(doc.pictureAt) ? { pictureAt: doc.pictureAt } : {}),
      ...(doc.pictureName ? { pictureName: doc.pictureName } : {}),
      ...(doc.packageId ? { packageId: doc.packageId } : {}),
      ...(doc.description ? { description: doc.description } : {}),
      ...(JigsawCategories.stored(doc.categories).length ? { categories: JigsawCategories.stored(doc.categories) } : {}),
      ...Locations.kept(doc),
      ...(Grades.kept(doc.grade) ? { grade: Grades.kept(doc.grade) } : {}),
      ...(JigsawMotives.of(doc) ? { motive: JigsawMotives.of(doc) } : {}), // a motive difficulty that an older version kept among the categories is the property now
      language: JigsawLanguages.of(doc), // a document from before the base language was kept is English, as it always was read
      ...(JigsawTexts.stored(doc.translations) ? { translations: JigsawTexts.stored(doc.translations) } : {}),
      width: doc.width ?? 800,
      height: doc.height ?? 600,
      gridSize: doc.gridSize ?? LEGACY_GRID,
      gridVisible: doc.gridVisible ?? true,
      placed: (doc.placed ?? []).map((p) => PlacedFigure.fromStored(p)),
      ...(doc.storeWidth ? { storeWidth: doc.storeWidth } : {}),
      ...(doc.snapPercent !== undefined ? { snapPercent: doc.snapPercent } : {}),
      ...(CutShapes.kept(doc.cutShape) ? { cutShape: doc.cutShape } : {}),
      ...(doc.frameWidth !== undefined ? { frameWidth: doc.frameWidth } : {}),
      ...(doc.lineWidth !== undefined ? { lineWidth: doc.lineWidth } : {}),
      ...(doc.lineColor !== undefined ? { lineColor: doc.lineColor } : {}),
      ...(doc.backColor !== undefined ? { backColor: doc.backColor } : {}),
      createdAt: doc.createdAt ?? 0,
    };
  }

  /** The reason the jigsaw is not allowed, or '' when it is fine. */
  error(): string {
    const input = this.input;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) return REASONS.jigsawName;
    if (name.length > JIGSAW_MAX_NAME) return Reasons.say('nameLong', { max: JIGSAW_MAX_NAME });
    if (input.author !== undefined && (typeof input.author !== 'string' || input.author.trim().length > JIGSAW_MAX_NAME)) return `The author can be at most ${JIGSAW_MAX_NAME} characters.`;
    if (input.ownerUid !== undefined && (typeof input.ownerUid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.ownerUid))) return 'The owner must be the id of an account.';
    const kind = JigsawKinds.error(input.kind);
    if (kind) return kind;
    if (input.timed !== undefined && typeof input.timed !== 'boolean') return 'Timed is yes or no.';
    if (input.visibility !== undefined && !(JIGSAW_VISIBILITIES as readonly unknown[]).includes(input.visibility)) return 'A jigsaw is public, owner public, private or hidden.';
    if (JigsawVisibilities.restricted(input.visibility as string) && !input.ownerUid) return 'A private or hidden jigsaw needs an owner: choose the author from the accounts.';
    if (input.packageId !== undefined && (typeof input.packageId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.packageId))) return 'Not a package id.';
    if (input.pictureName !== undefined && (typeof input.pictureName !== 'string' || input.pictureName.trim().length > JIGSAW_MAX_PICTURE_NAME)) {
      return `The name of the picture file can be at most ${JIGSAW_MAX_PICTURE_NAME} characters.`;
    }
    if (input.description !== undefined && (typeof input.description !== 'string' || input.description.trim().length > JIGSAW_MAX_DESCRIPTION)) {
      return Reasons.say('descriptionLong', { max: JIGSAW_MAX_DESCRIPTION });
    }
    if (input.categories !== undefined) {
      const bad = JigsawCategories.error(input.categories);
      if (bad) return bad;
    }
    const located = Locations.error(input);
    if (located) return located;
    const grade = Grades.error(input.grade);
    if (grade) return grade;
    const motive = JigsawMotives.error(input.motive);
    if (motive) return motive;
    const language = JigsawLanguages.error(input.language);
    if (language) return language;
    for (const [label, value] of [['Width', input.width], ['Height', input.height]] as const) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < JIGSAW_MIN_SIDE || value > JIGSAW_MAX_SIDE) {
        return `${label} must be a whole number of pixels from ${JIGSAW_MIN_SIDE} to ${JIGSAW_MAX_SIDE}.`;
      }
    }
    const grid = input.gridSize;
    if (typeof grid !== 'number' || !Number.isInteger(grid) || grid < 0 || grid > JIGSAW_MAX_GRID) {
      return `The grid must be a whole number of pixels from 0 (no grid) to ${JIGSAW_MAX_GRID}.`;
    }
    if (typeof input.gridVisible !== 'boolean') return 'Say whether the grid is shown (true or false).';
    const store = input.storeWidth;
    if (store !== undefined && (typeof store !== 'number' || !Number.isInteger(store) || store < 0 || store > JIGSAW_MAX_SIDE)) {
      return `The store must be a whole number of pixels from 0 to ${JIGSAW_MAX_SIDE} wide.`;
    }
    const range = input.snapPercent;
    if (range !== undefined && (typeof range !== 'number' || !Number.isInteger(range) || range < 0 || range > 100)) {
      return 'The snap range must be a whole number from 0 (a piece never clicks into place) to 100: 10, 25 and 40 are the levels hard, medium and easy.';
    }
    if (input.cutShape !== undefined && !CutShapes.is(input.cutShape)) return 'Choose one of the shapes of the pieces.';
    const frame = input.frameWidth;
    if (frame !== undefined && (typeof frame !== 'number' || !Number.isInteger(frame) || frame < 0 || frame > JigsawSettings.MAX_FRAME_WIDTH)) {
      return `The frame must be a whole number of pixels from 0 (no frame) to ${JigsawSettings.MAX_FRAME_WIDTH}.`;
    }
    const lineWidth = input.lineWidth;
    if (lineWidth !== undefined && (typeof lineWidth !== 'number' || !Number.isInteger(lineWidth) || lineWidth < 0 || lineWidth > JigsawSettings.MAX_LINE_WIDTH)) {
      return `The line round the pieces must be a whole number of pixels from 0 (no line) to ${JigsawSettings.MAX_LINE_WIDTH}.`;
    }
    const lineColor = input.lineColor;
    if (lineColor !== undefined && (typeof lineColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(lineColor))) return 'The colour of the line round the pieces must be written as #rrggbb.';
    const back = input.backColor;
    if (back !== undefined && (typeof back !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(back))) return 'The background colour must be written as #rrggbb.';
    if (JigsawKinds.isPicture(input)) {
      if (Math.max(input.width as number, input.height as number) > PICTURE_MAX_SIDE) return `The picture can be at most ${PICTURE_MAX_SIDE} pixels on its longest side.`;
      if (grid !== 0 || store !== undefined || range !== undefined) return 'A picture has no grid, store or difficulty: the pieces and the difficulty are chosen in each game.';
      if (Array.isArray(input.placed) && input.placed.length > 0) return 'A picture has no pieces or objects of its own.';
    }
    const extent = JigsawSettings.extent(input.width as number, input.height as number, store);
    return Puzzle.validate(input.placed, extent.width, extent.height);
  }
}
