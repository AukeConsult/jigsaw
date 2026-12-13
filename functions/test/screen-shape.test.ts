import { describe, expect, it } from "vitest";
import { ScreenShape } from "../src/models/shared/screen-shape";

const below = (width: number, height: number) => ScreenShape.storeBelow(width, height, 1200, 600);

describe("where the store of a puzzle is", () => {
  it("is below the picture on a narrow screen held upright, and beside it on a wide one", () => {
    expect([below(390, 844), below(820, 1180)]).toEqual([true, true]);
    expect([below(1920, 1080), below(1280, 720)]).toEqual([false, false]);
  });

  it("is beside the picture on a phone held sideways, where below would leave the picture tiny", () => {
    expect([below(844, 390), below(740, 340), below(568, 320)]).toEqual([false, false, false]);
  });

  it("stays below on a narrow screen that is wider than high but not low (a tablet held sideways)", () => {
    expect([below(1024, 768), below(1133, 744)]).toEqual([true, true]);
  });
});
