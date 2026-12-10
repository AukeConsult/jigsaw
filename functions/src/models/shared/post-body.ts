import { fingerprint } from './fingerprint';
import { JigsawLanguages } from './language';
import { PartSizes } from './part-size';
import { Reasons } from './reasons';

// The body of a post: an information tile (`InfoItem`) that has more to read than its ingress. The ingress is the tile's own text (`FeedText.text`); the body is Markdown, kept apart from the tile, **one entry for
// each language** (`PostBody`), so the feed and the home page never carry it. The author writes the master language; the entries of the other languages are made by the AI (a later step) and carry the fingerprint of
// the master body they were made from, so a changed master body shows them as out of date, as `FeedItems.toTranslate` does for the words of a tile. Nothing here touches the words of a tile or its `sourceHash`.

/** The most characters of a body, in any language. */
export const POST_BODY_MAX = 20_000;

/** The most images a post can have uploaded to it. */
export const POST_IMAGES_MAX = 20;

/** An image that was uploaded this recently is never taken away by a save, so one that is uploaded before the text that names it is saved is not lost (milliseconds). */
export const POST_IMAGE_GRACE_MS = 24 * 60 * 60 * 1000;

/** The body of a post in one language. `by`: written by the author, or made by the AI from the master language. */
export interface PostBody {
  language: string;
  markdown: string;
  by: 'author' | 'ai';
  /** the fingerprint of the master body an AI entry was made from (the author's own entry has none) */
  sourceHash?: string;
}

/** What a body refers to by its own words (`[text](picture:ID)`, `![alt](image:ID)`, `::picture[ID]`): the ids, each once, in the order they come. */
/** the widths and the places of a card or an image that its mark names (none is the full width, in the text) */
const SIZES = ['small', 'medium', 'large'];
const PLACES = ['left', 'right', 'center'];

export interface PostReferences {
  /** the images that belong to the post */
  images: string[];
  /** the pictures that are linked to or shown as a card */
  pictures: string[];
  packages: string[];
  posts: string[];
}

const ID = '[A-Za-z0-9_-]{1,128}';

/** About how many characters the AI is given at a time: a long post is made in parts, so no answer takes longer than a request may. */
export const POST_CHUNK_MAX = 3000;

const unique = (found: IterableIterator<RegExpMatchArray>): string[] => [...new Set([...found].map((m) => m[1]))];

/** The text without its code (inline and in fences): code is only text and refers to nothing. */
const withoutCode = (markdown: string): string => markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');

export class PostBodies {
  /** The fingerprint of a body, to tell that an entry of the AI was made from these very words. */
  static hashOf(markdown: string): string {
    return fingerprint(markdown);
  }

  /** Whether this is the id of an image of a post (what stands in `![alt](image:ID)`). */
  static isImageId(value: unknown): value is string {
    return typeof value === 'string' && new RegExp(`^${ID}$`).test(value);
  }

  /** The reason this is not a body that may be kept, or ''. One rule for the form, the page and the API. */
  static error(markdown: unknown): string {
    if (typeof markdown !== 'string') return 'The text of a post must be text.';
    return markdown.trim().length > POST_BODY_MAX ? Reasons.say('postBodyLong', { max: POST_BODY_MAX }) : '';
  }

  /** The entries as they are kept: only the known ones, one for each language, the text trimmed and cut, an entry with no text left out. */
  static read(raw: unknown): PostBody[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: PostBody[] = [];
    for (const r of raw as Record<string, unknown>[]) {
      const language = r?.['language'];
      const markdown = typeof r?.['markdown'] === 'string' ? r['markdown'].trim().slice(0, POST_BODY_MAX) : '';
      if (!JigsawLanguages.is(language) || seen.has(language) || !markdown) continue;
      seen.add(language);
      const by = r['by'] === 'ai' ? ('ai' as const) : ('author' as const);
      const sourceHash = by === 'ai' && typeof r['sourceHash'] === 'string' && r['sourceHash'] ? r['sourceHash'].slice(0, 16) : undefined;
      out.push({ language, markdown, by, ...(sourceHash ? { sourceHash } : {}) });
    }
    return out;
  }

