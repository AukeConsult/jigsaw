import { JigsawIndex, Difficulty } from './jigsaw-search';

/**
 * How far OUTSIDE its grid square a piece may be dropped and still click into place. The same for every picture and grid, measured on the board in stored pixels (the window
 * draws the board at a `scale`, so a small screen shows the same distance smaller), with two adjustments: it is never less than `minScreenPx` on the screen (a finger must be
 * able to hit it, so a small screen gets more board pixels), and never more than `maxOfPiece` of the size of a piece (so many small pieces do not click to each other from afar).
 */
export interface SnapReachSetting {
  /** the distance outside the grid square, in board (stored) pixels */
  base: number;
  /** the least it reaches on the screen, in screen pixels */
  minScreenPx: number;
  /** the most it reaches, as a share of a piece (0.2 is a fifth of its side) */
  maxOfPiece: number;
}

/** The three levels (`DIFFICULTIES`); a jigsaw stores the level as its `snapPercent` (10, 25 or 40), which is only the name of the level now. Chosen 2026-12-11. */
export const SNAP_REACHES: Record<Difficulty, SnapReachSetting> = {
  hard: { base: 8, minScreenPx: 5, maxOfPiece: 0.2 },
  medium: { base: 16, minScreenPx: 10, maxOfPiece: 0.3 },
  easy: { base: 24, minScreenPx: 15, maxOfPiece: 0.4 },
};

export class SnapReach {
  /** The setting of a stored `snapPercent` (the nearest level), or null when it is 0 (a piece never clicks) or not a number. */
  static of(snapPercent: number | undefined): SnapReachSetting | null {
    if (snapPercent !== undefined && !(snapPercent > 0)) return null;
    return SNAP_REACHES[JigsawIndex.levelOf(snapPercent)];
  }

  /**
   * The snap range in stored pixels for a jigsaw with this `snapPercent`, a grid of `grid` pixels, on a board drawn at `scale` (screen pixels per stored pixel); 0 when nothing clicks.
   * `own` is a setting that is used in place of the level's (the admin's test of new numbers).
   */
  static rangePx(snapPercent: number | undefined, grid: number, scale: number, own?: SnapReachSetting | null): number {
    const setting = own ?? SnapReach.of(snapPercent);
    if (!setting || !(grid > 0) || !(scale > 0)) return 0;
    return Math.min(Math.max(setting.base, setting.minScreenPx / scale), setting.maxOfPiece * grid);
  }
}
