/**
 * A small Markdown to HTML converter for the user guide: headings, paragraphs, bullet and numbered lists (nested by indenting), code (inline and in fences),
 * bold, italics, links, rules and the app's icons (`:bi-funnel:`, so a help page can show the button it tells of). Everything the text says is escaped first, so the result only has the tags this file makes (and a link only goes to a web
 * address, an e-mail address, a page of the app or a place on the same page).
 * **A post** gives a `MarkdownContext` and may also name by id its own images, a picture, a package or another post, and have a picture shown as a card; a guide gives none and is drawn as before (`functions/test/markdown.test.ts`).
 */

const escapeHtml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * What the text of a post may name by id, and where each leads, which the text of a guide may not (`![alt](image:ID)`, `[text](picture:ID)`, `package:ID`, `post:ID` and a line `::picture[ID]`, which is drawn as a card).
 * Without one these are not special: a guide is drawn as it always was. An id is only letters, digits, `-` and `_`, so nothing else can get into an address.
 */
export interface MarkdownContext {
  /** where an image that belongs to the post is read */
  imageSrc(id: string): string;
  /** the page of a picture (to play it), a package or another post */
  pageOf(kind: 'picture' | 'package' | 'post', id: string): string;
  /** the small copy of a picture, for its card */
  thumbOf(id: string): string;
  /** the word on the card's button (in the language of the reader) */
  playLabel: string;
  /** the word on the button of the card of a package */
  packageLabel: string;
  /** the ids of a few pictures of a package, shown on its card (none: the card has an icon; the page reads them after it is drawn the first time) */
  coversOf?(packageId: string): readonly string[];
}

const ID = '[A-Za-z0-9_-]{1,128}';

/** The card a whole line (or a whole cell of a table) says: `::picture[ID]`, or only `[words](picture:ID)` or `[words](package:ID)`; nothing when it says another thing or there is no context (a guide). */
function cardOf(text: string, context?: MarkdownContext): string | null {
  if (!context) return null;
  const card = new RegExp(`^::picture\\[(${ID})\\](?:\\{([a-z ]*)\\})?$`).exec(text.trim());
  if (card) return pictureCard(card[1], context, '', card[2]);
  const linked = new RegExp(`^\\[([^\\]\\n]+)\\]\\((picture|package):(${ID})\\)(?:\\{([a-z ]*)\\})?$`).exec(text.trim());
  if (!linked) return null;
  return linked[2] === 'picture' ? pictureCard(linked[3], context, linked[1], linked[4]) : packageCard(linked[3], context, linked[1], linked[4]);
}

/** The card of a package (a line or a cell that is only `[name](package:ID)`): its name and a button that leads to it. */
function packageCard(id: string, context: MarkdownContext, words: string, how = ''): string {
  const href = escapeHtml(context.pageOf('package', id));
  const text = `<p class="card-text text-body fw-semibold mb-2">${escapeHtml(words)}</p><span class="btn btn-primary">${escapeHtml(context.packageLabel)}</span>`;
  const covers = (context.coversOf?.(id) ?? []).slice(0, 3);
  if (!covers.length) return `<a class="card my-3 text-decoration-none${cardClasses(how)}" href="${href}"><div class="card-body d-flex align-items-center gap-3"><i class="bi bi-box-seam fs-1 text-primary" aria-hidden="true"></i><div>${text}</div></div></a>`;
  // three of its pictures in the frame, side by side, above its name
  const pictures = covers.map((cover) => `<div class="col-4"><span class="ratio ratio-4x3 d-block"><img class="object-fit-cover rounded" src="${escapeHtml(context.thumbOf(cover))}" alt="" decoding="async"></span></div>`).join('');
  return `<a class="card my-3 text-decoration-none${cardClasses(how)}" href="${href}"><div class="row g-1 mx-0 px-2 pt-2">${pictures}</div><div class="card-body">${text}</div></a>`;
}

