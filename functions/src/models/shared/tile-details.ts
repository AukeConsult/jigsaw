// How much the picture tiles (the cards of the lists) tell besides the picture, a preference of the account (`tileDetails` on it), kept on the device too:
// `none` only the picture (who it is from is stamped on it in every grade); `short` the name and, for a ready jigsaw, the number of pieces and the difficulty; `details` also the categories, when it was added and the marks
// after the name. (There was a fourth, `full`, that also showed the picture's description: it is left out, the description is read where the picture is looked at; a choice of `full` that was kept is read as `details`.)

export const TILE_DETAILS = ['none', 'short', 'details'] as const;
export type TileDetail = (typeof TILE_DETAILS)[number];

export class TileDetailLevels {
  static is(value: unknown): value is TileDetail {
    return (TILE_DETAILS as readonly unknown[]).includes(value);
  }

  /** A choice as it is read (undefined: none). An earlier version kept a yes or no, "show the details": yes is now `details`, no is `short`; and `full` was a level once, now `details`. */
  static of(value: unknown): TileDetail | undefined {
    if (typeof value === 'boolean') return value ? 'details' : 'short';
    if (value === 'full') return 'details';
    return TileDetailLevels.is(value) ? value : undefined;
  }
}
