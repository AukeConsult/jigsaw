// A picture that is already uploaded can be chosen for a package: **it is moved there, not copied.** From then on it is the package's: found by those who have the package, not in the general list, and played only by those who
// have the package. It can be **taken out** again: it is then its owner's alone. Which pictures can be moved in or taken out, and what changes on them, is said here, once.

import { JigsawKinds } from './jigsaw-kind';

type Movable = { ownerUid?: string; kind?: unknown; packageId?: string };

export class PackageMoves {
  /** Why this account may not move this picture into a package (nothing: it may): only its own, only a picture (not a ready jigsaw), and one that is in no package. */
  static error(picture: Movable, me: string | undefined): string | null {
    if (!me || picture.ownerUid !== me) return 'Only your own pictures can be put in a package.';
    if (!JigsawKinds.isPicture(picture)) return 'Only a picture can be put in a package, not a ready jigsaw.';
    if (picture.packageId) return 'The picture is in a package already.';
    return null;
  }

  static may(picture: Movable, me: string | undefined): boolean {
    return PackageMoves.error(picture, me) === null;
  }

  /** what changes on a picture that is moved in */
  static into(packageId: string): { packageId: string; visibility: 'shared' } {
    return { packageId, visibility: 'shared' };
  }

  /** Why this one cannot be taken out of a package (nothing: it can; who may do it is who may change the package). */
  static outError(picture: Movable): string | null {
    return picture.packageId ? null : 'The picture is not in a package.';
  }

  /** what changes on a picture that is taken out: in no package, and private, as a new picture is: who saw it before it was moved in is not kept, and its owner makes it public again when they want */
  static out(): { packageId: undefined; visibility: 'owner' } {
    return { packageId: undefined, visibility: 'owner' };
  }
}
