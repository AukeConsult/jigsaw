import type { Sharp } from "sharp";
import { SHARE_CARD } from "../models";
import { MAX_PIXELS, loadSharp, smallJpeg } from "./share-card";

// The picture of the preview of a shared account (`/s/u/<account>`): a head page of it. A panel with the account's own picture (a person when it has none), its name and what it wrote about itself, and under it the
// newest pictures others see of it. **The words are drawn with the fonts of the server, and a server without any draws every letter as the same box: then the card has no words** (the title and the text of the
// preview say them anyway, under the picture on every social site).

export interface AccountCardContent {
  name: string;
  about: string;
  /** the account's own picture */
  face: Buffer | null;
  /** the pictures others see of it, the newest first */
  pictures: readonly Buffer[];
}

/** How many of its pictures the card shows. */
export const ACCOUNT_CARD_PICTURES = 4;

const MARGIN = 40;
const WIDE = SHARE_CARD.width - 2 * MARGIN;
const GAP = 16;
const FACE = 170;
const TILE = 270;
const NAME = { font: "sans bold 56", colour: "#11447f", lines: 1 };
const ABOUT = { font: "sans 30", colour: "#333a41", lines: 2 };
const BRAND = { font: "sans bold 24", colour: "#11447f", lines: 1 };
type Style = typeof NAME;

const svg = (width: number, height: number, inside: string): Buffer => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${inside}</svg>`);
/** text as Pango markup takes it */
const markup = (text: string): string => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function accountCard({ name, about, face, pictures }: AccountCardContent): Promise<Buffer> {
  const sharp = await loadSharp();
  const write = (text: string, style: Style, width: number) =>
    sharp({ text: { text: `<span foreground="${style.colour}">${markup(text)}</span>`, font: style.font, width, rgba: true, wrap: "word-char" } }).png().toBuffer({ resolveWithObject: true });
  /** the text in as many lines as it may have, cut short with … when it needs more */
  const fitted = async (text: string, style: Style, width: number) => {
    const line = (await write("Åg", style, width)).info.height;
    let made = await write(text, style, width);
    for (let cut = text; made.info.height > line * (style.lines + 0.6) && cut.length > 4; ) {
      cut = cut.slice(0, Math.floor(cut.length * 0.85)).trimEnd();
      made = await write(`${cut}…`, style, width);
    }
    return made;
  };
  // without fonts every letter is as wide as any other (or nothing can be written at all)
  const words = await Promise.all([write("iiiiiiii", ABOUT, WIDE), write("WWWWWWWW", ABOUT, WIDE)]).then(
    ([narrow, broad]) => narrow.info.width < broad.info.width,
    () => false,
  );

  /** a picture cut to a box with round corners */
  const boxed = async (data: Buffer, width: number, height: number, radius: number): Promise<Buffer> =>
    sharp(await sharp(data, { limitInputPixels: MAX_PIXELS }).rotate().resize(width, height, { fit: "cover" }).png().toBuffer())
      .ensureAlpha()
      .composite([{ input: svg(width, height, `<rect width="${width}" height="${height}" rx="${radius}" fill="#fff"/>`), blend: "dest-in" }])
      .png()
      .toBuffer();

  const shown = pictures.slice(0, ACCOUNT_CARD_PICTURES);
  const panel = shown.length ? { top: MARGIN, height: 250 } : { top: 165, height: 300 };
  const faceAt = { left: words ? MARGIN * 2 : (SHARE_CARD.width - FACE) / 2, top: panel.top + (panel.height - FACE) / 2 };
  const parts: { input: Buffer; left: number; top: number }[] = [
    {
      input: face
        ? await boxed(face, FACE, FACE, FACE / 2)
        : svg(FACE, FACE, `<circle cx="85" cy="85" r="85" fill="#d7e6f5"/><circle cx="85" cy="66" r="32" fill="#1f5fa8"/><path d="M29 148c4-33 27-46 56-46s52 13 56 46c-15 14-35 22-56 22s-41-8-56-22z" fill="#1f5fa8"/>`),
      ...faceAt,
    },
  ];

  if (words) {
    const left = faceAt.left + FACE + MARGIN;
    const width = SHARE_CARD.width - MARGIN * 2 - left;
    const [title, text] = [await fitted(name, NAME, width), about ? await fitted(about, ABOUT, width) : null];
    const top = Math.round(panel.top + (panel.height - title.info.height - (text ? text.info.height + 24 : 0)) / 2);
    parts.push({ input: title.data, left, top });
    if (text) parts.push({ input: text.data, left, top: top + title.info.height + 24 });
    const brand = await fitted("Karin's jigsaw", BRAND, WIDE);
    parts.push({ input: brand.data, left: SHARE_CARD.width - MARGIN - brand.info.width, top: SHARE_CARD.height - 8 - brand.info.height });
  }

  const tile = Math.floor((WIDE - GAP * (shown.length - 1)) / (shown.length || 1));
  for (const [i, picture] of shown.entries()) parts.push({ input: await boxed(picture, tile, TILE, 20), left: MARGIN + i * (tile + GAP), top: panel.top + panel.height + 20 });

  const ground = svg(
    SHARE_CARD.width,
    SHARE_CARD.height,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6f0fa"/><stop offset="1" stop-color="#b4cdea"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><rect x="${MARGIN}" y="${panel.top}" width="${WIDE}" height="${panel.height}" rx="28" fill="#fff" fill-opacity="0.92"/>`,
  );
  const drawn: Sharp = sharp(await sharp(ground).composite(parts).png().toBuffer());
  return smallJpeg(drawn);
}
