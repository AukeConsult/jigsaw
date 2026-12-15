import { Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibreMap, MapMouseEvent, Marker } from 'maplibre-gl';
import { LanguageService } from '../../core/language.service';
import { cssVar } from '../../core/theme';
import { Around, GeoPoint, Locations } from '../../models/shared/location';
import { MapNames } from '../../models/shared/map-names';
import { MapCounts, MapDot, MapPins, MapSight } from '../../models/shared/map-pins';
import { WorldMap, WorldMapData } from '../../models/shared/world-map';
import { LocationService } from '../location.service';
import { MapTap, MapView, WORLD_VIEW, WorldView, dotCount } from './map-view';

/** the look of the map and where its pieces come from: OpenStreetMap, served free and without a key by OpenFreeMap (the privacy statement says so: keep them in step) */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/** how long the map is waited for before our own outlines are shown instead: its look, its worker and the first view of it */
const LOAD_WAIT_MS = 20_000;
/** this near or nearer, the spot that is tapped says where in the country (what is there is asked for) */
const NEAR_ZOOM = 6;
/** how near a point that is there already is looked at from */
const POINT_ZOOM = 7;
/** how far (in pixels) from a tap a name still counts */
const REACH_PX = 8;
/** the room left round a circle that is looked at, in pixels */
const CIRCLE_PADDING = 24;

/**
 * **The map of streets and places.** The library and the look of the map are fetched when it is opened, never before. A tap says where, and the local name of the town or place under it. The countries that are
 * chosen (and those that have something) are tinted with our own outlines, which fade as one comes near. When it cannot be shown (no network to the map, an old browser) it says so (`failed`).
 */
@Component({
  selector: 'app-street-map',
  template: `
    <div #box class="location-map-streets"></div>
    @if (loading()) {
      <div class="location-map-wait"><div class="spinner-border text-primary" aria-hidden="true"></div></div>
    }
  `,
  host: { class: 'location-map-street-host' },
})
export class StreetMap implements MapView {
  private readonly locations = inject(LocationService);
  private readonly languages = inject(LanguageService);

  readonly start = input<WorldView>(WORLD_VIEW);
  readonly chosen = input<readonly string[]>([]);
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
  readonly failed = output<void>();

  protected readonly loading = signal(true);
  private readonly box = viewChild.required<ElementRef<HTMLDivElement>>('box');
  private readonly ready = signal(false);
  private readonly drawable = signal(false);
  private map: MapLibreMap | undefined;
  private marker: Marker | undefined;
  private makeMarker: ((at: GeoPoint) => Marker) | undefined;
  private readonly countries = signal<WorldMapData | null>(null);
  private makeDot: ((dot: MapDot) => Marker) | undefined;
  private dots: Marker[] = [];
  /** the map has been moved to what is ticked, or there was nothing to move to: only once */
  private framed = false;
  private wait: ReturnType<typeof setTimeout> | undefined;
  private gone = false;

