import { cssVar } from '../core/theme';
import { PictureCrop, Rotation, SourceRect } from '../models/shared/geometry';
import { MAX_ORIGINAL_BYTES, ORIGINAL_MAX_SIDE } from '../models/shared/jigsaw-kind';

/** The biggest picture the API keeps for a jigsaw (about 5 MB; a larger one is made smaller first). */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024 - 64 * 1024;

/** The longest side a picture is made first, in pixels. */
const FIRST_SIDE_PX = 2400;
/** How the quality of the jpeg goes down while the picture is still too big. */
const QUALITIES = [0.85, 0.7, 0.55, 0.4];

/** A cut made to lie inside the picture (the cut of the page is exact, this only keeps a rounding error from reaching outside). */
function inside(cut: SourceRect, width: number, height: number): SourceRect {
  const w = Math.min(cut.w, width);
  const h = Math.min(cut.h, height);
  return { w, h, x: Math.min(Math.max(0, cut.x), width - w), y: Math.min(Math.max(0, cut.y), height - h) };
}

/** A canvas with this part of the picture drawn on it, over the backdrop that see-through parts get (`styles.scss`). */
function drawing(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The picture cannot be drawn.');
  ctx.fillStyle = cssVar('--app-picture-backdrop', 'white');
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

const jpegOf = (canvas: HTMLCanvasElement, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/**
 * A copy of the picture turned by these degrees (to the right), as big as the box round it (`Rotation`) and no longer than `maxSide` on a side; `scale` is how many pixels of the copy one pixel of the picture
 * became. The picture itself is not changed.
 */
export async function rotatedPicture(bitmap: ImageBitmap, degrees: number, maxSide: number = ORIGINAL_MAX_SIDE): Promise<{ blob: Blob; width: number; height: number; scale: number }> {
  const box = Rotation.box(bitmap.width, bitmap.height, degrees);
  const scale = Math.min(1, maxSide / Math.max(box.w, box.h));
  const { canvas, ctx } = drawing(box.w * scale, box.h * scale);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(bitmap, (-bitmap.width * scale) / 2, (-bitmap.height * scale) / 2, bitmap.width * scale, bitmap.height * scale);
  const blob = await jpegOf(canvas, 0.92);
  if (!blob) throw new Error('The picture cannot be drawn.');
  return { blob, width: canvas.width, height: canvas.height, scale };
}

/**
 * **The picture as it is kept as the original**: all of it, no longer than `ORIGINAL_MAX_SIDE` on a side and at most `MAX_ORIGINAL_BYTES`. It is drawn anew, so what a camera writes into its files (where and when
 * the photo was taken) is not kept.
 */
export async function originalPicture(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  let side = Math.min(ORIGINAL_MAX_SIDE, Math.max(bitmap.width, bitmap.height));
  for (let round = 0; round < 6; round++, side = Math.round(side * 0.8)) {
    const scale = side / Math.max(bitmap.width, bitmap.height);
    const { canvas, ctx } = drawing(bitmap.width * scale, bitmap.height * scale);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.92, 0.85]) {
      const blob = await jpegOf(canvas, quality);
      if (blob && blob.size <= MAX_ORIGINAL_BYTES - 64 * 1024) return blob;
    }
  }
  throw new Error('The picture cannot be made small enough.');
}

/**
 * The picture made to fit the jigsaw: cut to the shape of the picture area (`width` : `height`: the cut the person found, or the middle of the picture, the way it covers the picture area) and
 * small enough to keep in the document of the jigsaw (a Firestore document holds at most 1 MiB): drawn as a jpeg at up to twice the size of the picture area
 * (and no more than the picture has), with less quality and then fewer pixels until it is at most `maxBytes`. Throws when it cannot be read or cannot
 * be made small enough.
 */
export async function fitPicture(file: Blob, width: number, height: number, maxBytes: number, cut?: SourceRect): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const shape = width > 0 && height > 0 ? width / height : bitmap.width / bitmap.height;
  // the part of the picture that is used: the cut that was found, or what covers the picture area: all of one side, the middle of the other
  const source = cut ? inside(cut, bitmap.width, bitmap.height) : PictureCrop.covering(bitmap.width, bitmap.height, shape);
  let side = Math.min(FIRST_SIDE_PX, Math.max(width, height) * 2, Math.max(source.w, source.h)); // the longest side of the result
  for (let round = 0; round < 6; round++, side = Math.round(side * 0.75)) {
    const scale = side / Math.max(source.w, source.h);
    const { canvas, ctx } = drawing(source.w * scale, source.h * scale);
    ctx.drawImage(bitmap, source.x, source.y, source.w, source.h, 0, 0, canvas.width, canvas.height);
    for (const quality of QUALITIES) {
      const blob = await jpegOf(canvas, quality);
      if (blob && blob.size <= maxBytes) return blob;
    }
  }
  throw new Error('The picture cannot be made small enough.');
}
