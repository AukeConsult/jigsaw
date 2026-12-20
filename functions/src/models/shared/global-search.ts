// **The search of everything**: one box of words that finds accounts, pictures and packages (`GET /jigsaw-search/global`, the page `/play/search`). The rules of who is found are the ones that exist already, not new ones:
// what the home page lists (public and what the person follows), and what the pages of an account list (its public and owner public pictures and packages); **never a private or hidden picture, a hidden package or
// what is private of an account**. The service applies them (`FeedEngine.search`); this file is the plain rules of the words, the accounts and the answer. **The categories** are the app's own fixed list, so the page finds them
// itself by their names in the reader's language (`GlobalSearch.categories`); a press leads to the pictures in one.

import { AccountLimits, Verifiable } from './account-limits';
import { JigsawCategories } from './category';
import type { FeedItemData } from './feed-item';
import type { JigsawSummary } from './jigsaw-search';

/** The fewest letters a search takes: one letter finds nearly everything, and is asked for at every key. */
export const GLOBAL_MIN_TEXT = 2;
/** The most letters (the same as the search of the pictures, `SEARCH_MAX_TEXT`). */
export const GLOBAL_MAX_TEXT = 60;

/** How many of each kind are sent at most, the best first; `total` says how many there were. */
export const GLOBAL_SENT = { accounts: 48, pictures: 48, packages: 24 } as const;

/** How many categories the search lists at most. */
export const GLOBAL_CATEGORIES_SHOWN = 12;

/** A category that fits the words: its name in the reader's language, its icon and, for a sub-category, the name of its category. */
export interface CategoryHit {
  key: string;
  name: string;
  icon: string;
  parent?: string;
}

/** An account as the search shows it: what anybody can read of it already (`JigsawUsers.publicOf`), never its country or its logins. */
export interface AccountHit {
  id: string;
  username: string;
  name: string;
  pictureAt?: number;
}

/** One kind of what was found. */
export interface FoundGroup<T> {
  items: T[];
  /** how many matched in all (the items are the best of them) */
  total: number;
}

/** What the search answers. */
export interface GlobalAnswer {
  accounts: FoundGroup<AccountHit>;
  pictures: FoundGroup<JigsawSummary>;
  packages: FoundGroup<FeedItemData>;
}

/** What an account that may be found has: a name, an alias and a page of its own (a verified login). */
type Findable = Verifiable & { id: string; username: string; name: string; pictureAt?: number; anonymous?: boolean };

export class GlobalSearch {
  /** The checked words of an address (`text`, and the `language` the person reads), or why not. */
  static parse(raw: Record<string, unknown>): { text: string; language?: string } | { error: string } {
    const { text, language } = raw;
    if (text !== undefined && typeof text !== 'string') return { error: 'text must be text.' };
    if (language !== undefined && typeof language !== 'string') return { error: 'language must be text.' };
    const words = (text ?? '').trim().replace(/\s+/g, ' ');
    if (words.length > GLOBAL_MAX_TEXT) return { error: `The text can be at most ${GLOBAL_MAX_TEXT} characters.` };
    if (words.length < GLOBAL_MIN_TEXT) return { error: `Write at least ${GLOBAL_MIN_TEXT} letters.` };
    return { text: words, ...(language ? { language } : {}) };
  }

  /** Whether the words are long enough to be asked for (the page asks only then). */
  static askable(text: string): boolean {
    const words = text.trim();
    return words.length >= GLOBAL_MIN_TEXT && words.length <= GLOBAL_MAX_TEXT;
  }

  /** How well a name fits the words: 0 when it begins with them, 1 when a word of it does, 2 otherwise (a smaller number comes first). */
  static fit(name: string, text: string): 0 | 1 | 2 {
    const own = name.toLowerCase();
    const wanted = text.trim().toLowerCase();
    if (own.startsWith(wanted)) return 0;
    return own.split(/[\s\-_.]+/).some((word) => word.startsWith(wanted.split(/\s+/)[0] ?? '')) ? 1 : 2;
  }

