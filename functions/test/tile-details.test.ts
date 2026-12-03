import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, JigsawUsers, TileDetailLevels } from "../src/models";

// How much the picture tiles tell is a preference of the account: none or details.

describe("how much the tiles tell as a preference of the account", () => {
  it("takes none and details, and nothing else", () => {
    for (const level of ["none", "details"] as const) expect(JigsawUsers.change({ tileDetails: level })).toEqual({ change: { tileDetails: level } });
    expect(JigsawUsers.change({ tileDetails: true })).toHaveProperty("error");
    expect(JigsawUsers.change({ tileDetails: "all" })).toHaveProperty("error");
    expect(JigsawUsers.change({ tileDetails: "short" })).toHaveProperty("error"); // a level that is no more
    expect(JigsawUsers.change({ tileDetails: "full" })).toHaveProperty("error"); // nor is this
  });

  it("reads what an earlier version kept: a yes or no, short and full are all details", () => {
    expect(TileDetailLevels.of(true)).toBe("details");
    expect(TileDetailLevels.of(false)).toBe("details");
    expect(TileDetailLevels.of("short")).toBe("details");
    expect(TileDetailLevels.of("full")).toBe("details");
    expect(JigsawUsers.fromStored("a", { tileDetails: false as never }).tileDetails).toBe("details");
    expect(JigsawUsers.fromStored("a", { tileDetails: "short" as never }).tileDetails).toBe("details");
    expect(JigsawUsers.fromStored("a", { tileDetails: "none" }).tileDetails).toBe("none");
    expect(JigsawUsers.fromStored("a", { tileDetails: "x" as never }).tileDetails).toBeUndefined();
    expect(JigsawUsers.fromStored("a", {}).tileDetails).toBeUndefined();
    expect(DEFAULT_PREFERENCES.tileDetails).toBe("details"); // what who has chosen nothing sees
  });
});
