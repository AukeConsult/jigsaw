import { Component, computed, effect, inject, output, signal, untracked } from '@angular/core';
import { JigsawSearchRequest, JigsawService } from '../../../app/jigsaw/jigsaw.service';
import { JigsawUserService } from '../../../app/jigsaw/jigsaw-user.service';
import { LocationMap } from '../../../app/jigsaw/location-map/location-map';
import { LocationService } from '../../../app/jigsaw/location.service';
import { ReadAgain } from '../../../app/jigsaw/read-again';
import { JigsawFilter, JigsawFilters } from '../../../app/models/shared/jigsaw-filter';
import { JigsawFacets } from '../../../app/models/shared/jigsaw-search';
import { Around, Locations } from '../../../app/models/shared/location';
import { MapPin } from '../../../app/models/shared/map-pins';
import { ListView } from '../../list-view';
import { PlayListFilter, homeQuestion, listQuestion } from '../../play-list-filter';

/**
 * **The map of where the pictures and packages are, under the icons of the home page** (as the choices of the filter are): the map the filter has (`app-location-map`), as a card in the page. Its circles count what
 * the home page shows with all that is chosen but where it is from, and what is taken on it is the filter's choice of where from, so the list under it follows.
 */
@Component({
  selector: 'play-home-map',
  imports: [LocationMap],
  host: { class: 'd-block' },
  template: `<app-location-map [inline]="true" [chosen]="chosen()" [available]="available()" [keys]="filter().locations" [around]="filter().around" [count]="count()" [pins]="facets()?.pins ?? null" (circled)="circle($event)" (ticked)="tick($event)" (showPlace)="showPlace($event)" (closed)="closed.emit()" />`,
})
export class PlayHomeMap {
  private readonly jigsaws = inject(JigsawService);
  private readonly users = inject(JigsawUserService);
  private readonly list = inject(PlayListFilter);
  private readonly view = inject(ListView);
  private readonly places = inject(LocationService);
  private readonly again = inject(ReadAgain);

  /** the close button of the map was pressed */
  readonly closed = output<void>();

  protected readonly filter = this.list.filter;
  /** the counts of what the home page shows now (null until they are there) */
  protected readonly facets = signal<JigsawFacets | null>(null);
  /** what the list is asked for now */
  private readonly question = computed(() => listQuestion(homeQuestion(this.filter(), this.view), !!this.users.acting()));

  /** what a circle round a tapped spot would find (made anew when the question changes, so it is counted again) */
  protected readonly count = computed(() => {
    const question = this.question();
    return (around: Around) => this.ask(JigsawFilters.circled(question, around));
  });

  /** the countries that are ticked, or have something ticked in them, and those that have something */
  protected readonly chosen = computed(() => [...new Set(this.filter().locations.map((key) => Locations.split(key).code))].filter((code) => Locations.isCountry(code)));
  protected readonly available = computed(() => Object.keys(this.facets()?.locations ?? {}).filter((key) => Locations.isCountry(key)));

  /** only the answer to the last count is used */
  private asked = 0;

  constructor() {
    effect(() => {
      const question = this.question();
      this.again.asked();
      untracked(() => void this.read(question));
    });
  }

  private ask(filter: JigsawFilter): Promise<JigsawFacets> {
    return this.jigsaws.facets(JigsawFilters.query(filter) as JigsawSearchRequest);
  }

  private async read(question: JigsawFilter): Promise<void> {
    const ticket = ++this.asked;
    await this.users.load(); // what a person may see depends on who they are
    const found = await this.ask(question).catch(() => null);
    if (ticket === this.asked && found) this.facets.set(found);
  }

  protected circle(around: Around): void {
    this.list.set(JigsawFilters.circled(this.filter(), around));
  }

  protected tick(key: string): void {
    this.list.set(JigsawFilters.toggled(this.filter(), 'locations', key, this.places.continentOf));
  }

  protected showPlace(pin: MapPin): void {
    this.list.set(JigsawFilters.atPin(this.filter(), pin));
  }
}
