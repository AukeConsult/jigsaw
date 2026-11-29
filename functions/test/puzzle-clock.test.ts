import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The running time on top of a puzzle is part of the play: the pieces lie over it and it takes no press. (The frontend has no tests of its own: the sources are read.) */
const app = join(__dirname, "..", "..", "frontend", "src", "app");
const source = (file: string) => readFileSync(join(app, file), "utf8");

describe("the time on top of the puzzle", () => {
  it("is put on the board, and only for a timed round", () => {
    expect(source("jigsaw/puzzel/puzzel-board.ts")).toContain("<app-puzzel-clock board-top />");
    expect(source("board/jigsaw-board/jigsaw-board.html")).toContain('<ng-content select="[board-top]" />');
    expect(source("jigsaw/puzzel/puzzel-clock.ts")).toContain("round.item()?.timed !== false");
  });

  it("is centred over the board (the picture area), not over the working area with its scroller", () => {
    expect(source("board/jigsaw-board/jigsaw-board.html")).toContain('[style.left.px]="margin() + width() / 2"><ng-content select="[board-top]" />');
  });

  it("never takes a press, and has no layer of its own, so the pieces lie over it", () => {
    const clock = source("jigsaw/puzzel/puzzel-clock.ts");
    expect(clock).toMatch(/host: \{ class: '[^']*\bpe-none\b/);
    expect(clock).not.toMatch(/z-index|\bz-\d/);
  });
});
