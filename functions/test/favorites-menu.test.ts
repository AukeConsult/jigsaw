import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The switch of the home page menu that lists only the favorites. (The frontend has no tests of its own: the sources are read.) */
const front = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", file), "utf8");

describe("the Favorites switch of the menu", () => {
  it("is called Favorites, and its heart is filled and red while it is on", () => {
    expect(front("src/play/helper/menus.ts")).toContain("{ icon: 'bi-heart', onIcon: 'bi-heart-fill text-danger', toggle: 'favorites', key: 'play.myFavorites', english: 'Favorites' }");
    expect(JSON.parse(front("public/i18n/en/play.json").replace(/^﻿/, "")).myFavorites).toBe("Favorites");
    expect(front("src/play/helper/helper.html").split("[class]=\"isOn(toggle) && item.onIcon ? item.onIcon : item.icon\"").length).toBe(3); // the floating menu and the bar
  });
});
