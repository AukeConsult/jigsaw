import { JigsawCategories } from './category';
import { JIGSAW_MAX_NAME } from './jigsaw-settings';
import { JigsawLanguages } from './language';
import { GeoPoint, Located, Locations, PLACE_MAX } from './location';
import { JigsawMotives, MotiveLevel } from './motive';

// The classification of a jigsaw by what its picture shows: the categories it is in, how hard the motive is (the motive difficulty: a property of the jigsaw, not a category), and a name (never a description: a person writes that). The AI gives it as JSON; this is what is asked of it, and how what it
// says is checked before anything is used (the AI can say what is not allowed: a category that is not there, a name that is too long).

/** What the AI says about a picture. An empty name means it said none. */
export interface Classification {
  /** the keys of the categories and sub-categories (at most `CATEGORIES_MAX_PER_JIGSAW`) */
  categories: string[];
  /** the motive difficulty (a level of `JigsawMotives`), worked out from the AI's ratings of detail, contrast and colour, and landmark (`JigsawMotives.fromRatings`) */
  motive?: MotiveLevel;
  name: string;
  /** where it is from, only when the AI is certain (`Locations`): the code of a country or a continent, a place in the country and roughly where that is */
  location?: string;
  place?: string;
  point?: GeoPoint;
}

/** What the AI is told about a picture besides showing it, for where it is from. */
export interface LocationHints {
  name?: string;
  description?: string;
  /** where the photo was taken, rounded, when the person has let it be used */
  point?: GeoPoint;
  /** the places that are used already (`NO/Lofoten`), so the same place is written the same way */
  places?: readonly string[];
}

/** the most places that are told to the AI */
const PLACES_TOLD = 200;

export class Classifications {
  /** Something of what the AI can say is empty on a picture that has `has`: the name, the categories or the motive difficulty. */
  static lacks(has: Partial<Classification>): boolean {
    return !has.name?.trim() || !has.categories?.length || !has.motive;
  }

  /** What of a classification may be put on a picture that has `has`: **only what is empty there**, so nothing the person has typed or chosen is replaced. */
  static fill(has: Partial<Classification>, found: Classification): Partial<Classification> {
    return {
      ...Classifications.fillLocation(has, found),
      ...(!has.name?.trim() && found.name ? { name: found.name } : {}),
      ...(!has.categories?.length && found.categories.length ? { categories: found.categories } : {}),
      ...(!has.motive && found.motive ? { motive: found.motive } : {}),
    };
  }

  /**
   * What of a location the AI found may be put on a picture: all of it where there is none, and the place (with its point) in the country the picture has already. **A location does not by itself make a
   * picture lacking** (`lacks`): most pictures have none that can be told.
   */
  static fillLocation(has: Located, found: Located): Located {
    if (!has.location) return Locations.kept(found);
    if (has.location !== found.location || has.place || !found.place) return {};
    const { place, point } = Locations.kept(found);
    return { ...(place ? { place } : {}), ...(point && !has.point ? { point } : {}) };
  }

  /** The part of the AI's answer that says where, in the schema and in what it is told. */
  private static readonly WHERE_SCHEMA = { country: { type: 'string' }, place: { type: 'string' }, latitude: { type: ['number', 'null'] }, longitude: { type: ['number', 'null'] } };
  private static readonly WHERE_RULES =
    'country: the two-letter ISO 3166-1 code of the country, or one of 150 (Europe), 142 (Asia), 002 (Africa), 003 (North America), 005 (South America), 009 (Oceania), AQ (Antarctica) when only the continent is certain. ' +
    'place: the region, city or spot, by the name used locally in Latin letters, without commas; only together with a country code. ' +
    'latitude and longitude: roughly where that place is, or null. ' +
    '**Say where only when you are certain**: a famous landmark, or the words given with the picture say it. An ordinary garden, forest, beach, room or family photo gets an empty country, an empty place and null. Never guess.';

  /** The words about the picture that go with it to the AI ('' when there are none). */
  static hintText(hints: LocationHints): string {
    const places = [...(hints.places ?? [])].slice(0, PLACES_TOLD);
    return [
      hints.name?.trim() ? `Name given: ${hints.name.trim()}` : '',
      hints.description?.trim() ? `Description given: ${hints.description.trim()}` : '',
      hints.point ? `The photo was taken near latitude ${hints.point.lat}, longitude ${hints.point.lon}.` : '',
      places.length ? `Places already used (country/place), use the same spelling when it is one of them: ${places.join('; ')}` : '',
    ].filter(Boolean).join('\n');
  }

  /** The schema and the words of finding where a typed text is (`POST /jigsaw-locate`). */
  static whereSchema(): Record<string, unknown> {
    return { type: 'object', properties: Classifications.WHERE_SCHEMA, required: Object.keys(Classifications.WHERE_SCHEMA), additionalProperties: false };
  }

  static wherePrompt(places: readonly string[] = []): string {
    return ['A person types where a picture is from. Say which place on earth the text names; an empty country when it names none.', Classifications.WHERE_RULES, Classifications.hintText({ places })].filter(Boolean).join('\n');
  }

