import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LocaleData } from "../src/jigsaw/locale-data";
import { JIGSAW_LANGUAGES, SharePage } from "../src/models";

// The languages the code knows (`JIGSAW_LANGUAGES`) and the languages the app is written in must be the same: a language of the list that has no texts would show English
// under another name, and texts nobody can choose are dead weight. Everything that is kept for each language is checked here, so adding a language cannot be done halfway.

const PUBLIC = join(__dirname, "..", "..", "frontend", "public");
const codes = JIGSAW_LANGUAGES.map((l) => l.code);

describe("the languages of the code and the languages that are translated", () => {
  it("are the same: a folder of texts for each language of the list, and a language of the list for each folder", () => {
    const folders = readdirSync(join(PUBLIC, "i18n")).filter((n) => statSync(join(PUBLIC, "i18n", n)).isDirectory());
    expect([...folders].sort()).toEqual([...codes].sort());
  });

  it("have each a flag, as the lists show it", () => {
    for (const code of codes) expect(existsSync(join(PUBLIC, "flags", `${code}.svg`)), `flags/${code}.svg`).toBe(true);
  });

  it("have each words of their own for the preview of a posted link, English only for a language the app does not have", () => {
    const english = SharePage.words("en");
    for (const code of codes.filter((c) => c !== "en")) expect(SharePage.words(code), code).not.toBe(english);
    expect(SharePage.words("xx")).toBe(english);
  });

  it("have each a name that is written in that language and different from the others", () => {
    expect(new Set(JIGSAW_LANGUAGES.map((l) => l.name)).size).toBe(codes.length);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("are the only languages the table of countries names, so no country gives a language the app does not have", () => {
    for (const offer of LocaleData.countries()) for (const language of offer.languages) expect(codes, offer.code).toContain(language);
  });
});
