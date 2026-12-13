import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** An iPhone keeps the page clear of its notch and of the bar at its bottom only while the page does not ask to cover them. (The frontend has no tests of its own: the sources are read.) */
const src = join(__dirname, "..", "..", "frontend", "src");

describe("the notch", () => {
  it("is left to the iPhone: the page does not ask to lie under it", () => {
    const page = readFileSync(join(src, "index.html"), "utf8");
    expect(page).toContain('name="viewport"');
    expect(page).not.toContain("viewport-fit");
    expect(readFileSync(join(src, "styles.scss"), "utf8")).not.toContain("safe-area-inset");
  });
});
