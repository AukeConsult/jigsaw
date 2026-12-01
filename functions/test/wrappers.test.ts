import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** The native apps wrap the live site and start where a visit does, at the root. */
const root = join(__dirname, "..", "..");
const source = (file: string) => readFileSync(join(root, file), "utf8");

describe("where the native apps start", () => {
  it("is the root of the site, the same for Android, iPhone and Windows", () => {
    const capacitor = JSON.parse(source("frontend/capacitor.config.json")) as { server: { url: string } };
    expect(capacitor.server.url).toBe("https://karins-jigsaw.web.app/");
    expect(source("client-wrappers/windows/MainWindow.xaml.cs")).toContain(`private const string AppUrl = "${capacitor.server.url}";`);
  });
});
