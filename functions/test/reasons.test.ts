import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AccountLimits, PRIVATE_PICTURES_MAX, JIGSAW_LANGUAGES, REASONS, ReasonKey, Reasons } from "../src/models";

// A reason a person can meet is said in their language: written once (`Reasons`), translated in every language, and shown through `reasonText` (`frontend/src/app/core/reason.ts`).

const root = join(__dirname, "..", "..");
const keys = Object.keys(REASONS) as ReasonKey[];
const holes = (text: string): string[] => (text.match(/\{\{\w+\}\}/g) ?? []).sort();
const textsOf = (language: string): Record<string, string> => JSON.parse(readFileSync(join(root, "frontend/public/i18n", language, "reasons.json"), "utf8")) as Record<string, string>;
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

describe("the reasons a person can meet", () => {
  it("are all translated in every language, with the same numbers", () => {
    for (const { code } of JIGSAW_LANGUAGES) {
      const texts = textsOf(code);
      expect(Object.keys(texts).sort(), code).toEqual([...keys].sort());
      for (const key of keys) {
        expect(texts[key].trim(), `${code}: ${key}`).not.toBe("");
        expect(holes(texts[key]), `${code}: ${key}`).toEqual(holes(REASONS[key]));
        if (code !== "en") expect(texts[key], `${code}: ${key} is still English`).not.toBe(REASONS[key]);
      }
    }
    expect(textsOf("en")).toEqual(REASONS);
  });

  it("are found again from the sentence, with their numbers", () => {
    for (const key of keys) {
      const values = Object.fromEntries(holes(REASONS[key]).map((hole, i) => [hole.slice(2, -2), 7 + i]));
      expect(Reasons.read(Reasons.say(key, values)), key).toEqual({ key, values: Object.fromEntries(Object.entries(values).map(([name, n]) => [name, String(n)])) });
    }
    expect(Reasons.read(AccountLimits.privateError("user", "owner", PRIVATE_PICTURES_MAX))?.key).toBe("privateFull");
    expect(Reasons.read("The grid must be a whole number.")).toBeNull();
    expect(Reasons.read("")).toBeNull();
  });

  it("are written in one place: the rules and the routes use the list", () => {
    const written = files(join(root, "functions/src"))
      .filter((file) => !file.endsWith("reasons.ts"))
      .flatMap((file) => {
        const code = readFileSync(file, "utf8");
        return keys.filter((key) => !holes(REASONS[key]).length && key !== "other" && new RegExp(`["'\`]${REASONS[key].replace(/[.*+?^$()|[\]\\{}]/g, "\\$&")}["'\`]`).test(code)).map((key) => `${key} in ${file}`);
      });
    expect(written).toEqual([]);
  });

  it("are never shown by a page as the API wrote them", () => {
    const raw = files(join(root, "frontend/src"))
      .filter((file) => /\.(ts|html)$/.test(file))
      .filter((file) => /apiError\([^)]*\)\s*(\?\?|\|\|)|set\(apiError\(/.test(readFileSync(file, "utf8")));
    expect(raw).toEqual([]);
  });
});
