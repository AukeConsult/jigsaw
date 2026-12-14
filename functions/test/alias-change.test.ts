import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { JigsawUsers } from "../src/models";

// A new alias stops the addresses with the old one: an account that has added something is asked first.
describe("changing the alias", () => {
  it("changes the address of an account that has one, and not by capitals or spaces round it", () => {
    expect(JigsawUsers.changesAddress("leif", "leif2")).toBe(true);
    expect(JigsawUsers.changesAddress("leif", "")).toBe(true);
    expect(JigsawUsers.changesAddress("leif", "  Leif ")).toBe(false);
    expect(JigsawUsers.changesAddress("", "leif")).toBe(false); // the first alias: there is no address yet
  });

  it("waits for a yes on the account page (the frontend has no tests of its own: the source is read)", () => {
    const source = (file: string) => readFileSync(join(__dirname, "..", "..", "frontend", "src", file), "utf8");
    const edit = source("app/jigsaw/account-edit.ts");
    expect(edit).toContain("!== me.username && !this.held()) change.username");
    expect(edit).toContain("active = pictures.counts.all > 0 || packages.tiles.length > 0;");
    expect(source("play/pages/account/account.html")).toContain("edit.aliasWarning()");
  });
});
