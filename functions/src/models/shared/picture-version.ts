/**
 * **When the picture of a jigsaw was last stored** (`JigsawSpec.pictureAt`, milliseconds since 1970). It is part of the picture's address: a browser keeps a picture for a day without asking, so a picture
 * that is cut anew gets another address, and no browser draws a puzzle from an older one. **Only the service sets it**, as the picture is stored; a save of the jigsaw keeps what is there, and what a page
 * sends of it is not used. A picture stored before this has none.
 */
export class PictureVersions {
  /** the time when it is one, else nothing */
  static kept(value: unknown): number | undefined {
    return Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined;
  }

  /** a save of a jigsaw that is there: the time is the one it had */
  static keptOver<T extends object>(before: { pictureAt?: number }, input: T): T {
    const rest = PictureVersions.without(input);
    return before.pictureAt ? { ...rest, pictureAt: before.pictureAt } : rest;
  }

  /** without the time: what a new jigsaw is saved as */
  static without<T extends object>(item: T): T {
    const { pictureAt: _pictureAt, ...rest } = item as T & { pictureAt?: unknown };
    return rest as T;
  }
}
