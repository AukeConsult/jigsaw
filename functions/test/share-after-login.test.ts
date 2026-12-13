import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ShareAfterLogin } from "../src/models/shared/share-after-login";

const front = (file: string) => readFileSync(join(__dirname, "../../frontend/src", file), "utf8").replace(/\r\n/g, "\n");

describe("a share goes on after the sign-in page", () => {
  const wish = ShareAfterLogin.wish("/play/round/a?x=1", "Challenge", 1000);

  it("is for the same button on the same page, once, before it runs out", () => {
    expect(ShareAfterLogin.isFor(wish, "/play/round/a?x=1", "Challenge", 2000)).toBe(true);
    expect(ShareAfterLogin.isFor(wish, "/play/round/a?x=1", "", 2000)).toBe(false);
    expect(ShareAfterLogin.isFor(wish, "/play/round/b", "Challenge", 2000)).toBe(false);
    expect(ShareAfterLogin.isFor(null, "/play/round/a?x=1", "Challenge", 2000)).toBe(false);
  });

  it("runs out", () => {
    expect(ShareAfterLogin.isFor(wish, "/play/round/a?x=1", "Challenge", 1000 + ShareAfterLogin.TTL_MS)).toBe(false);
  });

  it("only a wish that was written is read back", () => {
    expect(ShareAfterLogin.isWish(wish)).toBe(true);
    expect(ShareAfterLogin.isWish({ page: 1 })).toBe(false);
    expect(ShareAfterLogin.isWish(null)).toBe(false);
  });

  it("the button notes the wish when it leaves for the sign-in page and takes it back when it is there again", () => {
    const share = front("app/jigsaw/share-button/share-button.ts");
    expect(share).toMatch(/toLogin\([^)]*\)[^{]*\{\s*writePreference\(WISH_KEY, ShareAfterLogin\.wish\(this\.router\.url, this\.button\(\)\)\)/);
    expect(share).toContain("ShareAfterLogin.isFor(this.wish, this.router.url, this.button())");
    expect(share).toContain("forgetPreference(WISH_KEY)");
  });
});
