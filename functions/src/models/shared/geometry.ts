// Plain geometry on the picture area: points, boxes, and the part of a picture a frame shows. Nothing here knows about objects.

export interface Point {
  x: number;
  y: number;
}

/** A rectangle in pixels of the picture area. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A part of a picture, in the pixels of the picture. */
export interface SourceRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A picture turned by an angle in degrees (to the right). */
export class Rotation {
  /** how big the drawing of a turned picture is: the box round it */
  static box(w: number, h: number, degrees: number): { w: number; h: number } {
    const a = (degrees * Math.PI) / 180;
    const sin = Math.abs(Math.sin(a));
    const cos = Math.abs(Math.cos(a));
    return { w: w * cos + h * sin, h: w * sin + h * cos };
  }

  /** the biggest upright rectangle that lies wholly on the turned picture, in the middle of its box: what a cut starts as, so no empty corner is in it */
  static inner(w: number, h: number, degrees: number): SourceRect {
    const a = (degrees * Math.PI) / 180;
    const sin = Math.abs(Math.sin(a));
    const cos = Math.abs(Math.cos(a));
    const short = Math.min(w, h);
    let width: number;
    let height: number;
    if (short <= 2 * sin * cos * Math.max(w, h) || Math.abs(sin - cos) < 1e-10) {
      const half = short / 2;
      [width, height] = w >= h ? [half / sin, half / cos] : [half / cos, half / sin];
    } else {
      const twice = cos * cos - sin * sin;
      [width, height] = [(w * cos - h * sin) / twice, (h * cos - w * sin) / twice];
    }
    const box = Rotation.box(w, h, degrees);
    return { x: (box.w - width) / 2, y: (box.h - height) / 2, w: width, h: height };
  }
}

/** A corner of a cut of free shape. */
export type CropCorner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * **A cut of free shape**: any rectangle of the picture, in its pixels, made by dragging its corners, or all of it by its middle. It stays inside the picture and is never smaller than a tenth of a side, so it can
 * still be taken hold of. It begins as the whole picture.
 */
export class FreeCrop {
  static readonly LEAST = 0.1;

  constructor(
    readonly naturalW: number,
    readonly naturalH: number,
    readonly rect: SourceRect = { x: 0, y: 0, w: naturalW, h: naturalH },
  ) {}

  private with(rect: SourceRect): FreeCrop {
    return new FreeCrop(this.naturalW, this.naturalH, rect);
  }

  /** the whole rectangle moved by this much (in picture pixels), as far as it can go */
  moved(dx: number, dy: number): FreeCrop {
    const clamp = (v: number, high: number) => Math.min(high, Math.max(0, v));
    return this.with({ ...this.rect, x: clamp(this.rect.x + dx, this.naturalW - this.rect.w), y: clamp(this.rect.y + dy, this.naturalH - this.rect.h) });
  }

  /** this corner moved by this much; the opposite corner stays where it is */
  cornered(corner: CropCorner, dx: number, dy: number): FreeCrop {
    const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
    const least = { w: this.naturalW * FreeCrop.LEAST, h: this.naturalH * FreeCrop.LEAST };
    let left = this.rect.x;
    let top = this.rect.y;
    let right = left + this.rect.w;
    let bottom = top + this.rect.h;
    if (corner.endsWith('w')) left = clamp(left + dx, 0, right - least.w);
    else right = clamp(right + dx, left + least.w, this.naturalW);
    if (corner.startsWith('n')) top = clamp(top + dy, 0, bottom - least.h);
    else bottom = clamp(bottom + dy, top + least.h, this.naturalH);
    return this.with({ x: left, y: top, w: right - left, h: bottom - top });
  }
}

/**
 * A picture seen through a frame (the shape of the picture area): it covers the frame at least, and can be zoomed in and dragged inside the frame to find the
 * right cut. Never changes: moving or zooming gives a new one. `x` and `y` are where the top left corner of the picture is in the frame (never so that
 * the frame shows something outside the picture).
 */
export class PictureCrop {
  /** the most the picture can be zoomed in, as a multiple of the size it just covers the frame with */
  static readonly MAX_ZOOM = 4;

  readonly x: number;
  readonly y: number;
  readonly zoom: number;

  constructor(
    readonly frameW: number,
    readonly frameH: number,
    readonly naturalW: number,
    readonly naturalH: number,
    zoom = 1,
    x?: number,
    y?: number,
  ) {
    this.zoom = Math.min(PictureCrop.MAX_ZOOM, Math.max(1, zoom));
    // no further out than the frame is covered, no further in than the corner of the frame
    const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
    this.x = clamp(x ?? (frameW - this.imageW) / 2, frameW - this.imageW, 0);
    this.y = clamp(y ?? (frameH - this.imageH) / 2, frameH - this.imageH, 0);
  }

  /**
   * The cut a picture gets by itself, before anybody adjusts it: the biggest part of it with this shape (width / height), round the middle of the picture. For an earlier cut that is to get another shape: round
   * `centre` (where it had its middle, as far as the picture reaches) and zoomed in as much (`zoom`).
   */
  static covering(naturalW: number, naturalH: number, shape: number, centre: { x: number; y: number } = { x: naturalW / 2, y: naturalH / 2 }, zoom = 1): SourceRect {
    const w = Math.min(naturalW, naturalH * shape) / Math.max(1, zoom);
    const h = Math.min(naturalH, naturalW / shape) / Math.max(1, zoom);
    const clamp = (v: number, high: number) => Math.min(high, Math.max(0, v));
    return { x: clamp(centre.x - w / 2, naturalW - w), y: clamp(centre.y - h / 2, naturalH - h), w, h };
  }

  /** how many frame pixels one pixel of the picture is: just covering the frame, times the zoom */
  get scale(): number {
    return Math.max(this.frameW / this.naturalW, this.frameH / this.naturalH) * this.zoom;
  }

  /** the picture as it is drawn in the frame, in frame pixels */
  get imageW(): number {
    return this.naturalW * this.scale;
  }

  get imageH(): number {
    return this.naturalH * this.scale;
  }

  /** the same picture dragged by this much (in frame pixels), as far as it can go */
  moved(dx: number, dy: number): PictureCrop {
    return new PictureCrop(this.frameW, this.frameH, this.naturalW, this.naturalH, this.zoom, this.x + dx, this.y + dy);
  }

  /** the picture zoomed to this (1 covers the frame, up to `MAX_ZOOM`), the point of the picture under (`aroundX`, `aroundY`) in the frame staying where it is */
  zoomed(zoom: number, aroundX = this.frameW / 2, aroundY = this.frameH / 2): PictureCrop {
    const next = Math.min(PictureCrop.MAX_ZOOM, Math.max(1, zoom));
    const ratio = (Math.max(this.frameW / this.naturalW, this.frameH / this.naturalH) * next) / this.scale;
    return new PictureCrop(this.frameW, this.frameH, this.naturalW, this.naturalH, next, aroundX - (aroundX - this.x) * ratio, aroundY - (aroundY - this.y) * ratio);
  }

  /** the same cut in a frame of another size (of the same shape: the window was turned or resized) */
  resized(frameW: number, frameH: number): PictureCrop {
    const k = frameW / this.frameW;
    return new PictureCrop(frameW, frameH, this.naturalW, this.naturalH, this.zoom, this.x * k, this.y * k);
  }

  /** what the frame shows, as a part of the picture in its own pixels: the cut */
  source(): SourceRect {
    return { x: -this.x / this.scale + 0, y: -this.y / this.scale + 0, w: this.frameW / this.scale, h: this.frameH / this.scale }; // + 0: not -0
  }
}
