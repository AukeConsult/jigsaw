// The kind of a jigsaw entry: a ready jigsaw (cut into pieces when it is made, with its number of pieces and its difficulty fixed in the document) or a picture
// (only the stored picture: the pieces and the difficulty are chosen in each round).

/** `jigsaw`: a ready jigsaw (what a document that says nothing is); `picture`: only a picture, cut anew in each round. */
export type JigsawKind = 'jigsaw' | 'picture';
export const JIGSAW_KINDS: readonly JigsawKind[] = ['picture', 'jigsaw'];

/**
 * What the row "What it is" of a filter offers: the kinds of an entry, a package (a tile of the home page that holds pictures: it matches only when `package` is chosen or nothing is), `addedPackage`, **From my packages**: only the
 * pictures of the packages the person who asks has added, and `followed`, **From those I follow**: the pictures and packages of what that person follows (the service knows both, `JigsawSearch.matches`).
 */
export type FilterKind = JigsawKind | 'package' | 'addedPackage' | 'followed';
export const FILTER_KINDS: readonly FilterKind[] = ['picture', 'jigsaw', 'package', 'addedPackage', 'followed'];

/** How wide the stored picture of a picture entry is to begin with, in pixels (its height follows the shape of the picture). */
export const PICTURE_DEFAULT_WIDTH = 1200;
/** The longest side of the original that is kept of a picture (the whole one it is cut from), in pixels, and the most bytes it may be. */
export const ORIGINAL_MAX_SIDE = 4000;
export const MAX_ORIGINAL_BYTES = 10 * 1024 * 1024;
/** The longest side of the picture of a picture entry, in pixels (rounds are cut from it, so it is sharp enough, and a file stays small). */
export const PICTURE_MAX_SIDE = 2000;
/** The longest side of the small copy of a picture, in pixels, which the tiles and lists show: sharp enough for a big tile on a fine screen, and a small part of the whole file. */
export const THUMB_MAX_SIDE = 640;

/** The rules of the kinds. One place, so the forms, the pages, the search and the API cannot disagree. */
export class JigsawKinds {
  /** Whether this is a kind. */
  static is(value: unknown): value is JigsawKind {
    return JIGSAW_KINDS.includes(value as JigsawKind);
  }

  /** Whether this is a choice of the row Type of a filter: a kind, or a package. */
  static isFilter(value: unknown): value is FilterKind {
    return FILTER_KINDS.includes(value as FilterKind);
  }

  /** The kind a document has: `picture` when it says so, else a ready jigsaw (every document from before kinds). */
  static of(doc: { kind?: unknown }): JigsawKind {
    return doc.kind === 'picture' ? 'picture' : 'jigsaw';
  }

  /** Whether the entry is only a picture. */
  static isPicture(doc: { kind?: unknown }): boolean {
    return JigsawKinds.of(doc) === 'picture';
  }

  /**
   * The size the stored picture of a picture entry gets from the picture it is made of: `PICTURE_DEFAULT_WIDTH` wide (not wider than the picture itself), as high as the shape of the
   * picture says, and never more than `PICTURE_MAX_SIDE` on its longest side (a tall picture is made smaller to fit). Whole pixels, at least 1.
   */
  static pictureSize(pictureWidth: number, pictureHeight: number): { width: number; height: number } {
    const shape = Math.max(1, pictureWidth) / Math.max(1, pictureHeight);
    let width = Math.min(PICTURE_DEFAULT_WIDTH, Math.max(1, pictureWidth));
    let height = width / shape;
    const scale = Math.min(1, PICTURE_MAX_SIDE / Math.max(width, height));
    width *= scale;
    height *= scale;
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
  }

  /** The reason a kind is not allowed, or '' (none is fine: a ready jigsaw). */
  static error(value: unknown): string {
    return value === undefined || JigsawKinds.is(value) ? '' : 'A jigsaw entry is a ready jigsaw or a picture.';
  }
}
