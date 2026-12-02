// Checks the translations: (1) every key used in the frontend code exists in the English files, (2) every other language has the same
// files and keys as English, (3) lists English keys nobody uses (with --unused), (4) every page of the app with a menu has its help page, written in every language (`frontend/src/play/help-pages.ts`). Run: npm run check:i18n
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../frontend/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const i18n = join(root, 'public/i18n');
const flat = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const load = (lang) => {
  const dir = join(i18n, lang); const out = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const scope = f.slice(0, -5); const data = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    out[scope] = new Set(scope === 'common' ? flat(data) : flat(data).map((k) => `${scope}.${k}`));
  }
  return out;
};
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

const en = load('en'); const enKeys = new Set(Object.values(en).flatMap((s) => [...s]));
let problems = 0;
// the languages of the code (`JIGSAW_LANGUAGES`, `functions/src/models/shared/language.ts`) are the languages that are translated: a folder of texts and a flag for each, and no folder for a language the code does not have
const coded = [...readFileSync(join(root, '../functions/src/models/shared/language.ts'), 'utf8').matchAll(/code: '([a-z]{2,3})'/g)].map((m) => m[1]);
const folders = readdirSync(i18n).filter((l) => statSync(join(i18n, l)).isDirectory());
for (const code of coded) {
  if (!folders.includes(code)) { console.log(`${code}: is a language of the code, but has no folder of texts`); problems++; }
  if (!existsSync(join(root, 'public/flags', `${code}.svg`))) { console.log(`${code}: has no flag (public/flags/${code}.svg)`); problems++; }
}
for (const folder of folders) if (!coded.includes(folder)) { console.log(`${folder}: has texts, but is not a language of the code`); problems++; }
const used = new Map();
for (const file of [...walk(join(root, 'src/app')), ...walk(join(root, 'src/play'))].filter((f) => /\.(ts|html)$/.test(f) && !f.endsWith('.spec.ts'))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\b(?:tx?|tr)\(\s*'([A-Za-z][\w.-]*\.[\w.-]+)'(?!\s*\+)/g)) { if (!used.has(m[1])) used.set(m[1], relative(root, file)); }
}
for (const [key, file] of used) if (!enKeys.has(key) && !/^(titles\.|circle\.|errors\.)/.test(key)) { console.log(`missing in en: ${key}  (${file})`); problems++; }

for (const lang of readdirSync(i18n).filter((l) => l !== 'en' && statSync(join(i18n, l)).isDirectory())) {
  const other = load(lang);
  for (const [scope, keys] of Object.entries(en)) {
    if (!other[scope]) { console.log(`${lang}: file ${scope}.json is missing`); problems++; continue; }
    for (const k of keys) if (!other[scope].has(k)) { console.log(`${lang}: ${k} is missing`); problems++; }
    for (const k of other[scope]) if (!keys.has(k)) { console.log(`${lang}: ${k} is not in English any more`); problems++; }
  }
}
// the help of each page: a text for each name in each language, and no text for a name that is gone
const helpNames = [...readFileSync(join(root, 'src/play/help-pages.ts'), 'utf8').split('] as const')[0].matchAll(/'([a-z/-]+)'/g)].map((m) => m[1]);
for (const lang of readdirSync(i18n).filter((l) => statSync(join(i18n, l)).isDirectory())) {
  const dir = join(i18n, lang, 'help');
  const written = existsSync(dir) ? walk(dir).map((f) => relative(dir, f).replace(/\\/g, '/').replace(/\.md$/, '')) : [];
  for (const name of helpNames) if (!written.includes(name) || !readFileSync(join(dir, `${name}.md`), 'utf8').trim()) { console.log(`${lang}: help/${name}.md is missing`); problems++; }
  for (const name of written) if (!helpNames.includes(name)) { console.log(`${lang}: help/${name}.md is the help of no page`); problems++; }
  // the table of contents (/play/info/help) links every one of them, by its title
  const contents = readFileSync(join(i18n, lang, 'jigsaw-guide.md'), 'utf8');
  for (const name of helpNames.filter((n) => written.includes(n))) {
    const title = readFileSync(join(dir, `${name}.md`), 'utf8').split('\n')[0].replace(/^# /, '').trim();
    if (!contents.includes(`[${title}](/play/info/help/${name})`)) { console.log(`${lang}: jigsaw-guide.md has no link to help/${name} by its title "${title}"`); problems++; }
  }
}
// every route of the app that shows a page says which help is its own. Not: the main page and a frame of tabs (they are no page of their own), the home page (its menu has Info), the welcome page of a posted link and the welcome splash (they have no menu) and the info pages themselves
const NO_HELP = ['PlayMain', 'PlayList', 'PlaySplash', 'PlayPictureView', 'PlayInfo', 'PlayInfoFrame', 'PlayPackageEdit'];
for (const line of readFileSync(join(root, 'src/play/play.routes.ts'), 'utf8').split('\n')) {
  for (const part of line.split(/(?=component: )/).filter((p) => p.startsWith('component: '))) {
    const page = /^component: (\w+)/.exec(part)[1];
    if (!NO_HELP.includes(page) && !part.includes('help: helpPage(')) { console.log(`play.routes.ts: the route of ${page} names no help page: ${line.trim().slice(0, 90)}`); problems++; }
  }
}

if (process.argv.includes('--unused')) {
  const code = walk(join(root, 'src/app')).filter((f) => /\.(ts|html)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  for (const k of enKeys) if (!used.has(k) && !code.includes(`'${k}`) && !/^(circle\.|errors\.|titles\.)/.test(k)) console.log(`unused: ${k}`);
}
console.log(problems ? `\n${problems} problem(s)` : 'Translations are in order.');
process.exit(problems ? 1 : 0);
