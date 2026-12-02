import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The switches on the top of the lists (the heart and the green check), which the menu of the helper no longer has. (The frontend has no tests of its own: the sources are read.) */
const front = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", file), "utf8");

describe("the Favorites switch on the top of the lists", () => {
  it("is called Favorites, and its heart is filled and red while it is on", () => {
    const heart = front("src/app/jigsaw/favorites-switch/favorites-switch.ts");
    expect(heart).toContain("only() ? 'bi-heart-fill text-danger' : 'bi-heart'");
    expect(heart).toContain("play.myFavorites");
    expect(JSON.parse(front("public/i18n/en/play.json").replace(/^﻿/, "")).myFavorites).toBe("Favorites");
  });

  it("is no longer in the menu of the helper, which keeps no switch for it", () => {
    expect(front("src/play/helper/menus.ts")).not.toContain("toggle: 'favorites'");
    expect(front("src/play/helper/helper.html")).not.toContain("item.onIcon");
  });

  it("has the green check beside it: the solved ones, shown only while there is a solved one", () => {
    const check = front("src/app/jigsaw/solved-switch/solved-switch.ts");
    expect(check).toContain("only() ? 'bi-check-circle-fill text-success' : 'bi-check-circle'");
    expect(check).toContain("this.solved.ids().size > 0 || this.only()");
  });
});
