import { describe, expect, it } from "vitest";
import { PackageMoves } from "../src/models";

// A picture that is uploaded already is moved into a package: only one's own, only a picture, and one that is in no package.

describe("moving a picture into a package", () => {
  it("is for one's own picture that is in no package", () => {
    expect(PackageMoves.may({ ownerUid: "pub", kind: "picture" }, "pub")).toBe(true);
    expect(PackageMoves.may({ ownerUid: "other", kind: "picture" }, "pub")).toBe(false);
    expect(PackageMoves.may({ ownerUid: "pub", kind: "picture" }, undefined)).toBe(false);
    expect(PackageMoves.may({ ownerUid: "pub", kind: "jigsaw" }, "pub")).toBe(false);
    expect(PackageMoves.may({ ownerUid: "pub" }, "pub")).toBe(false); // a document that says nothing is a ready jigsaw
    expect(PackageMoves.may({ ownerUid: "pub", kind: "picture", packageId: "k1" }, "pub")).toBe(false);
  });

  it("makes it the package's, and public", () => {
    expect(PackageMoves.into("k1")).toEqual({ packageId: "k1", visibility: "everyone" });
  });

  it("can be undone: a picture in a package is taken out, and is then in none and private", () => {
    expect(PackageMoves.outError({ packageId: "k1" })).toBeNull();
    expect(PackageMoves.outError({})).toMatch(/not in a package/);
    expect(PackageMoves.out()).toEqual({ packageId: undefined, visibility: "owner" });
  });
});
