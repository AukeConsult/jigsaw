import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * **The helpers of a puzzle are buttons where they work**: Show picture over the picture and Edges only over the scroller, on the board; they are not in the menu of the puzzle, and Full screen is in the Look panel.
 * (The frontend has no tests of its own: the sources are read.)
 */
const app = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(app, file), "utf8").replace(/\r\n/g, "\n");

describe("the helpers of a puzzle", () => {
  const board = source("app/board/jigsaw-board/jigsaw-board.html");

  it("has only the two panels as switches in the menu of the puzzle", () => {
    const menus = source("play/helper/menus.ts");
    const menu = menus.slice(menus.indexOf("export const jigsawMenu"), menus.indexOf("export const pictureMenu"));
    expect([...menu.matchAll(/toggle: '(\w+)'/g)].map((match) => match[1])).toEqual(["details", "look"]);
  });

  it.each(["toggle-help", "toggle-edges"])("has the button %s on the board, which the tips point at, and which takes no press from the board", (tip) => {
    const button = board.slice(board.lastIndexOf("<button", board.indexOf(`data-tip="${tip}"`)), board.indexOf("</button>", board.indexOf(`data-tip="${tip}"`)));
    expect(button).toContain("aria-pressed");
    // on or off is seen by more than the fill: a switch in the button
    expect(button).toContain("[class.bi-toggle-on]");
    expect(button).toContain("[class.bi-toggle-off]");
    expect(button).toContain('(pointerdown)="$event.stopPropagation()"');
  });

  it("offers them on a round of one's own that is not completed, and nowhere else", () => {
    expect(source("app/board/jigsaw-board/jigsaw-board.ts")).toContain("this.helperBanner() && !this.jigsawHelper.solved() && !this.viewOnly()");
    expect(board.match(/helpersOffered\(\)/g)).toHaveLength(2);
  });

  it("has Full screen in the Look panel, where the browser can", () => {
    const page = source("play/pages/jigsaw/jigsaw.html");
    expect(page).toContain("@if (screen.available)");
    expect(page).toContain('(change)="screen.flip()"');
    // (made with the main page, so the press that leads to a puzzle still fills the screen)
    expect(source("play/play-main/play-main.ts")).toContain("inject(FullScreen);");
  });
});
