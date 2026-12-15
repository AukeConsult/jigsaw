import { Component, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { takenByAnother } from '../../core/one-pointer';
import { Around, GeoPoint, Locations } from '../../models/shared/location';
import { MapCounts, MapDot, MapPins, MapSight } from '../../models/shared/map-pins';
import { WorldMap, WorldMapData } from '../../models/shared/world-map';
import { LocationService } from '../location.service';
import { MapTap, MapView, WORLD_VIEW, WorldView, dotCount } from './map-view';

const NARROWEST = 8;
/** how far (in pixels) a pointer moves before it drags the map and is no longer a tap */
const DRAG_PX = 6;
/** this many degrees wide or less, the spot that is tapped says where in the country */
const NEAR_WIDTH = 25;

/**
 * **Our own map of the countries**, outlines only: shown when the map of streets and places cannot be. It is moved by dragging and made bigger by the buttons or the wheel. Its outlines are read from the
 * service.
 */
@Component({
  selector: 'app-outline-map',
  imports: [TranslocoDirective],
  providers: [provideTranslocoScope('location')],
  template: `
    <ng-container *transloco="let t">
      @if (failed()) {
        <div class="alert alert-warning m-3" role="alert">{{ t('location.mapFailed') || 'The map could not be read.' }}</div>
      } @else {
        <svg #svg class="location-map-outline" [attr.viewBox]="box()" preserveAspectRatio="xMidYMid meet" role="img" [attr.aria-label]="t('location.map') || 'Map'" (wheel)="wheel($event)" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="cancel()">
          @for (c of outlines(); track c.code) {
            <path [attr.d]="c.d" [attr.data-code]="c.code" [class.is-available]="available()?.includes(c.code)" [class.is-chosen]="chosen().includes(c.code)"><title>{{ locations.name(c.code) }}</title></path>
          }
          @if (ring(); as d) {
            <path class="location-map-circle" [attr.d]="d" />
          }
          @if (point(); as p) {
            <circle class="location-map-point" [attr.cx]="p.lon" [attr.cy]="-p.lat" [attr.r]="dot()" />
          }
          @for (d of dots(); track $index) {
            <g class="location-map-dot-svg" [class.is-chosen]="d.chosen" [attr.data-dot]="$index">
              <circle [attr.cx]="d.point.lon" [attr.cy]="-d.point.lat" [attr.r]="dot() * 2.4" />
              <text [attr.x]="d.point.lon" [attr.y]="-d.point.lat" [attr.font-size]="dot() * 2.4">{{ count(d) }}</text>
            </g>
          }
        </svg>
      }
    </ng-container>
  `,
})
export class OutlineMap implements MapView {
  protected readonly locations = inject(LocationService);

  /** where it is looked at from to begin with */
  readonly start = input<WorldView>(WORLD_VIEW);
  /** the countries that are chosen (lit) */
  readonly chosen = input<readonly string[]>([]);
  /** the countries that have something (tinted); null: no such marking */
  readonly available = input<readonly string[] | null>(null);
  readonly point = input<GeoPoint | null | undefined>(null);
  /** a circle that is searched in: drawn, and looked at */
  readonly circle = input<Around | null>(null);

  /** the circles of where there are pictures and packages (none: no circles) */
  readonly pins = input<MapCounts | null>(null);
  /** the places ticked in the filter: their circles are marked, and the map begins where they are */
  readonly keys = input<readonly string[]>([]);

  readonly tapped = output<MapTap>();
  /** a circle was pressed */
  readonly pressed = output<MapDot>();
  protected readonly count = dotCount;
  private readonly countries = signal<WorldMapData | null>(null);
  private framed = false;

  protected readonly outlines = signal<{ code: string; d: string }[]>([]);
  protected readonly failed = signal(false);
  /** what is looked at: its middle (longitude, and latitude upside down) and how many degrees wide */
  private readonly view = signal({ x: 0, y: -10, w: 360 });
  protected readonly box = computed(() => {
    const { x, y, w } = this.view();
    return `${x - w / 2} ${y - w / 4} ${w} ${w / 2}`;
  });
  protected readonly ring = computed(() => {
    const circle = this.circle();
    return circle ? 'M' + Locations.ring(circle).map(([lon, lat]) => `${lon} ${-lat}`).join(' ') + 'Z' : '';
  });
  /** the size of the point, the same on the screen however near the map is */
  protected readonly dot = computed(() => this.view().w / 130);

  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');

  protected readonly dots = computed<MapDot[]>(() => {
    const counts = this.pins();
    const sight = this.sight();
    return counts && sight ? MapPins.dots(counts, sight, this.keys()) : [];
  });

  /** what is seen now, in the pixels of the screen */
  private sight(): MapSight | null {
    const svg = this.svg()?.nativeElement;
    const outlines = this.countries();
    if (!svg || !outlines) return null;
    const { x, y, w } = this.view();
    const scale = svg.clientWidth / w;
    return { project: ({ lon, lat }) => ({ x: (lon - x) * scale, y: (-lat - y) * scale }), width: svg.clientWidth, height: svg.clientHeight, box: (code) => WorldMap.box(outlines, code) };
  }
  private drag: { id: number; type: string; x: number; y: number; from: { x: number; y: number; w: number }; moved: boolean } | null = null;

  constructor() {
    afterNextRender(() => {
      if (!this.circle()) this.show(this.start());
    });
    effect(() => {
      const circle = this.circle();
      if (circle) untracked(() => this.lookAt(circle));
    });
    // the first time there are counts, the map is moved to what is ticked
    effect(() => {
      const counts = this.pins();
      const outlines = this.countries();
      if (!counts || !outlines || this.framed) return;
      this.framed = true;
      untracked(() => {
        const view = this.circle() ? undefined : MapPins.frame(counts, this.keys(), (code) => WorldMap.box(outlines, code));
        if (view) this.show({ ...view, width: Math.max(NARROWEST, view.width) });
      });
    });
    void this.read();
  }

  /** the circle in the middle, with room round it (never nearer than the map goes) */
  private lookAt(circle: Around): void {
    const lons = Locations.ring(circle).map(([lon]) => lon);
    const wide = Math.max(...lons) - Math.min(...lons);
    const high = (2 * circle.km) / 111; // degrees of latitude
    this.show({ lon: circle.point.lon, lat: circle.point.lat, width: Math.min(WORLD_VIEW.width, Math.max(NARROWEST, wide * 1.4, high * 2 * 1.4)) });
  }

  private async read(): Promise<void> {
    try {
      const map = await this.locations.outlines();
      this.countries.set(map);
      this.outlines.set(map.countries.map((country) => ({ code: country.c, d: country.r.map((ring) => 'M' + ring.map((n, i) => (i % 2 ? -n : n)).join(' ') + 'Z').join('') })));
    } catch {
      this.failed.set(true);
    }
  }

  show({ lon, lat, width }: WorldView): void {
    this.view.set({ x: lon, y: -lat, w: width });
  }

  zoom(nearer: boolean): void {
    this.view.update((v) => ({ ...v, w: Math.min(WORLD_VIEW.width, Math.max(NARROWEST, v.w * (nearer ? 0.6 : 1.7))) }));
  }

  closer({ lon, lat }: GeoPoint): void {
    this.view.update((v) => ({ x: lon, y: -lat, w: Math.max(NARROWEST, v.w * 0.36) }));
  }

  protected wheel(event: WheelEvent): void {
    event.preventDefault();
    this.zoom(event.deltaY < 0);
  }

  protected down(event: PointerEvent): void {
    if (takenByAnother(this.drag, event)) return;
    this.drag = { id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY, from: this.view(), moved: false };
  }

  protected move(event: PointerEvent): void {
    const drag = this.drag;
    const svg = this.svg()?.nativeElement;
    if (!drag || drag.id !== event.pointerId || !svg) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_PX) return;
      drag.moved = true;
      svg.setPointerCapture(event.pointerId);
    }
    const scale = drag.from.w / svg.clientWidth;
    this.view.set({ w: drag.from.w, x: Math.max(-180, Math.min(180, drag.from.x - dx * scale)), y: Math.max(-90, Math.min(90, drag.from.y - dy * scale)) });
  }

  protected up(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    if (!drag.moved) this.tap(event);
  }

  protected cancel(): void {
    this.drag = null;
  }

  private tap(event: PointerEvent): void {
    const circle = (document.elementFromPoint(event.clientX, event.clientY) as Element | null)?.closest('[data-dot]');
    const pressed = circle ? this.dots()[Number(circle.getAttribute('data-dot'))] : undefined;
    if (pressed) {
      this.pressed.emit(pressed);
      return;
    }
    const matrix = this.svg()?.nativeElement.getScreenCTM();
    if (!matrix) return;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const country = (document.elementFromPoint(event.clientX, event.clientY) as Element | null)?.getAttribute('data-code') ?? undefined;
    this.tapped.emit({ point: { lat: -at.y, lon: at.x }, country, near: this.view().w <= NEAR_WIDTH });
  }
}
