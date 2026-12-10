import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** Every page of the app, but the few named below, has a way back on it: the shared link, or one that names the fixed place it goes to. (The frontend has no tests of its own: the sources are read.) */
const app = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(app, file), "utf8");
const BACK = /<app-back-link\b|'play\.feed\.back'/;

/** for each folder of `play/pages`, the templates that are pages of their own */
const PAGES: Record<string, readonly string[]> = {
  account: ["play/pages/account/account.html"],
  "account-prefs": ["play/pages/account-prefs/account-prefs.ts"],
  "add-picture": ["play/pages/add-picture/add-picture.ts"],
  feed: ["play/pages/feed/feed-list.html", "play/pages/feed/feed-edit.html"],
  info: ["play/pages/info/info.ts"],
  many: ["app/jigsaw/jigsaw-batch/jigsaw-batch.html"],
  "my-packages": ["play/pages/my-packages/my-packages.ts"],
  "my-pictures": ["play/pages/my-pictures/my-pictures.ts"],
  "my-rounds": ["play/pages/my-rounds/my-rounds.ts"],
  package: ["play/pages/package/package.html"],
  "package-edit": ["play/pages/package-edit/package-edit.html"],
  packages: ["play/pages/packages/packages.ts"],
  picture: ["play/pages/picture/picture.html"],
  post: ["play/pages/post/post.html"],
  "picture-view": ["play/pages/picture-view/picture-view.html"], // inside the app (`/play/picture/:id`); the welcome of a posted link has none
  prefs: ["play/pages/prefs/prefs.html"],
  round: ["play/pages/round/round.html"],
  rounds: ["play/pages/rounds/rounds.ts"],
};

describe("the way back", () => {
  it("is on every page: a new page is added here with it (not on the home page, the welcome splash, the welcome page of a posted link and the challenge page, where one starts, nor on the puzzle, which fills the screen)", () => {
    const folders = readdirSync(join(app, "play", "pages")).sort();
    expect(folders).toEqual([...Object.keys(PAGES), "challenge", "jigsaw", "list", "splash"].sort());
  });

  it.each(Object.values(PAGES).flat().concat("app/logons/login/login.html", "app/payments/license/license.html"))("is on %s", (file) => {
    expect(source(file)).toMatch(BACK);
  });

  it("is on the info pages, so their menu has none", () => {
    const menus = source("play/helper/menus.ts");
    expect(menus.slice(menus.indexOf("export const infoMenu"), menus.indexOf("export const accountMenu"))).not.toContain("play.infoBack");
  });
});
