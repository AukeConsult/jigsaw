/** How the window a person sees is shaped, for what is laid out side by side on a low screen (a phone held sideways): the store of a puzzle, and the window that cuts a picture. Sizes in the screen's own pixels. */
export class ScreenShape {
  /** wider than it is high, and lower than `low` */
  static lowAndWide(width: number, height: number, low: number): boolean {
    return width > height && height < low;
  }

  /** the store frame of a puzzle is below the picture: on a screen narrower than `narrow`, but not on a low and wide one, where below would leave the picture tiny */
  static storeBelow(width: number, height: number, narrow: number, low: number): boolean {
    return width < narrow && !ScreenShape.lowAndWide(width, height, low);
  }
}
