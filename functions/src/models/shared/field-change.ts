// **A save of only some fields** of a picture or a package (`PATCH`): nothing else of the document is written, so nobody has to read the whole of it and send it back. Which fields can be saved alone, who
// may save them and what is written for them are said here; the checks of what the result may be are those of a save of the whole (`JigsawSettings.error`, `FeedItem.error`).

import { FeedItemData, FeedItems, FeedTexts } from './feed-item';
import { Grades } from './grade';
import { GeoPoint, Locations } from './location';
import { JigsawSettings, JigsawSpec, JigsawVisibilities, JigsawVisibility } from './jigsaw-settings';
import { JigsawTexts, Worded } from './jigsaw-texts';
import { REASONS } from './reasons';

/** What is written: these fields get these values, and these are taken away. */
export interface FieldWrite {
  set: Record<string, unknown>;
  remove: string[];
}

/** Who asks: the account, and whether it is an admin. */
export interface Asker {
  me: string | undefined;
  admin: boolean;
}

export const JIGSAW_CHANGE_FIELDS = ['name', 'description', 'categories', 'location', 'place', 'spot', 'point', 'visibility', 'grade'] as const;
export const PACKAGE_CHANGE_FIELDS = ['title', 'categories', 'location', 'place', 'spot', 'point', 'grade', 'visibility'] as const;

export type JigsawChange = Partial<Pick<JigsawSpec, 'name' | 'description' | 'categories' | 'location' | 'place' | 'spot' | 'visibility'> & { point: GeoPoint | null; grade: 'A' | 'B' | 'C' }>;
export type PackageChange = { title?: string; categories?: string[]; location?: string; place?: string; spot?: string; point?: GeoPoint | null; grade?: 'A' | 'B' | 'C'; visibility?: JigsawVisibility };

/** what an admin may change of a picture that is not their own (it has to be public) */
const ADMIN_JIGSAW_FIELDS: readonly string[] = ['name', 'categories', 'location', 'place', 'spot', 'point', 'grade', 'visibility'];

const LOCATION_FIELDS = ['location', 'place', 'spot', 'point'] as const;

/** The thing as the change of its location leaves it: **a place, a spot and a point belong to the country**, so another country takes away the ones that are not sent with it. */
function located<T extends { location?: unknown }>(before: T, change: object): T {
  const sent = change as { location?: unknown };
  return 'location' in sent && (sent.location || undefined) !== before.location ? { ...before, place: undefined, spot: undefined, point: undefined, ...change } : { ...before, ...change };
}

/** The fields a body names, when each is one that can be saved alone and there is at least one. */
function fieldsOf(body: unknown, allowed: readonly string[]): { change: Record<string, unknown> } | { error: string } {
  const change = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const names = Object.keys(change);
  if (!names.length || names.some((name) => !allowed.includes(name))) return { error: `Only these can be saved alone: ${allowed.join(', ')}.` };
  const grade = Grades.error(change['grade']);
  return grade ? { error: grade } : { change };
}

/** Why the class may not be set, or ''. */
function gradeRefusal(item: { visibility?: unknown }, change: object, { admin }: Asker): string {
  if (!('grade' in change)) return '';
  if (!admin) return 'Only an admin sets the class.';
  return Grades.isPublic(item) ? '' : REASONS.privateClass;
}

/** Of the pictures and packages of others an admin chooses only whether they are on the front page: public or owner public. */
const hides = (change: { visibility?: unknown }): boolean => 'visibility' in change && JigsawVisibilities.restricted(change.visibility as string);
const ADMIN_HIDES = 'An admin only puts what is another’s on the front page, or takes it off.';

export class JigsawFieldChange {
  static read(body: unknown): { change: JigsawChange } | { error: string } {
    return fieldsOf(body, JIGSAW_CHANGE_FIELDS) as { change: JigsawChange } | { error: string };
  }

  /**
   * Why who asks may not make this change, or ''. **Its owner** changes the words, the categories and who sees it (a jigsaw from before owners is any account's); **an admin** changes the name, the categories
   * and the class of anybody's public one; the class is an admin's alone.
   */
  static refusal(before: Pick<JigsawSpec, 'ownerUid' | 'visibility'>, change: JigsawChange, who: Asker): string {
    const grade = gradeRefusal(before, change, who);
    if (grade) return grade;
    if (!before.ownerUid || before.ownerUid === who.me) return '';
    if (!who.admin) return REASONS.ownerChange;
    if (!Grades.isPublic(before)) return 'An admin changes only the public pictures of others.';
    if (hides(change)) return ADMIN_HIDES;
    return Object.keys(change).every((name) => ADMIN_JIGSAW_FIELDS.includes(name)) ? '' : 'An admin changes only the name, the categories, the location and the class of the pictures of others.';
  }

