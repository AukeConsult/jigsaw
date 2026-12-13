import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The running time of a round is on the puzzle page, outside the board, over the pieces, and takes no press. (The frontend has no tests of its own: the sources are read.) */
const src = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");

describe("the time on top of the puzzle", () => {
  it("is on the puzzle page, outside the board, and only for a timed round", () => {
    expect(source("play/pages/jigsaw/jigsaw.html")).toContain('<app-puzzel-clock class="puzzle-clock" />');
    expect(source("app/jigsaw/puzzel/puzzel-board.ts")).not.toContain("app-puzzel-clock");
    expect(source("app/board/jigsaw-board/jigsaw-board.html")).not.toContain("board-top");
    expect(source("app/jigsaw/puzzel/puzzel-clock.ts")).toContain("round.item()?.timed !== false");
  });

  it("is centred at the very top of the page, over the working area and its pieces, with a layer token of the play band", () => {
    const styles = source("styles.scss");
    expect(styles).toMatch(/\.puzzle-clock \{\s*position: absolute;\s*top: 0;\s*left: 50%;\s*transform: translateX\(-50%\);\s*z-index: var\(--app-z-clock\);/);
    const clock = Number(/--app-z-clock: (\d+);/.exec(styles)?.[1]);
    expect(clock).toBeGreaterThan(Number(/--app-z-play: (\d+);/.exec(styles)?.[1])); // over the board (the play)
    expect(clock).toBeLessThan(Number(/--app-z-overlay: (\d+);/.exec(styles)?.[1])); // under every menu and panel
    expect(Number(/--app-z-sidebar: (\d+);/.exec(styles)?.[1])).toBeGreaterThan(clock);
  });

  it("the help picture is over the board and under the panels, so it never hides them", () => {
    const z = (name: string) => Number(new RegExp(`--app-z-${name}: (\\d+);`).exec(source("styles.scss"))?.[1]);
    expect(z("helper")).toBeGreaterThan(z("play"));
    expect(z("helper")).toBeLessThan(z("sidebar"));
  });

  it("never takes a press, and has no number for a layer in its own file", () => {
    const clock = source("app/jigsaw/puzzel/puzzel-clock.ts");
    expect(clock).toMatch(/host: \{ class: '[^']*\bpe-none\b/);
    expect(clock).not.toMatch(/z-index|\bz-\d/);
    expect(source("styles.scss")).toMatch(/\.puzzle-clock \{[^}]*pointer-events: none;/);
  });
});
