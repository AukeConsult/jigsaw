import { Component, OnInit, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { preferenceSignal } from '../../core/preferences';
import { JigsawFacets } from '../../models/shared/jigsaw-search';
import { AROUND_DEFAULT_KM, AROUND_KM, Around, GeoPoint, Located, Locations } from '../../models/shared/location';
import { MapCity } from '../../models/shared/map-names';
import { WorldMap } from '../../models/shared/world-map';
import { LocationService } from '../location.service';
import { CONTINENT_VIEWS, MapTap, MapView, WORLD_VIEW, WorldView } from './map-view';
import { OutlineMap } from './outline-map';
import { StreetMap } from './street-map';

const isDistance = (value: unknown): value is number => (AROUND_KM as readonly unknown[]).includes(value);

/** what was tapped to search around: where, what it is called, and the country it is in (none at sea) */
interface Spot {
  point: GeoPoint;
  name?: string;
  country?: string;
}

/**
 * **The map a location is chosen on**, over the page: the map of streets and places (`app-street-map`), and our own outlines of the countries when that cannot be shown. To say where something is from, a tap marks
 * the country, and the town or place when one was tapped, and **Use it** takes it, so the map can be gone round in first; with a place, its point is shown and can be moved. **To search** (the filter, which gives
 * `count`), a tap draws a circle round the spot: the bar says how many it finds at the distance chosen, **Use it** takes the circle, and buttons put it round the nearest city or tick the whole country instead. It is never the only way:
 * typing and the chips find places too.
 */
@Component({
  selector: 'app-location-map',
  imports: [TranslocoDirective, StreetMap, OutlineMap],
  providers: [provideTranslocoScope('location')],
  templateUrl: './location-map.html',
  host: { '(document:keydown.escape)': 'closed.emit()' },
})
export class LocationMap implements OnInit {
  protected readonly locations = inject(LocationService);

  /** the countries that are chosen (lit) */
  readonly chosen = input<readonly string[]>([]);
  /** the countries that have something (tinted); null: no such marking */
  readonly available = input<readonly string[] | null>(null);
  /** the point of the place, when there is one */
  readonly point = input<GeoPoint | null | undefined>(null);
  /** the point can be moved (there is a place to say the point of) */
  readonly movable = input(false);
  /** to search, not to say where something is from: how many a circle finds. With it, a tap draws a circle */
  readonly count = input<((around: Around) => Promise<JigsawFacets>) | null>(null);
  /** the circle searched in now */
  readonly around = input<Around | null | undefined>(null);

  /** a circle was taken with "Use it" */
  readonly circled = output<Around>();
  /** the button of a whole country was pressed: tick it, or take the tick away */
  readonly ticked = output<string>();
  readonly picked = output<Located>();
  readonly pointed = output<GeoPoint | null>();
  readonly closed = output<void>();

  protected readonly continents = Object.keys(CONTINENT_VIEWS);
  protected readonly world = WORLD_VIEW;
  /** our own outlines are shown: the other map could not be */
  protected readonly simple = signal(false);
  /** the next tap says where the point is */
  protected readonly moving = signal(false);
  /** what was tapped, to be taken with "Use it" */
  protected readonly marked = signal<Located | null>(null);
  /** where it was tapped, for the pin while choosing: the point that is kept is a rounded one, which could show beside the town */
  private readonly spot = signal<GeoPoint | null>(null);
  protected readonly distances = AROUND_KM;
  /** the distance chosen last */
  protected readonly km = preferenceSignal<number>('play.aroundKm', AROUND_DEFAULT_KM, isDistance);
  private readonly centre = signal<Spot | null>(null);
  /** the circle round what was tapped, at the distance chosen */
  protected readonly circle = computed<Around | null>(() => {
    const centre = this.centre();
    return centre ? Locations.keptAround({ point: centre.point, km: this.km(), name: centre.name }) : null;
  });
  /** what is drawn: the new circle, or else the one searched in already */
  protected readonly shown = computed(() => (this.count() ? (this.circle() ?? this.around() ?? null) : null));
  /** what the circle finds (null until it is counted) */
  private readonly found = signal<JigsawFacets | null>(null);
  /** the nearest city the map has shown at the spot that was tapped (the simple map shows none) */
  private readonly seen = signal<{ at: GeoPoint; near: MapCity } | null>(null);
  protected readonly city = computed(() => {
    const seen = this.seen();
    return seen && seen.at === this.centre()?.point ? seen.near : null;
  });
  /** the country under the middle of the circle */
  protected readonly country = computed(() => this.centre()?.country);
  /** the numbers of the bar: what the circle finds, and of the country under its middle all there is and what has no point */
  protected readonly numbers = computed(() => {
    const found = this.found();
    const country = this.country();
    return found
      ? { pictures: found.total, packages: found.packages ?? 0, all: country ? (found.locations[country] ?? 0) : 0, noPoint: country ? (found.unplaced?.[country] ?? 0) : 0 }
      : null;
  });
  /** only the answer to the last count is used */
  private asked = 0;

  constructor() {
    effect(() => {
      const circle = this.circle() ?? this.around();
      const count = this.count();
      const ticket = ++this.asked;
      this.found.set(null);
      if (!circle || !count) return;
      untracked(() => count(circle))
        .then((found) => ticket === this.asked && this.found.set(found))
        .catch(() => undefined); // (the circle can be used without its numbers)
    });
  }

  ngOnInit(): void {
    // the circle searched in already is where one begins: its distance can be changed
    const now = this.count() ? this.around() : null;
    if (!now) return;
    this.km.set(now.km);
    this.centre.set({ point: now.point, name: now.name });
    void this.countryAt(now.point).then((country) => this.centre.update((centre) => (centre && centre.point === now.point && country ? { ...centre, country } : centre)));
  }

  protected readonly lit = computed(() => {
    const code = this.marked()?.location;
    return code ? [code] : this.chosen();
  });
  protected readonly dot = computed(() => (this.count() ? (this.shown()?.point ?? null) : this.marked() ? this.spot() : this.point()));
  /** a country that is chosen already is looked at with its continent */
  protected readonly start = computed(() => CONTINENT_VIEWS[this.locations.continentOf(this.chosen()[0] ?? '') ?? ''] ?? WORLD_VIEW);

  private readonly streets = viewChild(StreetMap);
  private readonly outlines = viewChild(OutlineMap);

  private view(): MapView | undefined {
    return this.streets() ?? this.outlines();
  }

  protected look(view: WorldView | undefined): void {
    this.view()?.show(view ?? WORLD_VIEW);
  }

  protected continent(code: string): WorldView | undefined {
    return CONTINENT_VIEWS[code];
  }

  protected zoom(nearer: boolean): void {
    this.view()?.zoom(nearer);
  }

  protected async tap(tap: MapTap): Promise<void> {
    if (this.moving()) {
      this.moving.set(false);
      this.pointed.emit(Locations.rounded(tap.point) ?? null);
      return;
    }
    const location = tap.country ?? (await this.countryAt(tap.point));
    if (this.count()) {
      // (a spot at sea can be searched around too: pictures on the coast are near it)
      this.centre.set({ point: tap.point, name: tap.place, country: location ?? undefined });
      return;
    }
    if (!location) return;
    const place = Locations.tidyPlace(tap.place ?? '');
    this.spot.set(place || tap.near ? tap.point : null);
    this.marked.set(Locations.kept({ location, place, point: place || tap.near ? Locations.rounded(tap.point) : undefined }));
  }

  /** the country is told by our own outlines, so its code is one the service knows */
  private countryAt(point: GeoPoint): Promise<string | null> {
    return this.locations.outlines().then((map) => WorldMap.countryAt(map, point)).catch(() => null);
  }

  /** What the map says is nearest now. A wide view shows only the big cities, so one found nearer before at the same spot is kept. */
  protected cityTold(near: MapCity | null): void {
    const at = this.centre()?.point;
    if (!at || !near) return;
    const before = this.city();
    if (!before || Locations.distanceKm(at, near.point) < Locations.distanceKm(at, before.point)) this.seen.set({ at, near });
  }

  /** The circle is put round the nearest city, and named after it. */
  protected aroundCity({ name, point }: MapCity): void {
    this.centre.set({ point, name, country: this.country() });
    void this.countryAt(point).then((country) => this.centre.update((centre) => (centre && centre.point === point && country ? { ...centre, country } : centre)));
  }

  /** The whole country instead of a circle (or its tick taken away): the map shows what is ticked. */
  protected tickCountry(code: string): void {
    this.centre.set(null);
    this.ticked.emit(code);
  }
}
