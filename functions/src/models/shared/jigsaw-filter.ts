import { JigsawCategories } from './category';
import { AROUND_KM, Around, ContinentOf, Located, Locations, SEARCH_MAX_LOCATIONS } from './location';
import { MapPin } from './map-pins';
import { FILTER_KINDS, FilterKind, JigsawKinds } from './jigsaw-kind';
import { JigsawMotives, MotiveLevel } from './motive';
import { DIFFICULTIES, Difficulty, JigsawQuery, JigsawSearch, NO_OWNER, SEARCH_MAX_CATEGORIES, SEARCH_MAX_OWNERS, SEARCH_MAX_TEXT, SIZE_CLASSES, SizeClass } from './jigsaw-search';

/** What a person has chosen to look for on a page (a filter of jigsaws): a list that is empty is "all". Each list means "any of these", and the lists together "and". The choices a page remembers, and what the search is asked. */
export interface JigsawFilter {
  /** words in the name or the author */
  text: string;
  /** what the tile is, the row Type: a picture, a ready jigsaw, a package, or any of them (none chosen is all of them) */
  kinds: FilterKind[];
  /** categories and sub-categories (`nature`, `nature/forest`) */
  categories: string[];
  /** where they are from: continents, countries and places in countries (`Locations`) */
  locations: string[];
  /** a circle searched in, instead of places: never both (`JigsawFilters.circled`) */
  around?: Around;
  sizes: SizeClass[];
  difficulties: Difficulty[];
  /** the levels of the motive difficulty */
  motives: MotiveLevel[];
  /** the users (UIDs) who made the jigsaws */
  owners: string[];
  /** only the jigsaws the user has ticked as favorites (left out when it is not) */
  favorites?: true;
  /** only the jigsaws the user has solved (left out when it is not) */
  solved?: true;
  /** only the jigsaws that have been played in two rounds or more, the ones with the star (left out when it is not) */
  starred?: true;
  /** only what the user follows (left out when it is not) */
  followed?: true;
}

/** The parts of a filter, in the order a page shows them. */
export type JigsawFilterField = keyof JigsawFilter;
export const JIGSAW_FILTER_FIELDS: readonly JigsawFilterField[] = ['text', 'kinds', 'categories', 'locations', 'around', 'sizes', 'difficulties', 'motives', 'owners', 'favorites', 'solved', 'starred', 'followed'];

/** The lists of a filter that are chosen by ticking, with what can be ticked in each and the most that can be. */
type TickedField = Exclude<JigsawFilterField, 'text' | 'around' | 'favorites' | 'solved' | 'starred' | 'followed'>;
const MOST: Record<TickedField, number> = { kinds: FILTER_KINDS.length, categories: SEARCH_MAX_CATEGORIES, locations: SEARCH_MAX_LOCATIONS, sizes: SIZE_CLASSES.length, difficulties: DIFFICULTIES.length, motives: JigsawMotives.keys().length, owners: SEARCH_MAX_OWNERS };

/** The lists of a filter that a link holds: those a person ticks in the choices (sizes, difficulties and words cannot be ticked there). */
const LINKED = ['kinds', 'categories', 'locations', 'motives', 'owners'] as const;

/** The rules of a filter of jigsaws: one place, so every page that has one (and its remembered choice) agrees. A filter is never changed: a choice gives a new one. */
export class JigsawFilters {
  /** The filter that asks for everything. */
  static empty(): JigsawFilter {
    return { text: '', kinds: [], categories: [], locations: [], sizes: [], difficulties: [], motives: [], owners: [] };
  }

  /** Whether any choice is made. */
  static isOn(filter: JigsawFilter): boolean {
    return filter.text.trim() !== '' || filter.kinds.length > 0 || filter.categories.length > 0 || filter.locations.length > 0 || !!filter.around || filter.sizes.length > 0 || filter.difficulties.length > 0 || filter.motives.length > 0 || filter.owners.length > 0 || filter.favorites === true || filter.solved === true || filter.starred === true || filter.followed === true;
  }

  /** Whether this is chosen in the filter: a category counts as chosen when one of its sub-categories is. */
  static isChosen(filter: JigsawFilter, field: TickedField, value: string): boolean {
    if (field === 'categories') return JigsawCategories.isChosen(filter.categories, value);
    return field === 'locations' ? Locations.isChosen(filter.locations, value) : (filter[field] as string[]).includes(value);
  }

  /** Whether this can be ticked now: it is ticked already (so it can be taken away), or there is room. */
  static canChoose(filter: JigsawFilter, field: TickedField, value: string): boolean {
    // (a place takes the place of its country, so there is always room for it then)
    if (field === 'locations') return Locations.isChosen(filter.locations, value) || filter.locations.length < MOST.locations || Locations.wider(value).some((wider) => filter.locations.includes(wider));
    return field === 'categories' ? JigsawCategories.canChoose(filter.categories, value, MOST.categories) : JigsawFilters.isChosen(filter, field, value) || filter[field].length < MOST[field];
  }

