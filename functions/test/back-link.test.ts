import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * **Back is in the menu**, right under the name of the app, on every page that has a menu but the home page (where one starts), the pages of an account and the puzzle; no such page has a Back of its own. The sign-in page has no menu and keeps a link.
 * (The frontend has no tests of its own: the sources are read.)
 */
const app = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(app, file), "utf8").replace(/\r\n/g, "\n");
const menus = source("play/helper/menus.ts");

/** the statement that declares a name, up to the next empty line (or the end of the file) */
const statement = (name: string): string => {
  const found = new RegExp(`^(?:export )?const ${name}\\b[\\s\\S]*?(?=\\n\\n|(?![\\s\\S]))`, "m").exec(menus);
  if (!found) throw new Error(`no ${name} in menus.ts`);
  return found[0];
};

/** the menus with Back (those made by `browseMenu` have it from there) */
const WITH_BACK = ["pageEntries", "pageStart", "browseMenu", "infoMenu", "aroundAccount", "pictureMenu", "roundMenu", "mineMenu", "publishMenu"];
/** the menus of the account page and of the pages under it, made by `aroundAccount`, which has Back */
const ACCOUNT = ["accountMenu", "accountSubMenu"];
const BROWSING = ["packagesMenu", "packageMenu", "postMenu", "roundsMenu", "pictureRoundsMenu", "challengeMenu"];
/** the home page (and what its menu is made of), the pages of an account (its home page), the puzzle, and the pages with no menu */
const WITHOUT = ["mainEntries", "listMenu", "ownerMenu", "jigsawMenu", "nullMenu"];

/** every template and component of the app */
const files = (dir: string): string[] => readdirSync(join(app, dir), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(`${dir}/${entry.name}`) : /\.(html|ts)$/.test(entry.name) ? [`${dir}/${entry.name}`] : []));

describe("the way back", () => {
  it("is right under the name of the app", () => {
    expect(statement("TOP")).toContain("[BRAND, BACK]");
    expect(statement("BACK")).toContain("back: true");
  });

  it.each(WITH_BACK)("is in %s", (name) => {
    expect(statement(name)).toMatch(/\.\.\.TOP\b|pageEntries/);
  });

  it.each(BROWSING)("is in %s, a menu of the pages that browse", (name) => {
    expect(statement(name)).toContain("browseMenu(");
  });

  it.each(ACCOUNT)("is in %s", (name) => {
    expect(statement(name)).toContain("aroundAccount(");
  });

  it.each(WITHOUT)("is not in %s", (name) => {
    expect(statement(name)).not.toMatch(/\bTOP\b|\bBACK\b|pageEntries/);
  });

  it("is decided for every menu: a new one is added here with or without it", () => {
    const declared = [...menus.matchAll(/^export const (\w+Menu)\b/gm)].map((match) => match[1]);
    const known = [...WITH_BACK, ...ACCOUNT, ...BROWSING, ...WITHOUT, "pageMenu"]; // (pageMenu takes pageStart)
    expect(declared.filter((name) => !known.includes(name))).toEqual([]);
    expect(statement("pageMenu")).toContain("pageStart(");
  });

  it("is drawn by the menu, floating and as a bar, and leaves the info pages in one press", () => {
    expect(source("play/helper/helper.html").match(/@else if \(item\.back\)/g)).toHaveLength(2);
    expect(source("play/helper/helper.ts")).toContain("backFromPage(this.location, this.router)");
    expect(source("play/go-back.ts")).toContain("pageBeforeInfo()");
  });

  it("a shared link leads to a page with no menu, and the same page inside the app has one: of a challenge as of a picture (the address alone says which)", () => {
    const routes = source("play/play.routes.ts");
    for (const [outside, inside] of [["pictureview/:id", "picture/:id"], ["challengeview/:jigsawId/:playId", "challenge/:jigsawId/:playId"]]) {
      expect(routes.split("\n").find((line) => line.includes(`path: '${outside}'`))).toContain("menu: nullMenu");
      expect(routes.split("\n").find((line) => line.includes(`path: '${inside}'`))).not.toContain("nullMenu");
    }
  });

  it("is on no page itself, only on the sign-in page, which has no menu", () => {
    expect(files("play").concat(files("app")).filter((file) => source(file).includes("<app-back-link"))).toEqual(["app/logons/login/login.html"]);
  });
});
