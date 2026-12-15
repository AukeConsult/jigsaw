// Where a photo was taken, when the camera wrote it into the file (the GPS part of the Exif data of a JPEG). It is read on the person's own device, before the picture is drawn anew (which takes all the
// camera wrote away), rounded, and only used when the person says so. Many files have none: phones often leave it out when a photo is picked in a browser.

import { GeoPoint, Locations, PHOTO_DECIMALS } from './location';

const GPS_POINTER = 0x8825;

export class PhotoPosition {
  /** The rounded position in the file, or null when it has none (or is no JPEG, or is damaged). */
  static read(file: ArrayBuffer): GeoPoint | null {
    try {
      const view = new DataView(file);
      if (view.getUint16(0) !== 0xffd8) return null;
      for (let at = 2; at + 4 <= view.byteLength; ) {
        const marker = view.getUint16(at);
        if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) return null; // the picture itself begins: there was none
        // an APP1 segment that starts "Exif\0\0"; the TIFF data follows
        if (marker === 0xffe1 && at + 10 <= view.byteLength && view.getUint32(at + 4) === 0x45786966 && view.getUint16(at + 8) === 0) return PhotoPosition.fromTiff(view, at + 10);
        at += 2 + view.getUint16(at + 2);
      }
      return null;
    } catch {
      return null; // (a part that is not there)
    }
  }

  private static fromTiff(view: DataView, start: number): GeoPoint | null {
    const order = view.getUint16(start);
    if (order !== 0x4949 && order !== 0x4d4d) return null;
    const little = order === 0x4949;
    const u16 = (at: number) => view.getUint16(start + at, little);
    const u32 = (at: number) => view.getUint32(start + at, little);
    /** the entries of a directory, by their tag: where each entry is */
    const entries = (at: number) => new Map(Array.from({ length: u16(at) }, (_, i) => [u16(at + 2 + i * 12), at + 2 + i * 12] as const));

    const pointer = entries(u32(4)).get(GPS_POINTER);
    if (pointer === undefined) return null;
    const gps = entries(u32(pointer + 8));
    const [northRef, north, eastRef, east] = [1, 2, 3, 4].map((tag) => gps.get(tag));
    if (northRef === undefined || north === undefined || eastRef === undefined || east === undefined) return null;
    /** degrees, minutes and seconds, each a fraction */
    const degrees = (entry: number) => {
      const at = u32(entry + 8);
      const fraction = (i: number) => u32(at + i * 8) / u32(at + i * 8 + 4);
      return fraction(0) + fraction(1) / 60 + fraction(2) / 3600;
    };
    const sign = (entry: number, negative: string) => (String.fromCharCode(view.getUint8(start + entry + 8)) === negative ? -1 : 1);
    const lat = degrees(north) * sign(northRef, 'S');
    const lon = degrees(east) * sign(eastRef, 'W');
    // (0, 0 is what a camera with no position writes)
    return lat === 0 && lon === 0 ? null : (Locations.rounded({ lat, lon }, PHOTO_DECIMALS) ?? null);
  }
}
