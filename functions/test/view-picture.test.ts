import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The picture looked at on the page before the puzzle is one component, on top of every version of the page. (The frontend has no tests of its own: the sources are read.) */
const play = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", "src", "play", file), "utf8");

describe("the picture looked at", () => {
  it("is framed once by the page before the puzzle, which draws no picture of its own", () => {
    const page = play("pages/round/round.html");
    expect(page.split("<play-view-picture").length).toBe(2);
    expect(page).not.toContain("<img");
  });

  it("has the facts in the text under the picture, with no frame of their own", () => {
    const view = play("components/view-picture/view-picture.html");
    expect(view).not.toMatch(/class="[^"]*\bcard\b/);
    expect(view.indexOf("j.width")).toBeLessThan(view.indexOf("j.motive"));
  });

  it("has Share stamped on the picture, once, not under the page", () => {
    expect(play("components/view-picture/view-picture.html")).toContain('<play-share-picture [jigsaw]="j" [onPicture]="!noPicture()" />');
    expect(play("pages/round/round.html")).not.toContain("play-share-picture");
  });

  it("always shows them", () => {
    expect(play("components/view-picture/view-picture.html")).not.toContain("<button");
  });
});
