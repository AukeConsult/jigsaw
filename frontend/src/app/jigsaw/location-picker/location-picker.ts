import { Component, computed, inject, input, model, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { FoundPlace, Geocoded, SEARCH_WORDS_MAX } from '../../models/shared/geocode';
import { CONTINENTS, Located, Locations, PLACE_MAX } from '../../models/shared/location';
import { LocationMap } from '../location-map/location-map';
import { LocationService } from '../location.service';

/** how many matches are listed under what is typed */
const MATCHES = 6;

let pickers = 0;

/**
 * **Says where something is from**, in three levels (country, region or town, spot): the map, typing a few letters of a country (or of a place that is used already), or **Search**, which lists what OpenStreetMap
 * finds (asked only when Search or Enter is pressed). Only what is chosen is shown, never a list to pick from. With a country there is a field for the region or town and one for the spot in it, and a name written
 * there is looked up for its own point. Use it wherever a location is set (`[(value)]`); the rules are those of `Locations`.
 */
@Component({
  selector: 'app-location-picker',
  imports: [TranslocoDirective, LocationMap],
  providers: [provideTranslocoScope('location')],
  templateUrl: './location-picker.html',
})
export class LocationPicker {
  protected readonly locations = inject(LocationService);

  /** where it is from (a new one is made at each choice) */
  readonly value = model<Located>({});
  /** what stands over it; without it, "Location" */
  readonly label = input<string>('');

  protected readonly id = `location-${++pickers}`;
  protected readonly placeMax = PLACE_MAX;
  protected readonly wordsMax = SEARCH_WORDS_MAX;
  protected readonly typed = signal('');
  protected readonly searching = signal(false);
  /** what OpenStreetMap found of what is typed */
  protected readonly found = signal<FoundPlace[]>([]);
  /** what was said of the last search that found nothing: '' (nothing to say), 'notFound' or 'findFailed' */
  protected readonly problem = signal('');
  protected readonly mapOpen = signal(false);
  private readonly places = signal<string[]>([]);
  private placesAsked = false;

  protected readonly isCountry = computed(() => Locations.isCountry(this.value().location));

  /** what matches what is typed, without asking anybody: the countries and continents by name, and the places used already */
  protected readonly matches = computed(() => {
    const words = this.typed().trim().toLowerCase();
    if (!words) return [];
    const codes = [...this.locations.countries(), ...CONTINENTS.map((code) => ({ code, name: this.locations.name(code) }))];
    const named = codes.filter((c) => c.name.toLowerCase().includes(words)).sort((a, b) => Number(!a.name.toLowerCase().startsWith(words)) - Number(!b.name.toLowerCase().startsWith(words)));
    const placed = this.places()
      .map((key) => Locations.split(key))
      .filter((p) => (p.spot || p.place).toLowerCase().includes(words));
    return [...placed.map((p) => Locations.kept({ location: p.code, place: p.place, spot: p.spot })), ...named.map((c) => ({ location: c.code }) as Located)].slice(0, MATCHES);
  });

  /** the places (or the spots) used already where the picture is from, for the fields to suggest */
  protected readonly knownPlaces = computed(() => Locations.under(this.places(), this.value().location ?? '').map((key) => Locations.split(key).place).filter(Boolean));
  protected readonly knownSpots = computed(() => {
    const { location = '', place } = this.value();
    return Locations.under(this.places(), place ? Locations.key(location, place) : location).map((key) => Locations.split(key).spot).filter(Boolean);
  });

  /** The places used already are read when somebody begins to say where. */
  protected async readPlaces(): Promise<void> {
    if (this.placesAsked) return;
    this.placesAsked = true;
    this.places.set(await this.locations.places());
  }

  protected type(text: string): void {
    this.typed.set(text);
    this.found.set([]);
    this.problem.set('');
    void this.readPlaces();
  }

  private done(): void {
    this.typed.set('');
    this.found.set([]);
    this.problem.set('');
  }

  protected choose(item: Located): void {
    this.done();
    // the same country chosen by itself keeps what is said in it. A point from a photo stays when the first place is chosen in its country
    const now = this.value();
    const named = !!(item.place || item.spot);
    if (item.location === now.location && !named) return;
    const point = item.location === now.location && !now.place && !now.spot ? now.point : undefined;
    this.value.set(Locations.kept({ point, ...item }));
    if (named) void this.findPoint();
  }

  /** One of what the search found, with its point. */
  protected take(one: FoundPlace): void {
    this.done();
    this.value.set(Locations.kept(one));
  }

  protected clear(): void {
    this.value.set({});
  }

  /** Lists what OpenStreetMap finds of the typed text. */
  protected async search(event?: Event): Promise<void> {
    event?.preventDefault();
    const text = this.typed().trim().slice(0, SEARCH_WORDS_MAX);
    if (!text || this.searching()) return;
    this.searching.set(true);
    this.problem.set('');
    try {
      const found = await this.locations.search(text);
      if (this.typed().trim().slice(0, SEARCH_WORDS_MAX) !== text) return; // (typed on while it was looked for)
      this.found.set(found);
      if (!found.length) this.problem.set('notFound');
    } catch {
      this.problem.set('findFailed');
    } finally {
      this.searching.set(false);
    }
  }

  /** A region or town is written (or taken away). Another one takes the spot in the old one, and the point, away. */
  protected setPlace(text: string): void {
    const place = Locations.tidyPlace(text);
    const { location, place: before, spot, point } = this.value();
    if (place === (before ?? '')) return;
    this.value.set(Locations.kept({ location, place, spot: before ? undefined : spot, point: before ? undefined : point }));
    if (place) void this.findPoint();
  }

  /** A spot is written (or taken away). */
  protected setSpot(text: string): void {
    const spot = Locations.tidyPlace(text);
    const now = this.value();
    if (spot === (now.spot ?? '')) return;
    this.value.set(Locations.kept({ ...now, spot }));
    void this.findPoint();
  }

  /** The point of what is written, looked up (`Geocoded.pointOf`): it takes the place of a rougher one. Nothing is said when it cannot be, and what there is stays. */
  private async findPoint(): Promise<void> {
    const asked = this.value();
    if (!asked.location || (!asked.place && !asked.spot)) return;
    try {
      const point = Geocoded.pointOf(await this.locations.search(this.locations.label(asked).slice(0, SEARCH_WORDS_MAX)), asked);
      const now = this.value();
      if (point && now.location === asked.location && now.place === asked.place && now.spot === asked.spot && now.point === asked.point) this.value.set(Locations.kept({ ...now, point }));
    } catch {
      /* no point: the place is kept all the same */
    }
  }

  protected openMap(): void {
    this.mapOpen.set(true);
    void this.readPlaces();
  }

  /** what was chosen on the map, with just the levels that were chosen there */
  protected picked(item: Located): void {
    this.mapOpen.set(false);
    this.done();
    this.value.set(Locations.kept(item));
  }

  protected pointed(point: Located['point'] | null): void {
    this.value.set(Locations.kept({ ...this.value(), point }));
  }
}
