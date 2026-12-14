// What a person has narrowed the feeds of accounts to (`/play/<alias>/list`), **each feed for itself**: the choices of the filter and the icons that are on. Kept on the device and, for an account, with it, and **told to that
// account alone** (`JigsawUsers.publicOf`): it says whose feeds it looks at. A list is in the order of the changes, the last first, so the oldest is the one that goes when there are too many.

import { JigsawFilter, JigsawFilters } from './jigsaw-filter';

/** The icons over a feed that narrow it, in their order: the heart, the check, the star and the box. */
export const FEED_ICONS = ['favorites', 'solved', 'starred', 'packages'] as const;
export type FeedIcon = (typeof FEED_ICONS)[number];

/** how many feeds are remembered for one person */
export const FEED_FILTERS_MAX = 50;

/** What one feed is narrowed to. */
export interface FeedFilter {
  /** the id of the account whose feed it is */
  account: string;
  /** the choices of the filter */
  filter: JigsawFilter;
  /** the icons that are on */
  only: FeedIcon[];
}

/** (the same object every time, so a page that watches it is not told of a change that is none) */
const NO_CHOICE = JigsawFilters.empty();
const NO_ICONS: FeedIcon[] = [];

export class FeedFilters {
  /** The choices of the filter for this feed (everything, when none is made). */
  static filterOf(all: readonly FeedFilter[], account: string): JigsawFilter {
    return all.find((f) => f.account === account)?.filter ?? NO_CHOICE;
  }

  /** The icons that are on over this feed. */
  static onlyOf(all: readonly FeedFilter[], account: string): FeedIcon[] {
    return all.find((f) => f.account === account)?.only ?? NO_ICONS;
  }

  /**
   * Of a filter, what a feed can be narrowed by with it: **not who made it** (a feed is one account's, and there is nothing on it to take such a choice away with), nor what the icons say or what is followed.
   * The same filter when there is nothing to take away.
   */
  static choices(filter: JigsawFilter): JigsawFilter {
    if (!filter.owners.length && !filter.favorites && !filter.solved && !filter.starred && !filter.followed) return filter;
    const { favorites: _favorites, solved: _solved, starred: _starred, followed: _followed, ...chosen } = filter;
    return { ...chosen, owners: [] };
  }

  /** The list with this feed narrowed like this: it is put first; a feed with nothing chosen is not in it, and only the last changed are kept. */
  static with(all: readonly FeedFilter[], account: string, filter: JigsawFilter, only: readonly FeedIcon[]): FeedFilter[] {
    const rest = all.filter((f) => f.account !== account);
    const chosen = FeedFilters.choices(filter);
    if (!JigsawFilters.isOn(chosen) && !only.length) return rest;
    return [{ account, filter: chosen, only: FEED_ICONS.filter((icon) => only.includes(icon)) }, ...rest].slice(0, FEED_FILTERS_MAX);
  }

  /** What the search is asked for a feed narrowed like this. */
  static question(filter: JigsawFilter, only: readonly FeedIcon[]): JigsawFilter {
    const asked: JigsawFilter = { ...filter, ...(only.includes('favorites') ? { favorites: true as const } : {}), ...(only.includes('solved') ? { solved: true as const } : {}), ...(only.includes('starred') ? { starred: true as const } : {}) };
    return only.includes('packages') ? JigsawFilters.packagesOnly(asked) : asked;
  }

  /** Whether this is a list as the model has it (one kept on a device, or asked to be kept with an account). */
  static is(value: unknown): value is FeedFilter[] {
    if (!Array.isArray(value) || value.length > FEED_FILTERS_MAX) return false;
    const right = (f: Partial<FeedFilter> | null): boolean =>
      !!f && typeof f.account === 'string' && f.account.length > 0 && f.account.length <= 60 && !/[/\s]/.test(f.account) && JigsawFilters.is(f.filter) && Array.isArray(f.only) && f.only.every((icon) => (FEED_ICONS as readonly string[]).includes(icon));
    return value.every(right) && new Set(value.map((f: FeedFilter) => f.account)).size === value.length;
  }

  /** The list as it is kept: only the known fields. */
  static stored(all: readonly FeedFilter[]): FeedFilter[] {
    return all.map((f) => ({ account: f.account, filter: FeedFilters.choices(JigsawFilters.stored(f.filter)), only: FEED_ICONS.filter((icon) => f.only.includes(icon)) }));
  }
}
