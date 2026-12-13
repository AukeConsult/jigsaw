import { THUMB_MAX_SIDE } from "../models";
import { MAX_PIXELS, loadSharp } from "./share-card";

// The small copy of a picture, which the tiles and lists show in place of the whole one. It is made when it is first asked for, **one at a time**: the function has little memory, and a page of tiles asks
// for many at once.

let turn: Promise<unknown> = Promise.resolve();

export function thumbnail(picture: Buffer): Promise<Buffer> {
  const made = turn.then(async () => {
    const sharp = await loadSharp();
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