/** The card of `::picture[ID]` (and of a line that is only `[words](picture:ID)`, which has its words on it): the picture's small copy and a button that leads to it, as a tile of the home page does. Bootstrap's own classes, no style of its own. */
function pictureCard(id: string, context: MarkdownContext, words = '', how = ''): string {
  const href = escapeHtml(context.pageOf('picture', id));
  return `<a class="card my-3 text-decoration-none${cardClasses(how)}" href="${href}"><img class="card-img-top" src="${escapeHtml(context.thumbOf(id))}" alt="" decoding="async"><div class="card-body">${words ? `<p class="card-text text-body">${escapeHtml(words)}</p>` : ''}<span class="btn btn-primary">${escapeHtml(context.playLabel)}</span></div></a>`;
}

/** The classes of the width words after an image or a card: a quarter, a half or three quarters of the text (none is the full width). */
const WIDTH: Record<string, string> = { small: ' w-25', medium: ' w-50', large: ' w-75' };
/** The classes of the place words of an image and of a card: `left` and `right` let the text run beside it, `center` puts it in the middle. */
const IMAGE_SIDE: Record<string, string> = { left: ' float-start me-3 mb-2', right: ' float-end ms-3 mb-2', center: ' d-block mx-auto' };
const CARD_SIDE: Record<string, string> = { left: ' float-start me-3', right: ' float-end ms-3', center: ' mx-auto' };

/** What an image or a card says after it in `{…}` (`{small left}`): a width and a place, as Bootstrap's classes (`side`: those of each place). Words it does not know are left out. */
function markClasses(how: string | undefined, side: Record<string, string>): string {
  const words = (how ?? '').split(' ');
  const word = (names: string[]) => names.find((w) => words.includes(w)) ?? '';
  return (WIDTH[word(Object.keys(WIDTH))] ?? '') + (side[word(Object.keys(side))] ?? '');
}

const imageClasses = (how?: string): string => `img-fluid rounded my-2${markClasses(how, IMAGE_SIDE)}`;
const cardClasses = (how?: string): string => markClasses(how, CARD_SIDE);

