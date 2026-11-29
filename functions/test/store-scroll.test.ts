import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The piece scroller has a button over each end of the way it scrolls: up and down beside the picture, left and right below it. (The frontend has no tests of its own: the sources are read.) */
const board = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", "src", "app", "board", "jigsaw-board", file), "utf8");

describe("the buttons of the piece scroller", () => {
  it("scroll it the way it scrolls", () => {
    const code = board("jigsaw-board.ts");
    expect(code).toContain("(this.stacked() ? this.storeScrollX() : this.storeScroll()) > 1");
    expect(code).toContain("this.storeScroll() + this.storeViewHeight() < this.storeInnerSize().height - 1");
    expect(code).toContain("this.stacked() ? { left: step } : { top: step }");
  });

  it("are on the left and right edges of the strip below the picture, and on the top and bottom of the one beside it", () => {
    const page = board("jigsaw-board.html");
    for (const [below, beside] of [["left", "up"], ["right", "down"]]) {
      expect(page).toContain(`[class.store-scroll-${below}]="stacked()" [class.store-scroll-${beside}]="!stacked()"`);
    }
  });
});
