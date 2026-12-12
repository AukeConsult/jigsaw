import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * **One game of a jigsaw is called a game, never a round, in everything people read**, in every language (in the code and the guides it is a round). The words that named it before are looked for in the texts of each
 * language; a shape of the pieces is called Round, and "round" is also a word for "around". (The frontend has no tests of its own: the files are read.)
 */
const i18n = join(__dirname, "..", "..", "frontend", "public", "i18n");

/** the words that named a round, by language (es, fr and it have always said partida, partie and partita) */
const OLD: Record<string, RegExp> = {
  da: /(?<!g)rund(e|en|er|ens|ers|erne)(?![a-zæøå])/i, // (not "grunde": reasons)
  de: /rund(e|en)(?![a-zäöüß])/i,
  en: /\brounds?\b/i,
  es: /\brondas?\b/i,
  fi: /kierro/i,
  fr: /\bmanches?\b|\brounds?\b/i,
  it: /\bround\b|\bmanche\b/i,
  ja: /ラウンド/,
  nb: /(?<!g)rund(e|en|er|ene|ens)(?![a-zæøå])/i,
  nl: /\brondes?\b/i,
  pl: /(?<![a-ząćęłńóśźż])rund(a|y|ę|ą|zie|om|ami|ach|)(?![a-ząćęłńóśźż])/i,
  pt: /\brondas?\b/i,
  sv: /omgång/i,
};
/** what says "round" and is not a game: the shape of the pieces, "round" for "around", and the addresses of links */
const ALLOWED = [/^\s*"round": "Round",?$/, /light runs round/, /lie round/, /\]\([^)]*\)/g];

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));

describe("the word for one game of a jigsaw", () => {
  it.each(Object.keys(OLD))("is not round in %s", (language) => {
    const found = files(join(i18n, language)).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        // only what a person reads: never the key of a JSON line, nor a placeholder
        .map((line) => (file.endsWith(".json") ? line.replace(/^\s*"[^"]*"\s*:/, (key) => (/"round": "Round"/.test(line) ? key : "")) : line).replace(/\{\{[^}]*\}\}/g, ""))
        .filter((line) => OLD[language].test(ALLOWED.reduce((text, allowed) => text.replace(allowed, ""), line.replace(/\r$/, "")))),
    );
    expect(found).toEqual([]);
  });
});