/** Bold, italics, strikethrough, code, links and (in a post) images inside a line of text. */
function inline(text: string, context?: MarkdownContext): string {
  const codes: string[] = []; // what is not drawn again by the rules below: code, and the images (their alt text is not emphasis)
  const keep = (html: string): string => {
    codes.push(html);
    return `\u0000${codes.length - 1}\u0000`;
  };
  let out = escapeHtml(text).replace(/`([^`]+)`/g, (_m, code: string) => keep(`<code>${code}</code>`));
  out = out.replace(/:(bi-[a-z0-9-]+):/g, (_m, icon: string) => keep(`<i class="bi ${icon}" aria-hidden="true"></i>`)); // an icon of the app (Bootstrap Icons)
  if (context) {
    out = out.replace(new RegExp(`!\\[([^\\]]*)\\]\\(image:(${ID})\\)(?:\\{([a-z ]*)\\})?`, 'g'), (_m, alt: string, id: string, how: string | undefined) => keep(`<img class="${imageClasses(how)}" src="${escapeHtml(context.imageSrc(id))}" alt="${alt}" decoding="async">`));
  }
  const place = (href: string): string | null => {
    if (/^(https?:\/\/|mailto:|\/|#)/.test(href)) return href;
    const named = context ? new RegExp(`^(picture|package|post):(${ID})$`).exec(href) : null;
    return named ? escapeHtml(context!.pageOf(named[1] as 'picture' | 'package' | 'post', named[2])) : null;
  };
  out = out
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=$|[\s).,;:!?])/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\s][^_]*)_(?=$|[\s).,;:!?])/g, '$1<em>$2</em>') // the same with underscores, which the bar of the editor writes (not inside a word: snake_case stays)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, href: string) => {
      const to = place(href);
      return to === null ? label : `<a href="${to}">${label}</a>`;
    });
  return out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)]);
}

/** The cells of a row of a table (`| a | b |`; `\|` is a bar inside a cell). */
function cellsOf(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return body.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A table: its head, the way each column is set (from the line of dashes: `:--` left, `:-:` middle, `--:` right) and its rows. Bootstrap's table classes; the look is `.markdown`. */
function tableOf(head: string, separator: string, rows: string[], context?: MarkdownContext): string {
  const heads = cellsOf(head);
  const align = cellsOf(separator).map((s) => (s.startsWith(':') && s.endsWith(':') ? ' class="text-center"' : s.endsWith(':') ? ' class="text-end"' : ''));
  const cell = (tag: string, text: string, i: number): string => `<${tag}${align[i] ?? ''}>${cardOf(text, context) ?? inline(text, context)}</${tag}>`;
  const body = rows.map((row) => {
    const cells = cellsOf(row);
    return `<tr>${heads.map((_h, i) => cell('td', cells[i] ?? '', i)).join('')}</tr>`;
  });
  return `<div class="table-responsive"><table class="table table-sm table-bordered"><thead><tr>${heads.map((h, i) => cell('th', h, i)).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`;
}

/** Converts Markdown text to HTML. A post gives its `context`; a guide gives none and is drawn as it always was. */
export function renderMarkdown(markdown: string, context?: MarkdownContext): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  const open: ('ul' | 'ol')[] = []; // the lists that are open, the innermost last
  const indents: number[] = [];
  let paragraph: string[] = [];
  let fence: string[] | null = null;
  let quoted: string[] = []; // the lines of a quote (`> words`) that is open

  const flush = (): void => {
    if (paragraph.length) html.push(`<p>${inline(paragraph.join(' '), context)}</p>`);
    paragraph = [];
  };
  const endQuote = (): void => {
    if (quoted.length) html.push(`<blockquote><p>${inline(quoted.join(' '), context)}</p></blockquote>`);
    quoted = [];
  };
  const closeOne = (): void => {
    html.push(`</li></${open.pop()}>`);
    indents.pop();
  };
  const closeLists = (): void => {
    while (open.length) closeOne();
  };

  for (let at = 0; at < lines.length; at++) {
    const line = lines[at];
    if (fence) {
      if (/^```/.test(line)) {
        html.push(`<pre><code>${escapeHtml(fence.join('\n'))}</code></pre>`);
        fence = null;
      } else fence.push(line);
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flush();
      closeLists();
      quoted.push(quote[1].trim());
      continue;
    }
    endQuote();
    if (/^```/.test(line)) {
      flush();
      closeLists();
      fence = [];
      continue;
    }
    if (line.includes('|') && at + 1 < lines.length && SEPARATOR.test(lines[at + 1]) && lines[at + 1].includes('|') && cellsOf(line).length === cellsOf(lines[at + 1]).length) {
      flush();
      closeLists();
      const rows: string[] = [];
      let end = at + 2;
      while (end < lines.length && lines[end].trim() && lines[end].includes('|')) rows.push(lines[end++]);
      html.push(tableOf(line, lines[at + 1], rows, context));
      at = end - 1;
      continue;
    }
    const card = cardOf(line, context); // a picture alone on its line is shown as the picture
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const item = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (card) {
      flush();
      closeLists();
      html.push(card);
    } else if (heading) {
      flush();
      closeLists();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2], context)}</h${level}>`);
    } else if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      flush();
      closeLists();
      html.push('<hr>');
    } else if (item) {
      flush();
      const indent = item[1].length;
      const kind = /\d/.test(item[2]) ? 'ol' : 'ul';
      if (!open.length || indent > indents[indents.length - 1]) {
        html.push(`<${kind}><li>`);
        open.push(kind);
        indents.push(indent);
      } else {
        while (open.length > 1 && indent < indents[indents.length - 1]) closeOne();
        html.push('</li><li>');
      }
      html.push(inline(item[3], context));
    } else if (!line.trim()) {
      flush();
      closeLists();
    } else if (open.length && /^\s+\S/.test(line)) {
      html.push(' ' + inline(line.trim(), context)); // the next line of a list item
    } else {
      closeLists();
      paragraph.push(line.trim());
    }
  }
  flush();
  endQuote();
  closeLists();
  if (fence) html.push(`<pre><code>${escapeHtml((fence as string[]).join('\n'))}</code></pre>`);
  return html.join('');
}
