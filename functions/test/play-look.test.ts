import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, JigsawUsers, PIECE_EFFECTS, PIECE_STYLES, PlayLooks, SOUND_STYLES, TABLES, seasonOf } from "../src/models";

// How a person likes the play area is a preference of the account: only a known choice is taken and kept.

const DEFAULT_PLAY_LOOK = DEFAULT_PREFERENCES.playLook;
const whole = { ...DEFAULT_PLAY_LOOK, table: "wood" as const, sound: false };

describe("the play area as a preference of the account", () => {
  it("begins in the season with classic pieces, some effects and a chime for somebody who has chosen nothing", () => {
    expect(DEFAULT_PLAY_LOOK).toEqual({ table: seasonOf(new Date()), sound: true, pieces: "classic", effects: ["bounce", "flash", "halfway", "confetti"], soundStyle: "chime" });
    expect(PlayLooks.stored(DEFAULT_PLAY_LOOK)).toEqual(DEFAULT_PLAY_LOOK); // each effect is known, once and in the order of the list
  });

  it("has the theme of the season, by the month", () => {
    const month = (m: number) => seasonOf(new Date(2026, m, 15));
    expect(Array.from({ length: 12 }, (_, m) => month(m))).toEqual(["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"]);
  });

  it("takes a table that is known with the sound on or off, and nothing else", () => {
    for (const table of TABLES) expect(PlayLooks.is({ table, sound: false })).toBe(true);
    expect(PlayLooks.is({ table: "marble", sound: true })).toBe(false);
    expect(PlayLooks.is({ table: "felt" })).toBe(false);
    expect(PlayLooks.is(null)).toBe(false);
  });

  it("takes the pieces, effects and sounds the app has, and no others", () => {
    for (const pieces of PIECE_STYLES) expect(PlayLooks.is({ ...whole, pieces })).toBe(true);
    for (const soundStyle of SOUND_STYLES) expect(PlayLooks.is({ ...whole, soundStyle })).toBe(true);
    expect(PlayLooks.is({ ...whole, effects: [...PIECE_EFFECTS] })).toBe(true);
    expect(PlayLooks.is({ ...whole, pieces: "stone" })).toBe(false);
    expect(PlayLooks.is({ ...whole, effects: ["ring", "smoke"] })).toBe(false);
    expect(PlayLooks.is({ ...whole, effects: "ring" })).toBe(false);
    expect(PlayLooks.is({ ...whole, soundStyle: "horn" })).toBe(false);
  });

  it("keeps a choice whole: what an older one left out is the usual, each effect once", () => {
    expect(PlayLooks.stored({ table: "felt", sound: true })).toEqual({ ...DEFAULT_PLAY_LOOK, table: "felt" });
    expect(PlayLooks.stored({ ...whole, effects: ["confetti", "glow", "glow"] }).effects).toEqual(["glow", "confetti"]);
    expect(PlayLooks.stored({ ...whole, effects: [] }).effects).toEqual([]);
  });

  it("switches one effect on or off", () => {
    expect(PlayLooks.withEffect(["ring"], "magnet", true)).toEqual(["magnet", "ring"]);
    expect(PlayLooks.withEffect(["magnet", "ring"], "ring", false)).toEqual(["magnet"]);
  });

  it("is changed on the account, only the known fields", () => {
    expect(JigsawUsers.change({ playLook: { ...whole, extra: 1 } })).toEqual({ change: { playLook: whole } });
    expect(JigsawUsers.change({ playLook: { table: "marble", sound: true } })).toHaveProperty("error");
  });

  it("is read from the document, and a wrong one is left out", () => {
    expect(JigsawUsers.fromStored("a", { playLook: { table: "linen", sound: true } as never }).playLook).toEqual({ ...DEFAULT_PLAY_LOOK, table: "linen" });
    expect(JigsawUsers.fromStored("a", { playLook: { table: "x" } as never }).playLook).toBeUndefined();
    expect(JigsawUsers.fromStored("a", {}).playLook).toBeUndefined();
  });
});

describe("the look a puzzle is shown with", () => {
  const account = PlayLooks.stored({ table: "wood", sound: true, pieces: "classic", effects: [], soundStyle: "click" });
  const round = PlayLooks.stored({ table: "felt", sound: false, pieces: "flat", effects: ["glow"], soundStyle: "chime" });

  it("always lies on the account's table: the table is the theme of the whole app", () => {
    expect(PlayLooks.shown(round, account).table).toBe("wood");
    expect(PlayLooks.shown(null, account)).toEqual(account);
  });

  it("keeps the round's own pieces, effects and sound", () => {
    expect(PlayLooks.shown(round, account)).toEqual({ ...round, table: "wood" });
  });
});
