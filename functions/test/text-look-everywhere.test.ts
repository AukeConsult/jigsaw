import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The size and letters a person chose hold on every page: the root of the app says them, and the styles read them there. (The frontend has no tests of its own: the sources are read.) */
const src = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");

describe("the chosen size and letters of the text", () => {
  it("are said by the root, so the admin and signing in follow them as the app does", () => {
    const root = source("app/app.ts");
    expect(root).toContain("'[attr.data-text-size]': 'text.value().size'");
    expect(root).toContain("'[attr.data-font]': 'text.value().font'");
    expect(source("play/play-main/play-main.ts")).not.toContain("data-text-size");
  });

  it("are read from the root by the styles", () => {
    const styles = source("styles.scss");
    expect(styles).toContain(":root:has(app-root[data-text-size=");
    expect(styles).toContain(":root:has(app-root[data-font=");
    expect(styles).not.toMatch(/play-main\[data-(text-size|font)/);
  });
});
