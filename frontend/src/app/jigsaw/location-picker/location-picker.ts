import { Component, computed, inject, input, model, signal } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { CONTINENTS, Located, Locations, PLACE_MAX } from '../../models/shared/location';
import { LocationMap } from '../location-map/location-map';
import { LocationService } from '../location.service';

/** how many matches are listed under what is typed */
const MATCHES = 6;

let pickers = 0;

/**
 * **Says where something is from**: the map, typing a few letters of a country (or of a place that is used already), or asking the AI where a typed place is. Only what is chosen is shown, never a list to pick from.
 * With a country there is a field for the place in it. The AI is also asked for the point of a place that was typed. Use it wherever a location is set (`[(value)]`); the rules are those of `Locations`.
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
  protected readonly typed = signal('');
  protected readonly finding = signal(false);
  /** what was said of the last search that found nothing: '' (nothing to say), 'notFound' or 'findFailed' */
  protected readonly problem = signal('');
  protected readonly mapOpen = signal(false);
  private readonly places = signal<string[]>([]);
  private placesAsked = false;

  protected readonly isCountry = computed(() => Locations.isCountry(this.value().location));

  /** what matches what is typed: the countries and continents by name, and the places used already */
  protected readonly matches = computed(() => {
    const words = this.typed().trim().toLowerCase();
    if (!words) return [];
    const codes = [...this.locations.countries(), ...CONTINENTS.map((code) => ({ code, name: this.locations.name(code) }))];
    const named = codes.filter((c) => c.name.toLowerCase().includes(words)).sort((a, b) => Number(!a.name.toLowerCase().startsWith(words)) - Number(!b.name.toLowerCase().startsWith(words)));
    const placed = this.places()
      .map((key) => Locations.split(key))
      .filter((p) => p.place.toLowerCase().includes(words));
    return [...placed.map((p) => ({ location: p.code, place: p.place })), ...named.map((c) => ({ location: c.code }) as Located)].slice(0, MATCHES);
  });

  /** the places of the chosen country that are used already */
  protected readonly known = computed(() => this.places().map((key) => Locations.split(key)).filter((p) => p.code === this.value().location).map((p) => p.place));

  /** The places used already are read when somebody begins to say where. */
  protected async readPlaces(): Promise<void> {
    if (this.placesAsked) return;
    this.placesAsked = true;
    this.places.set(await this.locations.places());
  }

  protected type(text: string): void {
    this.typed.set(text);
    this.problem.set('');
    void this.readPlaces();
  }

  protected choose(item: Located): void {
    this.typed.set('');
    this.problem.set('');
    // the same country keeps its place and point; another one takes them away. A point from a photo stays when the first place is chosen in its country
    const now = this.value();
    const point = item.location === now.location && !now.place ? now.point : undefined;
    this.value.set(item.location === now.location && !item.place ? now : Locations.kept({ point, ...item }));
    if (item.place) void this.findPoint();
  }

  protected clear(): void {
    this.value.set({});
  }

  /** The first match is taken by Enter; with none, the AI is asked. */
  protected enter(event: Event): void {
    event.preventDefault();
    const first = this.matches()[0];
    if (first) this.choose(first);
    else void this.find();
  }

  /** Asks the AI where the typed text is. */
  protected async find(): Promise<void> {
    const text = this.typed().trim().slice(0, PLACE_MAX);
    if (!text || this.finding()) return;
    this.finding.set(true);
    this.problem.set('');
    try {
      const found = await this.locations.locate(text);
      if (found.location) {
        this.typed.set('');
        this.value.set(found);
      } else this.problem.set('notFound');
    } catch {
      this.problem.set('findFailed');
    } finally {
      this.finding.set(false);
    }
  }

  /** A place is typed (or taken away, and its point with it). */
  protected setPlace(text: string): void {
    const place = Locations.tidyPlace(text);
    const { location, place: before, point } = this.value();
    if (place === (before ?? '')) return;
    this.value.set(Locations.kept({ location, place, point: before ? undefined : point })); // (a point of a photo stays when its place is named)
    if (place) void this.findPoint();
  }

  /** The point of the chosen place, asked of the AI when there is none; nothing is said when it cannot be. */
  private async findPoint(): Promise<void> {
    const asked = this.value();
    if (!asked.location || !asked.place || asked.point) return;
    try {
      const found = await this.locations.locate(this.locations.label(asked));
      const now = this.value();
      if (found.location === asked.location && found.point && now.location === asked.location && now.place === asked.place && !now.point) this.value.set({ ...now, point: found.point });
    } catch {
      /* no point: the place is kept all the same */
    }
  }

  protected openMap(): void {
    this.mapOpen.set(true);
    void this.readPlaces();
  }

  /** what was chosen on the map: a country alone is chosen as anywhere else; a town or a spot is taken as it is */
  protected picked(item: Located): void {
    this.mapOpen.set(false);
    if (!item.place && !item.point) return this.choose(item);
    this.typed.set('');
    this.problem.set('');
    this.value.set(item);
  }

  protected pointed(point: Located['point'] | null): void {
    this.value.set(Locations.kept({ ...this.value(), point }));
  }
}
