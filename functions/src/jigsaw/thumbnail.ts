import { THUMB_MAX_SIDE } from "../models";

// The small copy of a picture, which the tiles and lists show in place of the whole one. It is made when it is first asked for, **one at a time**: the function has little memory, and a page of tiles asks
// for many at once.

/** A picture with more pixels than this is not drawn (a small file can hold an enormous picture). */
const MAX_PIXELS = 40_000_000;

let turn: Promise<unknown> = Promise.resolve();

export function thumbnail(picture: Buffer): Promise<Buffer> {
  const made = turn.then(async () => {
    // loaded when a copy is first made: the other calls of the API do not wait for it
    const { default: sharp } = await import("sharp");
    sharp.cache(false);
    sharp.concurrency(1);
    return sharp(picture, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize(THUMB_MAX_SIDE, THUMB_MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }) // a JPEG has no see-through parts
      .jpeg({ quality: 80 })
      .toBuffer();
  });
  turn = made.catch(() => undefined);
  return made;
}