  /**
   * The filter after this is ticked, or taken away when it is ticked already. A category is ticked on its own (its sub-categories are left blank: every jigsaw in it is meant), and
   * a sub-category takes the place of its category (see `JigsawCategories.toggled`). Nothing changes when there is no room, or the value is not one that can be ticked.
   */
  static toggled(filter: JigsawFilter, field: TickedField, value: string, continentOf?: ContinentOf): JigsawFilter {
    // (ticking a place takes a circle away: where from is one choice or the other)
    if (field === 'locations') return { ...filter, around: undefined, locations: Locations.toggled(filter.locations, value, MOST.locations, continentOf) };
    if (field === 'categories') return { ...filter, categories: JigsawCategories.toggled(filter.categories, value, MOST.categories) };
    const allowed = field === 'kinds' ? JigsawKinds.isFilter(value) : field === 'sizes' ? SIZE_CLASSES.some((s) => s.key === value) : field === 'difficulties' ? DIFFICULTIES.some((d) => d.key === value) : field === 'motives' ? JigsawMotives.is(value) : value.length > 0;
    if (!allowed) return filter;
    const now = filter[field] as string[];
    if (now.includes(value)) return { ...filter, [field]: now.filter((v) => v !== value) };
    return now.length >= MOST[field] ? filter : { ...filter, [field]: [...now, value] };
  }

  /** The filter with what a circle of the map stands for as the only choice of where from: its name, or a small circle round it when it has none. */
  static atPin(filter: JigsawFilter, pin: MapPin): JigsawFilter {
    if (pin.near && pin.point) return JigsawFilters.circled(filter, { point: pin.point, km: AROUND_KM[0] });
    return { ...filter, around: undefined, locations: [pin.key] };
  }

  /** The filter with this circle searched in, or with none (null). A circle takes the place of the ticked places. */
  static circled(filter: JigsawFilter, around: Around | null): JigsawFilter {
    if (!around) return { ...filter, around: undefined };
    return Locations.isAround(around) ? { ...filter, locations: [], around: Locations.keptAround(around) } : filter;
  }

  /** Whether this is a filter as the model has it (a value that was kept on a device and read again is checked with this). */
  static is(value: unknown): value is JigsawFilter {
    const f = value as Partial<Record<JigsawFilterField, unknown>> | null;
    if (!f || typeof f !== 'object') return false;
    const list = (x: unknown, most: number, ok: (v: unknown) => boolean): boolean => Array.isArray(x) && x.length <= most && x.every(ok) && new Set(x).size === x.length;
    const id = (x: unknown) => x === NO_OWNER || (typeof x === 'string' && x.length > 0 && x.length <= 60 && !/[/\s~]/.test(x));
    return (
      typeof f.text === 'string' && f.text.length <= SEARCH_MAX_TEXT &&
      list(f.kinds ?? [], MOST.kinds, (k) => JigsawKinds.isFilter(k)) && // a filter kept before the kinds has none
      list(f.categories, MOST.categories, (k) => JigsawCategories.of(k) !== undefined) &&
      list(f.locations ?? [], MOST.locations, (k) => Locations.isKey(k)) && // a filter kept before the locations has none
      (f.around === undefined || Locations.isAround(f.around)) &&
      list(f.sizes, MOST.sizes, (k) => SIZE_CLASSES.some((s) => s.key === k)) &&
      list(f.difficulties, MOST.difficulties, (k) => DIFFICULTIES.some((d) => d.key === k)) &&
      list(f.motives ?? [], MOST.motives, (k) => JigsawMotives.is(k)) && // a filter kept before the motive difficulty has none
      list(f.owners, MOST.owners, id) &&
      (f.favorites === undefined || f.favorites === true) &&
      (f.solved === undefined || f.solved === true) &&
      (f.starred === undefined || f.starred === true) &&
      (f.followed === undefined || f.followed === true)
    );
  }

  /** The filter as it is kept: only the known fields (a filter that was kept before the kinds or the motives had none gets them), and the two switches only when they are on. */
  static stored(filter: JigsawFilter): JigsawFilter {
    return { text: filter.text, kinds: filter.kinds ?? [], categories: filter.categories, locations: filter.locations ?? [], ...(filter.around ? { around: Locations.keptAround(filter.around) } : {}), sizes: filter.sizes, difficulties: filter.difficulties, motives: filter.motives ?? [], owners: filter.owners, ...(filter.favorites ? { favorites: true } : {}), ...(filter.solved ? { solved: true } : {}), ...(filter.starred ? { starred: true } : {}), ...(filter.followed ? { followed: true } : {}) };
  }

  /**
   * The filter with these categories added, so what was just made is not left out of it. A filter with no category chosen looks at every category, so it is left as it is (adding one would narrow it); a category (or a
   * sub-category) that is chosen already, or whose category is chosen on its own (all of it is meant), is not added again; one that there is no room for is left out.
   */
  static withCategories(filter: JigsawFilter, categories: readonly string[]): JigsawFilter {
    if (!filter.categories.length) return filter;
    return categories.reduce((now, key) => (JigsawFilters.isChosen(now, 'categories', key) || now.categories.some((k) => key.startsWith(`${k}/`)) || !JigsawFilters.canChoose(now, 'categories', key) ? now : JigsawFilters.toggled(now, 'categories', key)), filter);
  }