  static entryOf(bodies: readonly PostBody[], language: string): PostBody | undefined {
    return bodies.find((b) => b.language === language);
  }

  /** The body to show: the language's, else the master's (a body is one text: it is not mixed from two languages). */
  static pick(bodies: readonly PostBody[], language: string, master: string): PostBody | undefined {
    return PostBodies.entryOf(bodies, language) ?? PostBodies.entryOf(bodies, master);
  }

  /** The master body the entries of the AI were made from is gone or changed: these languages have a body that is out of date, or none. */
  static outOfDate(bodies: readonly PostBody[], master: string, languages: readonly string[]): string[] {
    const source = PostBodies.entryOf(bodies, master);
    if (!source) return [];
    const current = PostBodies.hashOf(source.markdown);
    return languages.filter((code) => {
      if (code === master) return false;
      const entry = PostBodies.entryOf(bodies, code);
      return !entry || (entry.by === 'ai' && entry.sourceHash !== current);
    });
  }

  /** The Markdown that links to a picture, a package or a post (the words of the link are given, or a stand-in), or, for `card`, the line that shows a picture as a card. */
  static linkTo(kind: 'picture' | 'package' | 'post', id: string, words = '', card = false, size = '', place = ''): string {
    const marks = [SIZES.includes(size) ? size : '', PLACES.includes(place) ? place : ''].filter(Boolean).join(' '); // (the width and the place of a card, as an image has them)
    const how = card && marks ? `{${marks}}` : '';
    if (card && kind === 'picture') return `::picture[${id}]${how}`;
    return `[${words.replace(/[\[\]\s]+/g, ' ').trim() || id}](${kind}:${id})${how}`;
  }

  /**
   * The text with `snippet` put in place of what is chosen between `start` and `end` (they are put right: inside the text, the smaller first), and where the cursor is then (after the snippet). **A block** (a card is
   * one, an image is better as one) stands alone: it gets a blank line before and after it unless it is already at the start or end of a line, so that it is not made part of a paragraph.
   */
  static inserted(text: string, start: number, end: number, snippet: string, block = false): { text: string; cursor: number } {
    const a = Math.max(0, Math.min(start, end, text.length));
    const b = Math.min(text.length, Math.max(start, end, 0));
    const before = text.slice(0, a);
    const after = text.slice(b);
    const lead = !block || !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const trail = !block || !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const put = lead + snippet + trail;
    return { text: before + put + after, cursor: before.length + lead.length + snippet.length + trail.length };
  }