  /** Whether every word is in the name or the alias of the account (a part of a word is enough, case does not matter). */
  static accountMatches(user: Pick<Findable, 'name' | 'username'>, text: string): boolean {
    const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${user.name} ${user.username}`.toLowerCase();
    return wanted.length > 0 && wanted.every((word) => hay.includes(word));
  }

  /** The accounts that may be found: **one with a name, an alias and a public page** (`AccountLimits.hasFeed`: a verified login). A guest account has no page, so there is nothing to lead to. */
  static findable(user: Findable): boolean {
    return !user.anonymous && !!user.name && !!user.username && AccountLimits.hasFeed(user);
  }

  /** The accounts that fit the words, the best fit first, then by name; with their count. Only what anybody may read of an account is sent. */
  static accounts(users: readonly Findable[], text: string): FoundGroup<AccountHit> {
    const found = users
      .filter((user) => GlobalSearch.findable(user) && GlobalSearch.accountMatches(user, text))
      .map((user) => ({ user, fit: Math.min(GlobalSearch.fit(user.name, text), GlobalSearch.fit(user.username, text)) }))
      .sort((a, b) => a.fit - b.fit || a.user.name.localeCompare(b.user.name, undefined, { sensitivity: 'base' }));
    return {
      items: found.slice(0, GLOBAL_SENT.accounts).map(({ user }) => ({ id: user.id, username: user.username, name: user.name, ...(user.pictureAt ? { pictureAt: user.pictureAt } : {}) })),
      total: found.length,
    };
  }

  /**
   * **The categories that fit the words**, by their names in the language the reader has (`name`, from the texts of the app, which only the page has) or in English, a sub-category also by the name of its category. Each leads to the pictures in it
   * (`GlobalSearch.categoryLink`). The categories are the app's own fixed list, the same for everybody, so nothing here is about who may see what. Whole categories first, then the sub-categories, each in the order the app shows them.
   */
  static categories(text: string, nameOf: (key: string) => string, most = GLOBAL_CATEGORIES_SHOWN): CategoryHit[] {
    const wanted = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (!wanted.length) return [];
    const found = JigsawCategories.all().flatMap((category) => [category, ...category.subs]).flatMap((category) => {
      const parent = category.parent ? JigsawCategories.of(category.parent) : undefined;
      const hay = [nameOf(category.key), category.name, parent ? nameOf(parent.key) : '', parent?.name ?? ''].join(' ').toLowerCase();
      return wanted.every((word) => hay.includes(word)) ? [{ key: category.key, name: nameOf(category.key), icon: category.icon, ...(parent ? { parent: nameOf(parent.key) } : {}) }] : [];
    });
    return [...found.filter((c) => !c.parent), ...found.filter((c) => c.parent)].slice(0, most);
  }

  /** Where a category leads: the home page with that category as the filter (`sharedFilterGuard` makes it the person's filter), which is the pictures in it. */
  static categoryLink(key: string): { path: string; query: { categories: string } } {
    return { path: '/play/list', query: { categories: key } };
  }

  /** A group of what was found: the best `GLOBAL_SENT` of them, in the order given (a stable sort by how well the name fits, so the order within a fit is kept). */
  static group<T>(found: readonly T[], kind: keyof typeof GLOBAL_SENT, nameOf: (item: T) => string, text: string): FoundGroup<T> {
    const ordered = found.map((item, index) => ({ item, index, fit: GlobalSearch.fit(nameOf(item), text) })).sort((a, b) => a.fit - b.fit || a.index - b.index);
    return { items: ordered.slice(0, GLOBAL_SENT[kind]).map(({ item }) => item), total: found.length };
  }

  /** Nothing found of any kind. */
  static isEmpty(answer: GlobalAnswer): boolean {
    return !answer.accounts.total && !answer.pictures.total && !answer.packages.total;
  }
}
