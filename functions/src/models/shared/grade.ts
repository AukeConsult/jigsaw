// **The class of a picture or a package: A, B or C**, set by an admin only. On the home page A comes first, then B, then C. Nothing kept is C, so only A and B are stored. In the code it is the `grade`:
// "classification" is what the AI does (categories and name); people read "Class".

import { JigsawVisibilities } from './jigsaw-settings';

export const GRADES = ['A', 'B', 'C'] as const;
export type Grade = (typeof GRADES)[number];
/** what is stored: C is what a picture or a package has when nothing is kept */
export type KeptGrade = Exclude<Grade, 'C'>;

/** What has a class: a picture, or a package. */
export interface Graded {
  grade?: unknown;
  visibility?: unknown;
}

export class Grades {
  static is(value: unknown): value is Grade {
    return (GRADES as readonly unknown[]).includes(value);
  }

  /** The reason a class sent is not allowed (nothing sent is fine), or ''. */
  static error(value: unknown): string {
    return value === undefined || Grades.is(value) ? '' : 'The class is A, B or C.';
  }

  static kept(value: unknown): KeptGrade | undefined {
    return value === 'A' || value === 'B' ? value : undefined;
  }

  /** Others see it (public or owner public): only such a one is classified. */
  static isPublic(item: Graded): boolean {
    return !JigsawVisibilities.restricted(item.visibility as string | undefined);
  }

  /** The class that counts. **What is private or hidden is C by definition**, whatever is kept: it counts again when it is public again. */
  static of(item: Graded): Grade {
    return (Grades.isPublic(item) && Grades.kept(item.grade)) || 'C';
  }

  /** Where the class comes in the order: A is 0, so it is first. */
  static rank(item: Graded): number {
    return GRADES.indexOf(Grades.of(item));
  }

  /** What a save of the whole document keeps: the class that was there. The forms do not set it, and what they send of it is not used. */
  static keptOver<T extends object>(before: { grade?: KeptGrade }, input: T): T {
    const rest = Grades.without(input);
    return before.grade ? { ...rest, grade: before.grade } : rest;
  }

  /** Without the class: what a new one is saved as, and what is sent to whoever is not an admin. */
  static without<T extends object>(item: T): T {
    const { grade: _grade, ...rest } = item as T & { grade?: unknown };
    return rest as T;
  }
}
