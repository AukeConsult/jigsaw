import type { Sharp } from "sharp";
import { SHARE_CARD } from "../models";

// The picture of the preview of a posted link: the picture of the jigsaw on a card of the shape the social sites show, as a small JPEG. The pictures that are kept can be megabytes, which some sites do not
// show, and a tall one would be cut off by them. **A wide picture fills the card**, so it is as wide as the words under it: a little of its top and bottom is cut, evenly. A tall or square one, which would lose
// about half or more, is shown whole, and so is one wider than the card, which fills its width as it is.

/** What is round a picture that is shown whole and does not have the shape of the card. */
const BACKGROUND = "#eef1f6";
/** Kept under this when it can be: some sites leave out a big preview picture. */
const SMALL_ENOUGH = 300_000;
const QUALITIES = [82, 70, 55];
/** A picture with more pixels than this is not drawn (a small file can hold an enormous picture). */
export const MAX_PIXELS = 40_000_000;

/** The drawing library, loaded when a card is first made: the other calls of the API do not wait for it. */
export async function loadSharp() {
  const { default: sharp } = await import("sharp");
  sharp.cache(false); // the function has little memory, and a finished card is kept by who asked for it
  sharp.concurrency(1);
  return sharp;
}

/** A finished card as a JPEG, as good as it can be while small. */
export async function smallJpeg(picture: Sharp): Promise<Buffer> {
  let card = Buffer.alloc(0);
  for (const quality of QUALITIES) {
    card = await picture.clone().jpeg({ quality }).toBuffer();
    if (card.length <= SMALL_ENOUGH) break;
  }
  return card;
}

export async function shareCard(picture: Buffer): Promise<Buffer> {
  const sharp = await loadSharp();
  // the size as the picture is seen: a photo can be stored on its side
  const { width, height } = (await sharp(picture, { limitInputPixels: MAX_PIXELS }).metadata()).autoOrient;
  const fills = width > height && width / height < SHARE_CARD.width / SHARE_CARD.height;
  return smallJpeg(
    sharp(picture, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize(SHARE_CARD.width, SHARE_CARD.height, { fit: fills ? "cover" : "contain", background: BACKGROUND })
      .flatten({ background: BACKGROUND }),
  );
}