  /** Where the AI said, checked: only a code, a place and a point of the right form (whether the country exists is the service's to say). */
  static readWhere(raw: unknown): Located {
    const r = (raw ?? {}) as { country?: unknown; place?: unknown; latitude?: unknown; longitude?: unknown };
    const location = typeof r.country === 'string' ? r.country.trim().toUpperCase() : '';
    const place = Locations.tidyPlace(r.place).slice(0, PLACE_MAX);
    return Locations.kept({ location, place, point: place ? { lat: r.latitude, lon: r.longitude } : undefined });
  }

  /** The categories only a person sets: AI generated (what a maker states, so a guess would state it wrongly). The AI never answers with them. */
  static readonly BY_PERSON: readonly string[] = ['ai'];

  /** Every key the AI may answer with as a category: the categories and the sub-categories, but those only a person sets. */
  static keys(): string[] {
    return JigsawCategories.all().filter((c) => !Classifications.BY_PERSON.includes(c.key)).flatMap((c) => [c.key, ...c.subs.map((s) => s.key)]);
  }

  /** The JSON schema the AI answers in: the keys are the only values a category can have. */
  static schema(): Record<string, unknown> {
    return {
      type: 'object',
      properties: {
        categories: { type: 'array', items: { type: 'string', enum: Classifications.keys() } },
        detail: { type: 'integer', enum: [1, 2, 3, 4, 5] },
        colour: { type: 'integer', enum: [1, 2, 3, 4, 5] },
        landmark: { type: 'boolean' },
        name: { type: 'string' },
        ...Classifications.WHERE_SCHEMA,
      },
      required: ['categories', 'detail', 'colour', 'landmark', 'name', ...Object.keys(Classifications.WHERE_SCHEMA)],
      additionalProperties: false,
    };
  }

  /** What the AI is told: what to do, the categories with what they mean, how long the name is, and the language to write it in. */
  static prompt(language: string): string {
    const names = JigsawCategories.all().filter((c) => !Classifications.BY_PERSON.includes(c.key)).map((c) => `${c.key} (${c.name}${c.subs.length ? `: ${c.subs.map((s) => `${s.key} = ${s.name}`).join(', ')}` : ''})`);
    const writeIn = JigsawLanguages.nameOf(JigsawLanguages.is(language) ? language : 'en');
    return [
      'You classify the picture of a jigsaw puzzle.',
      'Answer with the categories the picture belongs to (at most 3, the best fit first; give a sub-category instead of its category when it clearly fits, not both; use "other" only when nothing else fits), and a short name.',
      `The categories, by key: ${names.join('; ')}.`,
      'Also rate how hard the motive itself is to put together, from how easy it is to tell the parts of the picture apart (not from how many pieces it will be cut into). You do not choose a level: you give three ratings, and the level is worked out from them. ' +
        'detail, from 1 to 5: how many different shapes, objects, edges and textures there are (1 = almost none: a plain surface, a sky, calm water; 3 = a normal photo with a mix of detailed and plain areas; 5 = very many, all over the picture). ' +
        'colour, from 1 to 5: contrast and colour, how strongly the parts differ in brightness and in colour (1 = one colour or only soft tones, everything about equally bright, fog, an overcast sky; 3 = some clear differences; 5 = many strong colours and clear light and dark differences everywhere). ' +
        'landmark: true when at least one thing clearly stands out from a plain picture (a mark, a line, an object), so a piece with it shows where it belongs; false when nothing does. ' +
        'Rate what you see in the whole picture: a plain area that takes up much of it counts for a lot, and when in doubt between two numbers, give the lower one.',
      `The name has at most ${JIGSAW_MAX_NAME} characters.`,
      `Write the name in ${writeIn}.`,
      `Also say where the picture is from: what it shows. ${Classifications.WHERE_RULES}`,
      'Do not name real people, and do not guess private details such as addresses; say what can be seen.',
    ].join('\n');
  }

  /**
   * The categories the AI gave, as one would choose them: only those that exist (once each, at most three), a sub-category instead of its category (not both), and "other" only when it is
   * all there is. **Never AI generated** (`BY_PERSON`): that is a person's choice.
   */
  static tidyCategories(raw: unknown): string[] {
    const keys = JigsawCategories.stored(Array.isArray(raw) ? raw.filter((k) => !Classifications.BY_PERSON.includes(k) && JigsawCategories.of(k)) : []);
    const withoutParents = keys.filter((key) => !keys.some((other) => other.startsWith(`${key}/`)));
    return withoutParents.length > 1 ? withoutParents.filter((key) => key !== 'other') : withoutParents;
  }

  /** What the AI said, checked: only the categories that exist (once each, at most three) and the motive difficulty when it is a level, and the name tidied and cut to its limit. Or why it cannot be used. */
  static read(raw: unknown): Classification | { error: string } {
    if (!raw || typeof raw !== 'object') return { error: 'The answer is not an object.' };
    const r = raw as { categories?: unknown; detail?: unknown; colour?: unknown; landmark?: unknown; motive?: unknown; name?: unknown };
    const tidy = (value: unknown, most: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most).trim() : '');
    const motive = JigsawMotives.fromRatings(r.detail, r.colour, r.landmark) ?? (JigsawMotives.is(r.motive) ? r.motive : undefined); // the level follows from the ratings; a level said outright is only used when there are no ratings
    return { categories: Classifications.tidyCategories(r.categories), ...(motive ? { motive } : {}), name: tidy(r.name, JIGSAW_MAX_NAME), ...Classifications.readWhere(raw) };
  }
}
