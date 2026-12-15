import { Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { TranslocoDirective, provideTranslocoScope } from '@jsverse/transloco';
import { JigsawCategories, JigsawCategory } from '../../models/shared/category';
import { AccountAliases } from '../account-aliases';
import { preferenceSignal } from '../../core/preferences';
import { Around, CONTINENTS, Locations } from '../../models/shared/location';
import { JigsawSearchRequest, JigsawService } from '../jigsaw.service';
import { LocationMap } from '../location-map/location-map';
import { LocationService } from '../location.service';
import { FILTER_KINDS } from '../../models/shared/jigsaw-kind';
import { JigsawFilter, JigsawFilterField, JigsawFilters } from '../../models/shared/jigsaw-filter';
import { MapPin } from '../../models/shared/map-pins';
import { MOTIVES } from '../../models/shared/motive';
import { JigsawFacets, NO_OWNER, SEARCH_MAX_OWNERS } from '../../models/shared/jigsaw-search';

/** with more countries than this the continents are offered too, to tick all of one at once */
const CONTINENTS_FROM = 12;

/** The lists a filter has to tick from: the type (picture, ready jigsaw or package), the category, which every entry has (AI generated is one of them), the motive difficulty, which the AI sets, and the publisher. */
type TickedField = Extract<JigsawFilterField, 'kinds' | 'categories' | 'motives' | 'owners'>;

/**
 * The choices of what jigsaws to look for, all shown, to tick: the type, the categories (and, under each ticked one, its sub-categories, which can be left blank), the motive difficulties and who published them.
 * One or more can be ticked in each list: any of them is looked for, and what is ticked in the different lists together. Not the size and the difficulty (only ready jigsaws have them: a picture is cut, and its
 * difficulty chosen, in each round), and not the language (every picture is read in the reader's own). Use it wherever jigsaws are looked for: the page binds the filter (`[(filter)]`). Only the choices that have
 * pictures are shown; the count of what matches, centered at the bottom, and the calm message when nothing matches are in the component, and the title and the button that goes on are the page's. The rules are
 * those of `JigsawFilters`; this only turns what the person does into a new filter.
 */
@Component({
  selector: 'app-jigsaw-filter',
  imports: [TranslocoDirective, LocationMap],
  providers: [provideTranslocoScope('location'), provideTranslocoScope('jigsawList'), provideTranslocoScope('jigsawLevels'), provideTranslocoScope('jigsawCategories')],
  templateUrl: './jigsaw-filter.html',
})
export class JigsawFilterBar {
  /** what is chosen (a new filter is made at each choice) */
  readonly filter = model<JigsawFilter>(JigsawFilters.empty());
  /** how many jigsaws there are for each choice, with the rest of the filter kept (null until they are counted): shown beside each tick, and what the owners to tick from are */
  readonly facets = input<JigsawFacets | null>(null);
  /** the choices are for the feed of this account alone: there is no publisher to choose, and a circle is counted there */
  readonly account = input<string>();
  /** picture, ready cut and package: each offered only when there is one of it (see `available`) */
  protected readonly kinds = FILTER_KINDS;
  protected readonly categories = JigsawCategories.all();
  protected readonly motives = MOTIVES;
  protected readonly maxOwners = SEARCH_MAX_OWNERS;
  private readonly aliases = inject(AccountAliases);
  /** how many pictures match what is chosen (nothing when they are not counted, or none match: then the message for none is shown) */
  protected readonly matches = computed(() => this.facets()?.total || null);
  /** how many packages match, or none to say */
  protected readonly matchedPackages = computed(() => this.facets()?.packages || null);

  /** nothing matches what is chosen, no picture and no package (counted: the facets are there and say none) */
  protected readonly noneMatch = computed(() => this.facets()?.total === 0 && !this.facets()?.packages);

  constructor() {
    // a size or a difficulty kept from the time they could be ticked is taken away, so nothing filters unseen
    effect(() => {
      const filter = this.filter();
      if (filter.sizes?.length || filter.difficulties?.length) untracked(() => this.filter.set({ ...filter, sizes: [], difficulties: [] }));
    });
  }

  /**
   * Whether a choice is shown: **only what there are pictures of** (counted, with the rest of what is chosen kept), or what is ticked (so it can be taken away). All of them until they are counted.
   */
  private available(field: Exclude<TickedField, 'owners'>, value: string): boolean {
    const facets = this.facets();
    return !facets || (facets[field]?.[value] ?? 0) > 0 || JigsawFilters.isChosen(this.filter(), field, value);
  }

  /** the types to tick from: only the ones there are (picture, ready cut, package) */
  protected readonly shownKinds = computed(() => this.kinds.filter((k) => this.available('kinds', k)));
  /** the row of types is shown when there are two or more to choose between (one alone filters nothing), or one is ticked, so it can be taken away */
  protected readonly showKinds = computed(() => this.shownKinds().length > 1 || (this.filter().kinds?.length ?? 0) > 0);

  /** the categories to tick from: only the ones that have pictures */
  protected readonly shownCategories = computed(() => this.categories.filter((c) => this.available('categories', c.key)));
  protected readonly shownMotives = computed(() => this.motives.filter((m) => this.available('motives', m.key)));
  /**
   * The publishers to tick from, each by the alias of their account (as it is stamped on the tiles; else the name), in the order of those. A ticked one that has nothing with the rest of the choices stays, so it
   * can be taken away.
   */
  protected readonly shownOwners = computed(() => {
    const counted = this.facets()?.owners ?? [];
    const unseen = (this.filter().owners ?? []).filter((id) => !counted.some((u) => u.id === id)).map((id) => ({ id, name: '', count: 0 }));
    return [...counted, ...unseen]
      .map((u) => ({ ...u, label: u.id === NO_OWNER ? '' : this.aliases.of(u.id) || u.name }))
      .filter((u) => u.id === NO_OWNER || u.label)
      .sort((a, b) => (a.id === NO_OWNER ? 1 : 0) - (b.id === NO_OWNER ? 1 : 0) || a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  });

  /** the sub-categories of a ticked category to tick from: only the ones that have pictures */
  protected shownSubs(category: JigsawCategory): JigsawCategory['subs'] {
    return category.subs.filter((s) => this.available('categories', s.key));
  }

  /** the ticked categories that have sub-categories to tick from, in the order they are shown */
  protected readonly withSubs = computed(() => this.categories.filter((c) => c.subs.length && JigsawFilters.isChosen(this.filter(), 'categories', c.key)));

  // ----- where from (`Locations`): the countries that have something, the most first; the places under a chosen country; the continents when the countries are many -----

  protected readonly places = inject(LocationService);
  protected readonly mapOpen = signal(false);
  private readonly locationCounts = computed(() => this.facets()?.locations ?? {});

  /** the countries to tick from, each with how many it gives: those that have something, and the chosen ones (so they can be taken away) */
  protected readonly shownCountries = computed(() => {
    const counts = this.locationCounts();
    const chosen = (this.filter().locations ?? []).map((key) => Locations.split(key).code);
    return [...new Set([...Object.keys(counts).filter((key) => !key.includes('/')), ...chosen])]
      .filter((code) => Locations.isCountry(code))
      .map((code) => ({ code, name: this.places.name(code), count: counts[code] ?? 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  });

  /** every country is listed: the person pressed "More" (remembered) */
  protected readonly allCountries = preferenceSignal<boolean>('play.allCountries', false, (v): v is boolean => typeof v === 'boolean');
  protected readonly listedCountries = computed(() => (this.allCountries() ? this.shownCountries() : Locations.listed(this.shownCountries(), this.filter().locations ?? [])));
  /** there is something for "More" or "Show fewer" to do */
  protected readonly manyCountries = computed(() => Locations.listed(this.shownCountries(), this.filter().locations ?? []).length < this.shownCountries().length);

  /** the continents to tick from: all that have something when the countries are many; else only a chosen one, or one that something names without a country */
  protected readonly shownContinents = computed(() => {
    const counts = this.locationCounts();
    const countries = this.shownCountries();
    const many = countries.length > CONTINENTS_FROM;
    return CONTINENTS.map((code) => ({
      code,
      own: counts[code] ?? 0,
      count: (counts[code] ?? 0) + countries.filter((c) => this.places.continentOf(c.code) === code).reduce((sum, c) => sum + c.count, 0),
    })).filter((c) => (many && c.count > 0) || c.own > 0 || (this.filter().locations ?? []).includes(c.code));
  });

  /** the rows under the countries: under each chosen country its places (and its spots with no town), and under each chosen place its spots */
  protected readonly rows = computed(() =>
    this.shownCountries()
      .filter((c) => this.isPlace(c.code))
      .flatMap((c) => {
        const places = this.choicesUnder(c.code);
        const spots = places.filter((p) => this.isPlace(p.key)).map((p) => ({ key: p.key, name: p.name, choices: this.choicesUnder(p.key) }));
        return [{ key: c.code, name: c.name, choices: places }, ...spots].filter((row) => row.choices.length);
      }),
  );

  private choicesUnder(parent: string): { key: string; name: string; count: number }[] {
    const counts = this.locationCounts();
    return Locations.under([...Object.keys(counts), ...(this.filter().locations ?? [])], parent)
      .map((key) => ({ key, name: Locations.split(key).spot || Locations.split(key).place, count: Locations.countOf(counts, key) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  /** what the map lights and tints */
  protected readonly mapChosen = computed(() => this.shownCountries().filter((c) => this.isPlace(c.code)).map((c) => c.code));
  protected readonly mapAvailable = computed(() => this.shownCountries().map((c) => c.code));

  /** whether this country, continent or place is chosen */
  protected isPlace(key: string): boolean {
    return Locations.isChosen(this.filter().locations ?? [], key);
  }

  protected canPlace(key: string): boolean {
    return JigsawFilters.canChoose(this.filter(), 'locations', key);
  }

  protected togglePlace(key: string): void {
    this.filter.set(JigsawFilters.toggled(this.filter(), 'locations', key, this.places.continentOf));
  }

  // ----- a circle, searched in instead of ticked places -----

  private readonly jigsaws = inject(JigsawService);

  /** what the map says a circle would find, with the rest of the filter kept */
  protected readonly countCircle = (around: Around): Promise<JigsawFacets> =>
    this.jigsaws.facets({ ...(JigsawFilters.query(JigsawFilters.circled(this.filter(), around)) as JigsawSearchRequest), account: this.account() });

  /** "Use it" on the map: the circle is searched in, and the map is closed */
  protected circle(around: Around): void {
    this.filter.set(JigsawFilters.circled(this.filter(), around));
    this.mapOpen.set(false);
  }

  /** "Show these pictures" of a circle of the map: its place is the choice of where from, and the map is closed */
  protected showPlace(pin: MapPin): void {
    this.filter.set(JigsawFilters.atPin(this.filter(), pin));
    this.mapOpen.set(false);
  }

  protected removeCircle(): void {
    this.filter.set(JigsawFilters.circled(this.filter(), null));
  }

  /** how many jigsaws a choice gives, as it is shown beside it (nothing until they are counted) */
  protected count(field: Exclude<TickedField, 'owners'>, value: string): string {
    const facets = this.facets();
    return facets ? `(${facets[field]?.[value] ?? 0})` : ''; // a server older than the kinds sends no counts for them: none, not a crash
  }

  protected chosen(field: TickedField, value: string): boolean {
    return JigsawFilters.isChosen(this.filter(), field, value);
  }

  protected canChoose(field: TickedField, value: string): boolean {
    return JigsawFilters.canChoose(this.filter(), field, value);
  }

  /** Ticks the value, or takes it away when it is ticked. */
  protected toggle(field: TickedField, value: string): void {
    this.filter.set(JigsawFilters.toggled(this.filter(), field, value));
  }
}
