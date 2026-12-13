import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** A tile keeps only the id of its owner: the name it is shown with is read from the account, and must not be one read before it was changed. (The frontend has no tests of its own: the sources are read.) */
const src = join(__dirname, "..", "..", "frontend", "src");
const source = (file: string) => readFileSync(join(src, file), "utf8").replace(/\r\n/g, "\n");

describe("the name of the account a tile is from", () => {
  it("is asked for again when the tile is saved", () => {
    expect(source("play/components/feed-form/feed-form.ts")).toContain("this.aliases.again(answer.item.ownerUid)");
    expect(source("app/jigsaw/account-aliases.ts")).toContain("again(id: string | undefined): void {");
  });

  it("is asked for again when one's own alias or name changes", () => {
    const me = source("app/jigsaw/account-aliases.ts");
    expect(me).toContain("this.users.user()?.username");
    expect(me).toContain("this.users.user()?.name");
  });
});