  /** What is written for the change of this jigsaw, or why the jigsaw it would give is not allowed. Words that changed lose their translations (they are made anew). */
  static write(before: JigsawSpec, change: JigsawChange): FieldWrite | { error: string } {
    const settings = new JigsawSettings(located<JigsawSpec>(before, change));
    const error = settings.error();
    if (error) return { error };
    const after = settings.stored() as unknown as Record<string, unknown>;
    const write: FieldWrite = { set: {}, remove: [] };
    // (all three of a location are written together: what one of them was may be gone with a change of another)
    const names = new Set<string>(Object.keys(change));
    if (LOCATION_FIELDS.some((name) => names.has(name))) LOCATION_FIELDS.forEach((name) => names.add(name));
    for (const name of names) {
      if (after[name] === undefined) write.remove.push(name);
      else write.set[name] = after[name];
    }
    // (a motive difficulty that an older version kept among the categories is kept as the property when they are written)
    if ('categories' in change && after['motive']) write.set['motive'] = after['motive'];
    if (!JigsawTexts.same(before, after as unknown as Worded)) write.remove.push('translations');
    return write;
  }
}

export class PackageFieldChange {
  static read(body: unknown): { change: PackageChange } | { error: string } {
    const read = fieldsOf(body, PACKAGE_CHANGE_FIELDS);
    if ('error' in read) return read;
    const categories = FeedItems.categoriesError(read.change['categories']);
    if (categories) return { error: categories };
    // (a change of the location alone is checked with what the package has, after it is applied)
    const location = 'location' in read.change ? Locations.error(read.change) : '';
    return location ? { error: location } : { change: read.change as PackageChange };
  }

  /** Why who asks may not make this change, or ''. Its owner changes the title and the categories; an admin also those of anybody's public one, and the class, which is an admin's alone. */
  static refusal(before: FeedItemData, change: PackageChange, who: Asker): string {
    const grade = gradeRefusal(before, change, who);
    if (grade) return grade;
    if (FeedItems.mayChange(before, who.me, false)) return '';
    if (!who.admin) return REASONS.itsOwnerChange;
    if (!Grades.isPublic(before)) return 'An admin changes only the public packages of others.';
    return hides(change) ? ADMIN_HIDES : '';
  }

  /** The package as the change leaves it. A title is the one in the master language; the other words stay until they are translated anew (`FeedItems.toTranslate`). */
  static apply(before: FeedItemData, change: PackageChange, now: number): FeedItemData {
    const texts =
      change.title === undefined
        ? before.texts
        : FeedTexts.read(before.texts.map((t) => (t.language === before.masterLanguage ? { ...t, title: change.title, by: 'author' } : t)));
    const moved = located(before, Object.fromEntries(LOCATION_FIELDS.filter((name) => name in change).map((name) => [name, change[name]])));
    const after = { ...moved, texts, ...(change.categories ? { categories: change.categories } : {}), ...(change.grade ? { grade: change.grade } : {}), ...(change.visibility ? { visibility: change.visibility } : {}), updatedAt: now };
    return FeedItems.stored(after as unknown as Record<string, unknown>) as FeedItemData;
  }

  /** Whether the title is another: the other languages are then made anew. */
  static renames(before: FeedItemData, after: FeedItemData): boolean {
    const title = (data: FeedItemData) => FeedTexts.entryOf(data.texts, data.masterLanguage)?.title;
    return title(before) !== title(after);
  }

  /** What is written of the package the change gave (`after`, with the translations when the title changed). */
  static write(before: FeedItemData, after: FeedItemData, change: PackageChange): FieldWrite {
    const places = LOCATION_FIELDS.some((name) => name in change) ? LOCATION_FIELDS : [];
    const names = [...places, ...('categories' in change ? ['categories'] : []), ...('grade' in change ? ['grade'] : []), ...('visibility' in change ? ['visibility'] : []), ...(PackageFieldChange.renames(before, after) ? ['texts', 'sourceHash'] : []), 'updatedAt'] as const;
    const write: FieldWrite = { set: {}, remove: [] };
    for (const name of names) {
      const value = (after as unknown as Record<string, unknown>)[name];
      if (value === undefined) write.remove.push(name);
      else write.set[name] = value;
    }
    return write;
  }
}