  constructor() {
    afterNextRender(() => void this.open());
    effect(() => this.tint(this.chosen(), this.available()));
    effect(() => this.mark(this.point()));
    effect(() => this.draw(this.circle()));
    effect(() => this.circles(this.pins(), this.keys(), this.countries()));
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      clearTimeout(this.wait);
      this.map?.remove();
    });
  }

  private async open(): Promise<void> {
    try {
      const [library] = await Promise.all([import('maplibre-gl'), this.addStyleSheet()]);
      if (this.gone) return;
      // (the worker is a file of its own, copied next to the app: see `angular.json`)
      library.setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${library.getVersion()}`);
      const at = this.point();
      const map = new library.Map({ container: this.box().nativeElement, style: STYLE_URL, dragRotate: false, pitchWithRotate: false, touchPitch: false });
      this.map = map;
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      const circle = this.circle();
      if (circle) this.lookAt(circle);
      else if (at) map.jumpTo({ center: [at.lon, at.lat], zoom: POINT_ZOOM });
      else this.show(this.start());
      this.makeMarker = (point) => new library.Marker({ color: cssVar('--bs-danger') }).setLngLat([point.lon, point.lat]).addTo(map);

      this.makeDot = (dot) => {
        const element = Object.assign(document.createElement('button'), { type: 'button', className: dot.chosen ? 'location-map-dot is-chosen' : 'location-map-dot', textContent: String(dotCount(dot)) });
        element.title = dot.pins.map((pin) => this.locations.pinName(pin)).join(', ');
        element.setAttribute('aria-label', `${element.title}: ${dotCount(dot)}`);
        element.addEventListener('click', (event) => {
          event.stopPropagation(); // (not a tap on the map under it)
          this.pressed.emit(dot);
        });
        return new library.Marker({ element }).setLngLat([dot.point.lon, dot.point.lat]).addTo(map);
      };

      let styled = false;
      map.once('styledata', () => (styled = true));
      // (a piece of the map that fails later is no reason to give it up: only when its look never came)
      map.on('error', () => {
        if (!styled) this.giveUp();
      });
      // (a map that never gets ready says nothing: without its worker it only turns its wheel)
      this.wait = setTimeout(() => this.giveUp(), LOAD_WAIT_MS);
      map.once('load', () => {
        clearTimeout(this.wait);
        void this.loaded(map);
      });
      map.on('click', (event) => this.tap(map, event));
      map.on('moveend', () => this.circles(this.pins(), this.keys(), this.countries()));
    } catch {
      this.giveUp();
    }
  }

  private giveUp(): void {
    clearTimeout(this.wait);
    if (!this.gone) this.failed.emit();
  }

  private async loaded(map: MapLibreMap): Promise<void> {
    this.inTheLanguage(map);
    this.loading.set(false);
    this.mark(this.point());
    this.addCircle(map);
    try {
      const outlines = await this.locations.outlines();
      if (this.gone) return;
      this.addCountries(map, outlines);
      this.countries.set(outlines);
    } catch {
      /* without the tint the map is still a map */
    }
  }

  /** The circles for what is seen now; the first time there are counts, the map is moved to what is ticked. */
  private circles(counts: MapCounts | null, keys: readonly string[], outlines: WorldMapData | null): void {
    for (const dot of this.dots) dot.remove();
    this.dots = [];
    const map = this.map;
    if (!map || !counts || !outlines || !this.makeDot) return;
    const box: MapSight['box'] = (code) => WorldMap.box(outlines, code);
    if (!this.framed) {
      this.framed = true;
      const view = untracked(() => this.circle()) ? undefined : MapPins.frame(counts, keys, box);
      if (view) this.show(view); // (which ends a move, so the circles are drawn again for it)
    }
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const sight: MapSight = { project: ({ lon, lat }) => map.project([lon, lat]), width, height, box };
    for (const dot of this.dots) dot.remove();
    this.dots = MapPins.dots(counts, sight, keys).map((dot) => this.makeDot!(dot));
  }

  /** The names on the map in the language of the app, where a place has one. */
  private inTheLanguage(map: MapLibreMap): void {
    const keys = MapNames.keys(this.languages.lang());
    for (const layer of map.getStyle().layers) {
      if (layer.type !== 'symbol') continue;
      const text = JSON.stringify(map.getLayoutProperty(layer.id, 'text-field') ?? '');
      if (text.includes('name')) map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ...keys.map((key) => ['get', key])] as unknown as ExpressionSpecification);
    }
  }

  private addCountries(map: MapLibreMap, outlines: WorldMapData): void {
    map.addSource('countries', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: outlines.countries.map((country) => ({
          type: 'Feature' as const,
          properties: { code: country.c },
          geometry: {
            type: 'MultiPolygon' as const,
            coordinates: country.r.map((ring) => {
              const points = Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]);
              return [[...points, points[0]]];
            }),
          },
        })),
      },
    });
    const under = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id; // (the names lie over the tint)
    for (const [id, strength] of [['countries-available', 0.18], ['countries-chosen', 0.45]] as const) {
      map.addLayer({ id, type: 'fill', source: 'countries', paint: { 'fill-color': cssVar('--bs-primary'), 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3, strength, 8, 0] } }, under);
    }
    this.ready.set(true);
    this.tint(this.chosen(), this.available());
  }

  private tint(chosen: readonly string[], available: readonly string[] | null): void {
    if (!this.ready() || !this.map) return;
    const only = (codes: readonly string[]) => ['in', ['get', 'code'], ['literal', [...codes]]] as FilterSpecification;
    this.map.setFilter('countries-chosen', only(chosen));
    this.map.setFilter('countries-available', only((available ?? []).filter((code) => !chosen.includes(code))));
  }

  /** the layers of the circle, empty until there is one: over everything, thin enough for the names to be read through */
  private addCircle(map: MapLibreMap): void {
    map.addSource('circle', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'circle-area', type: 'fill', source: 'circle', paint: { 'fill-color': cssVar('--bs-primary'), 'fill-opacity': 0.14 } });
    map.addLayer({ id: 'circle-edge', type: 'line', source: 'circle', paint: { 'line-color': cssVar('--bs-primary'), 'line-width': 2 } });
    this.drawable.set(true);
  }

  private draw(circle: Around | null): void {
    if (!this.drawable() || !this.map) return;
    (this.map.getSource('circle') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: circle ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [Locations.ring(circle)] } }] : [],
    });
    if (circle) this.lookAt(circle);
  }

  private lookAt(circle: Around): void {
    const ring = Locations.ring(circle);
    const lons = ring.map(([lon]) => lon);
    const lats = ring.map(([, lat]) => lat);
    this.map?.fitBounds(
      [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      { animate: false, padding: CIRCLE_PADDING },
    );
  }

  private mark(point: GeoPoint | null | undefined): void {
    this.marker?.remove();
    this.marker = point ? this.makeMarker?.(point) : undefined;
  }

  private tap(map: MapLibreMap, event: MapMouseEvent): void {
    const { x, y } = event.point;
    const under = map.queryRenderedFeatures([
      [x - REACH_PX, y - REACH_PX],
      [x + REACH_PX, y + REACH_PX],
    ]);
    const places = under.flatMap((feature) => {
      const name = MapNames.local(feature.properties); // (what is kept, not what the map shows in the language of the app)
      if (!name || !MapNames.isPlace(feature.sourceLayer, feature.properties?.['class'])) return [];
      const [lon, lat] = feature.geometry.type === 'Point' ? feature.geometry.coordinates : [event.lngLat.lng, event.lngLat.lat];
      const on = map.project([lon, lat]);
      return [{ name, lon, lat, away: Math.hypot(on.x - x, on.y - y) }];
    });
    const place = places.sort((a, b) => a.away - b.away)[0];
    const spot = event.lngLat.wrap();
    this.tapped.emit({ point: place ? { lat: place.lat, lon: place.lon } : { lat: spot.lat, lon: spot.lng }, place: place?.name, near: map.getZoom() >= NEAR_ZOOM });
  }

  show({ lon, lat, width }: WorldView): void {
    const within = (degrees: number) => Math.max(-80, Math.min(80, degrees));
    this.map?.fitBounds(
      [
        [lon - width / 2, within(lat - width / 4)],
        [lon + width / 2, within(lat + width / 4)],
      ],
      { animate: false },
    );
  }

  zoom(nearer: boolean): void {
    if (nearer) this.map?.zoomIn();
    else this.map?.zoomOut();
  }

  closer({ lon, lat }: GeoPoint): void {
    this.map?.easeTo({ center: [lon, lat], zoom: this.map.getZoom() + 2 });
  }

  /** the look of the map's own buttons and credit, fetched with the map */
  private addStyleSheet(): Promise<void> {
    if (document.getElementById('maplibre-style')) return Promise.resolve();
    return new Promise((done) => {
      const link = Object.assign(document.createElement('link'), { id: 'maplibre-style', rel: 'stylesheet', href: '/vendor/maplibre-gl.css' });
      link.onload = link.onerror = () => done();
      document.head.append(link);
    });
  }
}