  /**
   * **The words the tile of a post shows**: the beginning of the text as it is written, still Markdown (the tile draws it, so a list is a list and a heading a heading), cut at a line so no mark is left open, at most `max`
   * letters and `limit` words (the most a tile carries, that of the large size, when the tile is saved; the tile cuts it again to its own size), the rest is left out. A link to a picture, a package or a post is its words, and there are no images, picture cards or code (they say nothing in a tile). A first heading that is the title says nothing new and is left out. A first
   * line that is longer than the room is cut at a word and has no marks, so none is left open.
   */
  static ingressOf(markdown: string, max: number, title = '', limit = PartSizes.ingressWords('large')): string {
    const lines: string[] = [];
    let used = 0;
    let words = 0;
    let fence = false;
    let first = true;
    for (const raw of markdown.replace(/\r\n?/g, '\n').split('\n')) {
      if (/^\s*```/.test(raw)) {
        fence = !fence;
        continue;
      }
      if (fence || /^::picture\[[^\]]*\](?:\{[a-z ]*\})?\s*$/.test(raw)) continue;
      const line = raw
        .replace(/!\[[^\]]*\]\([^)]*\)(?:\{[a-z ]*\})?/g, '')
        .replace(/\[([^\]]*)\]\((?:picture|package|post|image):[^)]*\)(?:\{[a-z ]*\})?/g, '$1')
        .trimEnd();
      if (!line.trim()) {
        if (lines.length && lines[lines.length - 1]) lines.push(''); // one empty line between the parts
        continue;
      }
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      if (first && heading && title && heading[1].trim().toLowerCase() === title.trim().toLowerCase()) continue;
      first = false;
      const count = PostBodies.plain(line).split(' ').filter(Boolean).length;
      if (used + line.length + 1 > max || words + count > limit) {
        // the line that does not fit: its first words that do, without marks (none is left open), unless it is a heading, which would stand alone
        const room = limit - words;
        const part = heading && lines.length ? '' : PostBodies.cutAtWord(PostBodies.plain(line).split(' ').slice(0, Math.max(room, 0)).join(' '), max - used);
        if (part && (!lines.length || room >= 3)) lines.push(part);
        while (lines.length && (!lines[lines.length - 1] || /^#{1,6}\s/.test(lines[lines.length - 1]))) lines.pop(); // (a heading is not left as the last thing)
        break;
      }
      lines.push(line);
      used += line.length + 1;
      words += count;
    }
    return lines.join('\n').trim();
  }

  /** A line of Markdown as words: the marks of headings, lists, quotes, emphasis and code taken away, a link as its words. */
  private static plain(line: string): string {
    return (/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) ? '' : line)
      .replace(/^#{1,6}\s+/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)(?:\{[a-z ]*\})?/g, '$1')
      .replace(/^\s*>\s?/, '')
      .replace(/^\s*\|(.*)$/, (_m, row: string) => row.replace(/\|/g, ' '))
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/(^|[\s(])_([^_\s][^_]*)_(?=$|[\s).,;:!?])/g, '$1$2')
      .replace(/(\*\*|__|~~|`|\*)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Words cut at a space (when that keeps more than half of them) to at most `max` letters. */
  private static cutAtWord(words: string, max: number): string {
    if (words.length <= max) return words;
    const cut = words.slice(0, max);
    const space = cut.lastIndexOf(' ');
    return (space > max * 0.5 ? cut.slice(0, space) : cut).trim();
  }

  /**
   * The editor's marks round words (bold `**`, italic `_`, code `` ` ``): round what is chosen, or round `placeholder` to write over when nothing is; marks that are round the chosen words already (outside them, or the
   * first and last of them) are taken away, so the same press undoes it. Gives the new text and what is chosen in it.
   */
  static wrapped(text: string, start: number, end: number, mark: string, placeholder: string): { text: string; start: number; end: number } {
    const a = Math.max(0, Math.min(start, end, text.length));
    const b = Math.min(text.length, Math.max(start, end, 0));
    const chosen = text.slice(a, b);
    if (text.slice(Math.max(0, a - mark.length), a) === mark && text.slice(b, b + mark.length) === mark && a >= mark.length) {
      return { text: text.slice(0, a - mark.length) + chosen + text.slice(b + mark.length), start: a - mark.length, end: b - mark.length };
    }
    if (chosen.length >= 2 * mark.length && chosen.startsWith(mark) && chosen.endsWith(mark)) {
      const inner = chosen.slice(mark.length, chosen.length - mark.length);
      return { text: text.slice(0, a) + inner + text.slice(b), start: a, end: a + inner.length };
    }
    const word = chosen || placeholder;
    return { text: text.slice(0, a) + mark + word + mark + text.slice(b), start: a + mark.length, end: a + mark.length + word.length };
  }

  /**
   * The editor's marks at the start of a line (`# `, `## `, `- `, `1. `, `> `): on every line the choice touches (the line the cursor is on when nothing is chosen). Lines that have the mark already lose it, so the same press
   * undoes it; lines with another block mark get this one instead. A numbered list counts its lines. Gives the new text and the lines it touched as chosen.
   */
  static prefixed(text: string, start: number, end: number, prefix: string): { text: string; start: number; end: number } {
    const a = Math.max(0, Math.min(start, end, text.length));
    const b = Math.min(text.length, Math.max(start, end, 0));
    const from = text.lastIndexOf('\n', a - 1) + 1;
    const to = text.indexOf('\n', b > a && text[b - 1] === '\n' ? b - 1 : b);
    const lineEnd = to < 0 ? text.length : to;
    const lines = text.slice(from, lineEnd).split('\n');
    const numbered = /^\d+\. $/.test(prefix);
    const own = numbered ? /^\d+\. / : new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const any = /^(?:#{1,6} |[-*+] |\d+[.)] |> )/;
    const filled = lines.filter((l) => l.trim());
    const off = filled.length > 0 && filled.every((l) => own.test(l));
    let n = 0;
    const made = lines.map((l) => {
      if (!l.trim()) return l;
      const bare = l.replace(off ? own : any, '');
      return off ? bare : `${numbered ? `${++n}. ` : prefix}${bare}`;
    });
    const out = made.join('\n');
    return { text: text.slice(0, from) + out + text.slice(lineEnd), start: from, end: from + out.length };
  }

  /**
   * The editor's table mark: a table of two columns and one row under its head (`| a | b |`, a line of `---`, the row), as a block after the line that is chosen, with the first word of its head chosen to be written over.
   * `head` and `cell` are the words to write over, in the language of the person.
   */
  static tabled(text: string, start: number, end: number, head: string, cell: string): { text: string; start: number; end: number } {
    const chosenEnd = Math.max(0, Math.min(Math.max(start, end), text.length));
    const lineEnd = text.indexOf('\n', chosenEnd);
    const after = lineEnd < 0 ? text.length : lineEnd; // after the line the choice is on: a table never cuts a line in two
    const snippet = `| ${head} | ${head} |\n| --- | --- |\n| ${cell} | ${cell} |`;
    const made = PostBodies.inserted(text, after, after, snippet, true);
    const at = made.text.indexOf(snippet, after) + 2;
    return { text: made.text, start: at, end: at + head.length };
  }

  /**
   * The Markdown of a link to another site, from the address the person wrote (it must start with https:// or http:// and hold no space or bracket) and the words of the link (the address when there are none);
   * null when the address is not one. A link to a picture, a package or a post is made by `linkTo`.
   */
  static webLink(address: string, words = ''): string | null {
    const to = address.trim();
    if (!/^https?:\/\/[^\s()\[\]]+$/i.test(to)) return null;
    return `[${words.replace(/[\[\]\s]+/g, ' ').trim() || to}](${to})`;
  }

  /**
   * The mark with a size (and, for an image, a place) that the cursor or the chosen part of the text touches: an image mark (`![words](image:ID){small left}`) or a card that stands alone on a line or in a cell of a
   * table (`::picture[ID]{medium}`, `[words](picture:ID){medium}`, `[words](package:ID){medium}`), with where it is and the words of its `{…}` (none when it has none); null when it touches none. The editor offers to change
   * its size and place then.
   */
  static markAt(text: string, start: number, end: number): { kind: 'image' | 'card'; start: number; end: number; id: string; size: string; place: string } | null {
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    const read = (how: string | undefined) => {
      const words = (how ?? '').split(' ');
      return { size: SIZES.find((w) => words.includes(w)) ?? '', place: PLACES.find((w) => words.includes(w)) ?? '' };
    };
    for (const m of text.matchAll(new RegExp(`!\\[[^\\]]*\\]\\(image:(${ID})\\)(?:\\{([a-z ]*)\\})?`, 'g'))) {
      const from = m.index ?? 0;
      const to = from + m[0].length;
      if (lo <= to && hi >= from) return { kind: 'image', start: from, end: to, id: m[1], ...read(m[2]) };
    }
    const card = `(?:::picture\\[(${ID})\\]|\\[[^\\]\\n]+\\]\\((?:picture|package):(${ID})\\))`;
    for (const m of text.matchAll(new RegExp(`(?:^|(?<=\\|))[ \\t]*${card}(?:\\{([a-z ]*)\\})?[ \\t]*(?=\\||$)`, 'gm'))) {
      const from = (m.index ?? 0) + m[0].length - m[0].trimStart().length;
      const to = (m.index ?? 0) + m[0].trimEnd().length;
      if (lo <= to && hi >= from) return { kind: 'card', start: from, end: to, id: m[1] ?? m[2], ...read(m[3]) };
    }
    return null;
  }

  /** The text with the size and place of the mark between `start` and `end` set (empty: none); the mark's own words stay. Where the mark is then. */
  static markLooked(text: string, start: number, end: number, size: string, place: string): { text: string; start: number; end: number } {
    const base = text.slice(start, end).replace(/\{[a-z ]*\}$/, '');
    const how = [size, place].filter(Boolean).join(' ');
    const mark = base + (how ? `{${how}}` : '');
    return { text: text.slice(0, start) + mark + text.slice(end), start, end: start + mark.length };
  }

  /** What the text refers to. Code (inline and in fences) is only text and refers to nothing. */
  static references(markdown: string): PostReferences {
    const text = withoutCode(markdown);
    const link = (scheme: string) => unique(text.matchAll(new RegExp(`(?<!!)\\[[^\\]]*\\]\\(${scheme}:(${ID})\\)`, 'g')));
    const embedded = unique(text.matchAll(new RegExp(`^::picture\\[(${ID})\\](?:\\{[a-z ]*\\})?[ \\t]*$`, 'gm')));
    return {
      images: unique(text.matchAll(new RegExp(`!\\[[^\\]]*\\]\\(image:(${ID})\\)`, 'g'))),
      pictures: [...new Set([...link('picture'), ...embedded])],
      packages: link('package'),
      posts: link('post'),
    };
  }

  /**
   * Where the links, the images and the picture cards of a text lead: every address in `](…)` and every `::picture[id]` line, with those that come twice, sorted (a language may put the words in another order).
   * What a translation must keep: the words change, where they lead does not.
   */
  static targets(markdown: string): string[] {
    const text = withoutCode(markdown);
    const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    const cards = [...text.matchAll(new RegExp(`^::picture\\[(${ID})\\](?:\\{[a-z ]*\\})?[ \\t]*$`, 'gm'))].map((m) => `::picture[${m[1]}]`);
    return [...links, ...cards].sort();
  }

  /** Whether a translation leads to the same places as the text it was made from. */
  static sameTargets(original: string, translated: string): boolean {
    return JSON.stringify(PostBodies.targets(original)) === JSON.stringify(PostBodies.targets(translated));
  }

  /**
   * The text in parts of about `max` characters, to be made one at a time and put together with a blank line between (`parts.join('\n\n')` is the text with every run of blank lines made one). A part ends
   * where a paragraph does, never inside a code fence; one paragraph, or fence, that is longer than `max` is a part of its own.
   */
  static chunks(markdown: string, max: number = POST_CHUNK_MAX): string[] {
    const blocks: string[] = [];
    let block: string[] = [];
    let fence = false;
    const close = (): void => {
      if (block.length) blocks.push(block.join('\n'));
      block = [];
    };
    for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
      if (/^```/.test(line)) fence = !fence;
      else if (!fence && !line.trim()) {
        close();
        continue;
      }
      block.push(line);
    }
    close();
    const parts: string[] = [];
    let part = '';
    for (const text of blocks) {
      if (part && part.length + 2 + text.length > max) {
        parts.push(part);
        part = text;
      } else part = part ? `${part}\n\n${text}` : text;
    }
    return part ? [...parts, part] : parts;
  }
}
