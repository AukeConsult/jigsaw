import { Component, HostListener, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { takenByAnother } from '../../core/one-pointer';
import { cssNumber } from '../../core/theme';
import { CropCorner, FreeCrop, PictureCrop, Rotation, SourceRect } from '../../models/shared/geometry';
import { ScreenShape } from '../../models/shared/screen-shape';
import { rotatedPicture } from '../fit-picture';

/** The most room the picture gets on the window, in pixels (it is made as big as it can be in this). */
const MAX_FRAME_W = 720;
const MAX_FRAME_H = 460;
/** What the window needs round the picture, in pixels: above and below it (title, help, turning, buttons); beside it on a low screen (padding, gap, corners); and the zoom slider under a frame. */
const AROUND_TALL = 300;
const AROUND_LOW = { w: 76, h: 60 };
const ZOOM_ROW = 40;
/** The longest side of the picture the window works on: big enough to see, small enough to turn at once. */
const PREVIEW_SIDE = 1400;

/** What was chosen: the part that is used, in the pixels of the picture it was cut from; `picture` is that picture when it was turned (null: the one that was given). */
export interface CropChoice {
  rect: SourceRect;
  picture: File | null;
}

/**
 * Where the person finds the right cut of a picture, and **turns it**. Two ways: **free** (a picture: its corners are dragged to any rectangle, by its middle it is moved, and it is turned a quarter at a time and
 * straightened by degrees) and **a frame of a given shape** (a ready jigsaw, whose pieces need the shape: the picture is dragged inside the frame and zoomed, and turned a quarter at a time). Turning is done on a copy
 * (`rotatedPicture`): the picture that was given is not changed. "Use this cut" tells which part is used; nothing is cut here.
 */
@Component({
  selector: 'app-picture-cropper',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('jigsawCropper')],
  templateUrl: './picture-cropper.html',
})
export class PictureCropper {
  /** the picture that is cut */
  readonly file = input.required<File>();
  /** the size of the picture area: the frame has its shape (not with `free`) */
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** the cut may have any shape, and the picture may be straightened by degrees */
  readonly free = input(false);

  readonly use = output<CropChoice>();
  readonly cancel = output<void>();

  readonly failed = signal(false);
  readonly working = signal(false);
  /** the quarter turns to the right, and the degrees it is straightened by */
  readonly turns = signal(0);
  readonly straight = signal(0);
  protected readonly angle = computed(() => this.turns() * 90 + this.straight());

  private readonly bitmap = signal<ImageBitmap | null>(null);
  /** the picture as the window shows it, turned (null until it is read) */
  readonly view = signal<{ url: string; w: number; h: number; scale: number } | null>(null);
  /** the cut of a given shape, or the one of free shape (in the pixels of `view`) */
  readonly crop = signal<PictureCrop | null>(null);
  readonly freeCrop = signal<FreeCrop | null>(null);

  /** the size of the window, measured again when it is turned or resized */
  private readonly screen = signal({ width: window.innerWidth, height: window.innerHeight });

  /** the room the picture has: beside the words and buttons on a low and wide screen, between them on another (the two layouts of `.crop-sides` in styles.scss) */
  private readonly room = computed(() => {
    const { width, height } = this.screen();
    const most = height * 0.96; // the window is never higher than this (styles.scss)
    const low = ScreenShape.lowAndWide(width, height, cssNumber('--app-low-screen', 600));
    const w = low ? width * 0.96 - cssNumber('--app-crop-side', 304) - AROUND_LOW.w : width - 80;
    const h = low ? most - AROUND_LOW.h - (this.free() ? 0 : ZOOM_ROW) : most - AROUND_TALL;
    return { w: Math.min(MAX_FRAME_W, w), h: Math.max(120, Math.min(MAX_FRAME_H, h)) };
  });

  /** how big the frame is on the page: the shape of the picture area, as big as fits in the room */
  readonly frame = computed(() => {
    const k = Math.min(this.room().w / this.width(), this.room().h / this.height());
    return { w: Math.max(40, Math.round(this.width() * k)), h: Math.max(30, Math.round(this.height() * k)) };
  });

  /** free: how many pixels of the page one pixel of the view is, so the whole picture fits */
  readonly shown = computed(() => {
    const v = this.view();
    return v ? Math.min(this.room().w / v.w, this.room().h / v.h, 1) : 1;
  });

  /** by which pointer something was grabbed, what of the cut it holds, and where that pointer was */
  private grab: { id: number; type: string; corner: CropCorner | null; x: number; y: number } | null = null;
  private ticket = 0;