  /** The filter with where this is from added, so what was just made is not left out of it (see `Locations.including`). A circle it is outside of is taken away. */
  static withLocation(filter: JigsawFilter, item: Located, continentOf?: ContinentOf): JigsawFilter {
    if (filter.around) return item.location && !Locations.within(filter.around, item) ? { ...filter, around: undefined } : filter;
    const locations = Locations.including(filter.locations, item, continentOf, MOST.locations);
    return locations.length === filter.locations.length ? filter : { ...filter, locations }; // (the same filter when nothing is added, so it is not saved again)
  }

  /** The filter with this publisher added, so what they just made is not left out of it (nothing chosen shows everybody's already; one there is no room for is left out). */
  static withOwner(filter: JigsawFilter, owner: string): JigsawFilter {
    return !filter.owners.length || filter.owners.includes(owner) || !JigsawFilters.canChoose(filter, 'owners', owner) ? filter : { ...filter, owners: [...filter.owners, owner] };
  }

  /**
   * **A filter as a link holds it** (`/play/list?…`, written as the search is asked; '' when there is nothing to hold): what is ticked, the circle with its name (`near`) and the star. **Nothing that is the person's own** is in it
   * (favorites, solved, followed, the pictures of the packages they added), since it would mean something else to whoever opens the link.
   */
  static linkQuery(filter: JigsawFilter): string {
    const params: [string, string][] = [];
    for (const field of LINKED) {
      const values = (filter[field] as string[]).filter((value) => value !== 'addedPackage');
      if (values.length) params.push([field, values.join(',')]);
    }
    if (filter.around) {
      params.push(['around', Locations.aroundText(filter.around)]);
      if (filter.around.name) params.push(['near', filter.around.name]);
    }
    if (filter.starred) params.push(['starred', 'true']);
    return params.map(([name, value]) => `${name}=${encodeURIComponent(value).replace(/%2C/g, ',').replace(/%2F/g, '/')}`).join('&');
  }

  /** The filter a link holds (its parameters, as the address gives them), or null when it holds none. Anybody can write an address: what the search would not be asked for is left out, and the rest is taken. */
  static fromLink(params: Record<string, unknown>): JigsawFilter | null {
    const text = (name: string): string => (typeof params[name] === 'string' ? (params[name] as string) : '');
    const allowed = (field: string, value: string): boolean => value !== '' && value !== 'addedPackage' && !('error' in JigsawSearch.parse({ [field]: value }));
    let filter = JigsawFilters.empty();
    for (const field of LINKED) {
      const values = [...new Set(text(field).split(','))].filter((value) => allowed(field, value));
      filter = { ...filter, [field]: values.slice(0, MOST[field]) };
    }
    const around = Locations.parseAround(text('around'));
    const name = Locations.tidyPlace(text('near'));
    if (around) filter = JigsawFilters.circled(filter, Locations.isAround({ ...around, name }) ? { ...around, name } : around);
    if (text('starred') === 'true') filter = { ...filter, starred: true };
    return JigsawFilters.isOn(filter) ? filter : null;
  }

  /**
   * **The filter as the home page's packages button asks it** (the box on the top of the page): only packages, whatever kind is ticked, and **without the choices a package does not have** (size, difficulty, motive),
   * which would leave none. Everything else that is chosen (words, categories, where from, who made it) still narrows. The filter itself is not changed: this is only what is asked.
   */
  static packagesOnly(filter: JigsawFilter): JigsawFilter {
    return { ...filter, kinds: ['package'], sizes: [], difficulties: [], motives: [] };
  }

  /** What the search is asked for this filter: a list that is empty, and a text with no words, are left out. */
  static query(filter: JigsawFilter, page = 1, limit?: number): Partial<JigsawQuery> {
    const text = filter.text.trim();
    return {
      ...(filter.kinds.length ? { kinds: filter.kinds } : {}),
      ...(filter.categories.length ? { categories: filter.categories } : {}),
      ...(filter.locations.length ? { locations: filter.locations } : {}),
      ...(filter.around ? { around: filter.around } : {}),
      ...(filter.sizes.length ? { sizes: filter.sizes } : {}),
      ...(filter.difficulties.length ? { difficulties: filter.difficulties } : {}),
      ...(filter.motives.length ? { motives: filter.motives } : {}),
      ...(filter.owners.length ? { owners: filter.owners } : {}),
      ...(text ? { text } : {}),
      ...(filter.favorites ? { favorites: true as const } : {}),
      ...(filter.solved ? { solved: true as const } : {}),
      ...(filter.starred ? { starred: true as const } : {}),
      ...(filter.followed ? { followed: true as const } : {}),
      page,
      ...(limit !== undefined ? { limit } : {}),
    };
  }
}
