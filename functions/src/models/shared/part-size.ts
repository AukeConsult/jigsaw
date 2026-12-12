// How big a person likes the picture tiles (the cards of the lists: the bigger, the fewer in a row): a preference of the account (`tileSize` on it), kept on the device too. (The small labels have one size.)

export const PART_SIZES = ['small', 'medium', 'large'] as const;
export type PartSize = (typeof PART_SIZES)[number];

const INGRESS_CHARS: Record<PartSize, number> = { small: 60, medium: 85, large: 100 };

export class PartSizes {
  static is(value: unknown): value is PartSize {
    return (PART_SIZES as readonly unknown[]).includes(value);
  }

  /** how many letters of a post its tile carries at this size: a small tile has room for a few, a large one for more (the tile cuts what is kept to its own size) */
  static ingressChars(size: PartSize): number {
    return INGRESS_CHARS[size];
  }
}
