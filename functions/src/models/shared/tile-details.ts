// How much the picture tiles (the cards of the lists) tell besides the picture, a preference of the account (`tileDetails` on it), kept on the device too:
// `none` only the picture (who it is from is stamped on it in every grade); `details` also the name and, for a ready jigsaw, the number of pieces and the difficulty, the categories, when it was added and the marks
// after the name. (There were two more once, `short` and `full`: they are left out, the description is read where the picture is looked at; a choice of either that was kept is read as `details`.)

export const TILE_DETAILS = ['none', 'details'] as const;
export type TileDetail = (typeof TILE_DETAILS)[number];

export class TileDetailLevels {
  static is(value: unknown): value is TileDetail {
    return (TILE_DETAILS as readonly unknown[]).includes(value);
  }

  /** A choice as it is read (undefined: none). An earlier version kept a yes or no, "show the details": both are now `details`, as are the levels `short` and `full` that were once. */
  static of(value: unknown): TileDetail | undefined {
    if (typeof value === 'boolean' || value === 'short' || value === 'full') return 'details';
    return TileDetailLevels.is(value) ? value : undefined;
  }
}
