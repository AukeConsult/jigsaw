import { Component, ElementRef, afterNextRender, computed, effect, inject, input, linkedSignal, output, signal, untracked, viewChild } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { tr } from '../../core/i18n';
import { preferenceSignal } from '../../core/preferences';
import { Geocoded } from '../../models/shared/geocode';
import { JigsawFacets } from '../../models/shared/jigsaw-search';
import { AROUND_DEFAULT_KM, AROUND_KM, Around, GeoPoint, Located, Locations } from '../../models/shared/location';
import { MapCounts, MapDot, MapPin } from '../../models/shared/map-pins';
import { WorldMap } from '../../models/shared/world-map';
import { LocationService } from '../location.service';
import { CONTINENT_VIEWS, MapTap, MapView, WORLD_VIEW, WorldView, dotCount } from './map-view';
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
 * **The map a location is chosen on**, over the page: the map of streets and places (`app-street-map`), and our own outlines of the countries when that cannot be shown. A tap asks what is there (OpenStreetMap,
 * through the service) and offers the levels of it: the street or spot, only the town, or only the country. To say where something is from, one of them is marked (the most exact to begin with) and **Use it**
 * takes it, so the map can be gone round in first; with a place, its point is shown and can be moved. **To search** (the filter, which gives `count`), a tap draws a circle round the spot: the bar says how many
 * it finds at the distance chosen, **Use it** takes the circle, and buttons tick the street, the town or the country instead. It is never the only way: typing and the chips find places too.
 * With `pins` it shows **where the pictures and packages are**, a numbered circle for a country or a town; one that is pressed can be shown alone. With `inline` it is a card in the page, not a window over it, and
 * with `viewOnly` it only shows: a tap says nothing.
 */
@Component({
  selector: 'app-location-map',
  imports: [TranslocoDirective, StreetMap, OutlineMap],
  providers: [provideTranslocoScope('location')],
  templateUrl: './location-map.html',
  host: { '(document:keydown.escape)': 'inline() || closed.emit()' },
})
export class LocationMap {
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

  /** to search: the places ticked now (their buttons are shown pressed) */
  readonly keys = input<readonly string[]>([]);

  /** a card in the page, not a window over it */
  readonly inline = input(false);
  /** it only shows where something is */
  readonly viewOnly = input(false);
  /** where the pictures and packages are (only to search) */
  readonly pins = input<MapCounts | null>(null);

