import { describe, expect, it } from "vitest";
import { DailyCandidate, DailyPictures, JigsawCut, Plays } from "../src/models";

// The daily picture (`DailyPictures`): one public picture of class A for everybody each day, with a preset cut.

const pic = (id: string, over: Partial<DailyCandidate> = {}): DailyCandidate => ({ id, kind: "picture", grade: "A", width: 200, height: 150, ...over });
const DAY = 24 * 60 * 60 * 1000;

describe("which pictures may be the daily one", () => {
  it("is a picture of class A on the front page, in no package", () => {
    expect(DailyPictures.may(pic("a"))).toBe(true);
    expect(DailyPictures.may(pic("a", { visibility: "everyone" }))).toBe(true);
    expect(DailyPictures.may(pic("b", { grade: "B" }))).toBe(false);
    expect(DailyPictures.may(pic("c", { grade: undefined }))).toBe(false);
    expect(DailyPictures.may(pic("d", { visibility: "shared" }))).toBe(false); // owner public is not on the front page
    expect(DailyPictures.may(pic("e", { visibility: "owner" }))).toBe(false);
    expect(DailyPictures.may(pic("f", { visibility: "hidden" }))).toBe(false);
    expect(DailyPictures.may(pic("g", { kind: "jigsaw" as const }))).toBe(false); // a ready jigsaw has its own cut
    expect(DailyPictures.may(pic("h", { packageId: "pack" }))).toBe(false);
  });
});

describe("the picture of a day", () => {
  const pool = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => pic(id));

  it("is the same for the same day, whatever order the pictures come in", () => {
    const first = DailyPictures.pick(pool, "2026-12-20");
    expect(first).toBeDefined();
    expect(DailyPictures.pick([...pool].reverse(), "2026-12-20")).toEqual(first);
    expect(DailyPictures.pick(pool, "2026-12-20")).toEqual(first);
  });

  it("varies from day to day, over the pool", () => {
    const days = Array.from({ length: 40 }, (_, i) => DailyPictures.dayOf(Date.UTC(2026, 11, 1) + i * DAY));
    const seen = new Set(days.map((day) => DailyPictures.pick(pool, day)!.id));
    expect(seen.size).toBeGreaterThan(3);
  });

  it("never takes one that may not be, and is none when none may", () => {
    const mixed = [pic("x", { grade: "B" }), pic("y", { visibility: "owner" }), pic("z"), pic("w", { packageId: "p" })];
    for (let i = 0; i < 30; i++) expect(DailyPictures.pick(mixed, DailyPictures.dayOf(Date.UTC(2026, 0, 1) + i * DAY))!.id).toBe("z");
    expect(DailyPictures.pick([pic("x", { grade: "B" })], "2026-12-20")).toBeUndefined();
    expect(DailyPictures.pick([], "2026-12-20")).toBeUndefined();
  });

  it("changes at midnight UTC", () => {
    expect(DailyPictures.dayOf(Date.UTC(2026, 11, 20, 23, 59, 59))).toBe("2026-12-20");
    expect(DailyPictures.dayOf(Date.UTC(2026, 11, 21, 0, 0, 0))).toBe("2026-12-21");
  });
});

describe("the cut of the daily picture", () => {
  it("is medium and has the number of pieces nearest the preset that the shape allows, for any shape", () => {
    for (const [width, height] of [[200, 150], [150, 200], [300, 300], [400, 100], [100, 400]]) {
      const choice = DailyPictures.choiceFor({ width, height })!;
      expect(choice.snapPercent).toBe(25);
      expect(JigsawCut.pieceChoices(width, height).some((o) => o.columns === choice.columns && o.rows === choice.rows)).toBe(true);
      expect(Plays.choiceError({ kind: "picture", width, height }, choice)).toBe("");
    }
    const square = DailyPictures.choiceFor({ width: 300, height: 300 })!;
    expect(square.columns * square.rows).toBe(49);
  });
});

describe("what an admin chooses for a day", () => {
  const entry = (over: object = {}) => ({ date: "2026-12-25", jigsawId: "a", columns: 8, rows: 6, snapPercent: 40, ...over });
  const picture = (over: Partial<DailyCandidate> = {}) => pic("a", { grade: undefined, ...over });

  it("is for today or a later real day", () => {
    expect([DailyPictures.dateError("2026-12-20", "2026-12-20"), DailyPictures.dateError("2030-01-01", "2026-12-20")]).toEqual(["", ""]);
    for (const bad of ["2026-12-19", "2026-02-30", "26-12-25", "2026-13-01", "", undefined, 5]) expect(DailyPictures.dateError(bad, "2026-12-20"), String(bad)).not.toBe("");
  });

  it("is a picture on the front page in no package, with a cut and a difficulty the picture has (any class)", () => {
    expect(DailyPictures.entryError(entry(), picture(), "2026-12-20")).toBe("");
    expect(DailyPictures.entryError(entry({ date: "2026-12-01" }), picture(), "2026-12-20")).not.toBe("");
    for (const unfit of [{ visibility: "shared" }, { visibility: "owner" }, { visibility: "hidden" }, { kind: "jigsaw" as const }, { packageId: "p" }]) expect(DailyPictures.entryError(entry(), picture(unfit), "2026-12-20"), JSON.stringify(unfit)).not.toBe("");
    expect(DailyPictures.entryError(entry(), undefined, "2026-12-20")).not.toBe("");
    expect(DailyPictures.entryError(entry({ columns: 1, rows: 1 }), picture(), "2026-12-20")).not.toBe("");
    expect(DailyPictures.entryError(entry({ snapPercent: 7 }), picture(), "2026-12-20")).not.toBe("");
    expect(DailyPictures.entryError(entry({ jigsawId: "other" }), picture(), "2026-12-20")).not.toBe("");
  });

  it("is kept with the known fields only, and read back as it was kept", () => {
    const kept = DailyPictures.stored({ ...entry(), extra: 1 } as never);
    expect(kept).toEqual(entry());
    expect(DailyPictures.fromStored("2026-12-25", { jigsawId: "a", columns: 8, rows: 6, snapPercent: 40 })).toEqual(entry());
    expect(DailyPictures.fromStored("2026-12-25", { jigsawId: "a" })).toBeNull();
  });

  it("is the day's picture, else one by chance, and one by chance when what was chosen cannot be played any more", () => {
    const a = pic("a", { grade: undefined });
    const b = pic("b");
    const chosen = DailyPictures.of([a, b], "2026-12-25", entry());
    expect(chosen).toMatchObject({ scheduled: true, choice: { columns: 8, rows: 6, snapPercent: 40 } });
    expect(chosen!.picture.id).toBe("a");
    const chance = DailyPictures.of([a, b], "2026-12-25");
    expect(chance).toMatchObject({ scheduled: false, picture: { id: "b" }, choice: { snapPercent: 25 } });
    expect(DailyPictures.of([pic("a", { visibility: "owner" }), b], "2026-12-25", entry())!.picture.id).toBe("b");
    expect(DailyPictures.of([pic("a", { grade: undefined })], "2026-12-25")).toBeUndefined();
  });
});