  constructor() {
    effect(() => {
      const file = this.file();
      untracked(() => {
        this.failed.set(false);
        this.turns.set(0);
        this.straight.set(0);
        this.bitmap.set(null);
        createImageBitmap(file).then(
          (bitmap) => this.bitmap.set(bitmap),
          () => this.failed.set(true),
        );
      });
    });
    // the picture is drawn again, turned, when it or the angle changes: the cut then starts over
    effect(() => {
      const bitmap = this.bitmap();
      const angle = this.angle();
      if (bitmap) untracked(() => void this.show(bitmap, angle));
    });
    effect((onCleanup) => {
      const v = this.view();
      onCleanup(() => v && URL.revokeObjectURL(v.url));
    });
  }

  private async show(bitmap: ImageBitmap, angle: number): Promise<void> {
    const ticket = ++this.ticket;
    try {
      const turned = await rotatedPicture(bitmap, angle, PREVIEW_SIDE);
      if (ticket !== this.ticket) return;
      this.view.set({ url: URL.createObjectURL(turned.blob), w: turned.width, h: turned.height, scale: turned.scale });
      if (this.free()) {
        // (turned by degrees, the corners of the drawing are empty: the cut starts inside the picture)
        const own = { w: bitmap.width * turned.scale, h: bitmap.height * turned.scale };
        this.freeCrop.set(new FreeCrop(turned.width, turned.height, Rotation.inner(own.w, own.h, angle)));
      } else {
        const frame = this.frame();
        this.crop.set(new PictureCrop(frame.w, frame.h, turned.width, turned.height));
      }
    } catch {
      if (ticket === this.ticket) this.failed.set(true);
    }
  }

  /** the window was turned or resized: the picture is fitted again, and a cut in a frame stays the same cut */
  @HostListener('window:resize')
  protected fitAgain(): void {
    this.screen.set({ width: window.innerWidth, height: window.innerHeight });
    const frame = this.frame();
    this.crop.update((c) => c?.resized(frame.w, frame.h) ?? null);
  }

  /** a quarter turn to the left or the right */
  turn(by: -1 | 1): void {
    this.turns.set((this.turns() + by + 4) % 4);
  }

  startDrag(event: PointerEvent, corner: CropCorner | null = null): void {
    event.stopPropagation();
    if (!this.view() || takenByAnother(this.grab, event)) return;
    this.grab = { id: event.pointerId, type: event.pointerType, corner, x: event.clientX, y: event.clientY };
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      /* not an active pointer */
    }
  }

  drag(event: PointerEvent): void {
    const grab = this.grab;
    if (grab?.id !== event.pointerId) return;
    const dx = event.clientX - grab.x;
    const dy = event.clientY - grab.y;
    this.grab = { ...grab, x: event.clientX, y: event.clientY };
    if (!this.free()) return void this.crop.update((c) => c?.moved(dx, dy) ?? null);
    const k = this.shown();
    this.freeCrop.update((c) => (c ? (grab.corner ? c.cornered(grab.corner, dx / k, dy / k) : c.moved(dx / k, dy / k)) : null));
  }

  endDrag(event: PointerEvent): void {
    if (this.grab?.id === event.pointerId) this.grab = null;
  }

  /** the wheel zooms the picture around the pointer (in a frame) */
  wheel(event: WheelEvent): void {
    const crop = this.crop();
    if (!crop || this.free()) return;
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.crop.set(crop.zoomed(crop.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1), event.clientX - rect.left, event.clientY - rect.top));
  }

  zoomTo(zoom: number): void {
    const crop = this.crop();
    if (crop) this.crop.set(crop.zoomed(zoom));
  }

  /** The cut is told in the pixels of the picture: of the one that was given, or of a turned copy of it, made in full now. */
  async confirm(): Promise<void> {
    const bitmap = this.bitmap();
    const view = this.view();
    const part = this.free() ? this.freeCrop()?.rect : this.crop()?.source();
    if (!bitmap || !view || !part || this.working()) return;
    const angle = this.angle() % 360;
    let scale = 1 / view.scale;
    let picture: File | null = null;
    if (angle) {
      this.working.set(true);
      try {
        const full = await rotatedPicture(bitmap, angle);
        picture = new File([full.blob], this.file().name, { type: full.blob.type });
        scale = full.scale / view.scale;
      } catch {
        this.failed.set(true);
        return;
      } finally {
        this.working.set(false);
      }
    }
    this.use.emit({ rect: { x: part.x * scale, y: part.y * scale, w: part.w * scale, h: part.h * scale }, picture });
  }

  readonly maxZoom = PictureCrop.MAX_ZOOM;
  readonly corners: readonly CropCorner[] = ['nw', 'ne', 'sw', 'se'];
}