  /** the circle of a country or a town was pressed and "Show these pictures" was chosen */
  readonly showPlace = output<MapPin>();
  /** a circle was taken with "Use it" */
  readonly circled = output<Around>();
  /** the button of a street, a town or a whole country was pressed: tick it, or take the tick away */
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
  /** the levels of what was tapped, the most exact first */
  private readonly levels = signal<Located[]>([]);
  /** which of them is marked */
  private readonly level = signal(0);
  /** what is at the tapped spot is being asked */
  protected readonly looking = signal(false);
  /** only the answer to the last tap is used */
  private tapped = 0;
  /** what was tapped, to be taken with "Use it" */
  protected readonly marked = computed<Located | null>(() => this.levels()[this.level()] ?? null);
  /** to say where: the levels to choose between */
  protected readonly choices = computed(() => (this.count() ? [] : this.levels().map((value, index) => ({ value, index }))));
  /** to search: the levels of what was tapped that can be ticked, each with how many it has */
  protected readonly ticks = computed(() => {
    if (!this.count()) return [];
    const counts = this.found()?.locations;
    return this.levels().map(({ location, place, spot }) => {
      const key = Locations.key(location!, place, spot);
      return { key, name: spot || place || this.locations.name(location!), count: counts ? Locations.countOf(counts, key) : null, chosen: Locations.isChosen(this.keys(), key) };
    });
  });
  /** where it was tapped, for the pin while choosing: the point that is kept is a rounded one, which could show beside the town */
  private readonly spot = signal<GeoPoint | null>(null);
  protected readonly distances = AROUND_KM;
  /** the distance chosen last */
  protected readonly km = preferenceSignal<number>('play.aroundKm', AROUND_DEFAULT_KM, isDistance);
  /** round what a circle is drawn: the one searched in already, until another spot is tapped */
  private readonly centre = linkedSignal<Around | null | undefined, Spot | null>({ source: () => this.around(), computation: (around) => (around ? { point: around.point, name: around.name } : null) });
  /** the circle round what was tapped, at the distance chosen */
  protected readonly circle = computed<Around | null>(() => {
    const centre = this.centre();
    return centre ? Locations.keptAround({ point: centre.point, km: this.km(), name: centre.name }) : null;
  });
  /** what is drawn: the new circle, or else the one searched in already */
  protected readonly shown = computed(() => (this.count() ? (this.circle() ?? this.around() ?? null) : null));
  /** what the circle finds (null until it is counted) */
  private readonly found = signal<JigsawFacets | null>(null);
  /** the country under the middle of the circle */
  protected readonly country = computed(() => this.centre()?.country);
  /** the numbers of the bar: what the circle finds, and of the country under its middle all there is and what has no point */
  protected readonly numbers = computed(() => {
    const found = this.found();
    const country = this.country();
    return found ? { pictures: found.total, packages: found.packages ?? 0, noPoint: country ? (found.unplaced?.[country] ?? 0) : 0 } : null;
  });
  /** only the answer to the last count is used */
  private asked = 0;

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // one that opens in the page may open under what is seen
    afterNextRender(() => {
      if (this.inline()) this.element.nativeElement.firstElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    effect(() => {
      const now = this.around();
      if (now) untracked(() => this.count() && this.begin(now));
    });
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

  /** the circle searched in already is where one begins: its distance can be changed, and its country is told */
  private begin(now: Around): void {
    this.km.set(now.km);
    void this.countryAt(now.point).then((country) => {
      this.centre.update((centre) => (centre && centre.point === now.point && country ? { ...centre, country } : centre));
      if (country && !this.tapped) this.levels.set([{ location: country }]);
    });
  }

  // ----- the circles of the pictures and packages -----

  /** the circle that was pressed, when it stands for one country or town */
  protected readonly place = signal<MapDot | null>(null);
  protected readonly total = dotCount;

  /** A circle that stands for several is looked at from nearer; one for a country or a town is told about. */
  protected press(dot: MapDot): void {
    if (dot.pins.length > 1) this.view()?.closer(dot.point);
    else this.place.set(dot);
  }

  protected nameOf(dot: MapDot): string {
    const pin = dot.pins[0]!;
    return pin.near ? `${tr('location.aroundSpot', 'Around this spot')}, ${this.locations.pinName(pin)}` : this.locations.pinName(pin);
  }

  protected show(dot: MapDot): void {
    this.place.set(null);
    this.centre.set(null);
    this.showPlace.emit(dot.pins[0]!);
  }

  /** a country with towns on the map: they can be gone to */
  protected hasTowns(dot: MapDot): boolean {
    return dot.country && !!this.pins()?.places.some((pin) => Locations.split(pin.key).code === dot.pins[0]!.key);
  }

  /** Near enough to a country for its towns to be seen. */
  protected async into(dot: MapDot): Promise<void> {
    this.place.set(null);
    const box = WorldMap.box(await this.locations.outlines(), dot.pins[0]!.key);
    if (box) this.view()?.show({ lon: dot.point.lon, lat: dot.point.lat, width: Math.max(8, (box.east - box.west) * 0.5) });
  }

  /** the circle drawn is the one searched in: there is nothing to take */
  protected searched(circle: Around): boolean {
    const now = this.around();
    return !!now && Locations.aroundText(now) === Locations.aroundText(circle);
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
    this.place.set(null);
    if (this.viewOnly()) return;
    if (this.moving()) {
      this.moving.set(false);
      this.pointed.emit(Locations.rounded(tap.point) ?? null);
      return;
    }
    const ticket = ++this.tapped;
    this.levels.set([]);
    this.level.set(0);
    // (a tap on a country from far off says no more than the country: nothing is asked then)
    const ask = tap.near || !!tap.place;
    this.looking.set(ask);
    const [country, there] = await Promise.all([tap.country ?? this.countryAt(tap.point), ask ? this.locations.at(tap.point).catch(() => null) : null]);
    if (ticket !== this.tapped) return;
    this.looking.set(false);
    const location = there?.location ?? country ?? undefined;
    // (a spot at sea can be searched around too: pictures on the coast are near it)
    if (this.count()) this.centre.set({ point: tap.point, name: tap.place, country: location });
    if (!location) return;
    const point = ask ? Locations.rounded(tap.point) : undefined;
    const found = there ? Geocoded.tapped({ ...there, point }, tap.place) : Locations.kept({ location, place: tap.place, point });
    this.spot.set(ask ? tap.point : null);
    this.levels.set(Geocoded.levels(found));
  }

  /** One of the levels of what was tapped is marked. */
  protected mark(index: number): void {
    this.level.set(index);
  }

  /** the country is told by our own outlines, so its code is one the service knows */
  private countryAt(point: GeoPoint): Promise<string | null> {
    return this.locations.outlines().then((map) => WorldMap.countryAt(map, point)).catch(() => null);
  }

  /** A street, a town or a country instead of a circle (or its tick taken away): the map shows what is ticked. */
  protected tick(key: string): void {
    this.centre.set(null);
    this.ticked.emit(key);
  }
}
