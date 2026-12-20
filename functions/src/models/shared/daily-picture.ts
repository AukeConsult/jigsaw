// **The daily picture**: one public picture, the same for everybody, for each day (UTC), shown on top of the home page with a cut, to play or to skip. **An admin may choose it beforehand** (the picture, the number of pieces
// and the difficulty, for a day that is today or later; **never more than one for a day**, since it is kept under the date); **a day with none chosen gets one by chance** (a picture of class A, with the preset cut). The service decides
// it (`FeedEngine.daily`); the page only draws it.

import { Grades } from './grade';
import { HomeShake } from './home-shake';
import { JigsawCut, PieceChoice } from './jigsaw';
import { JigsawKind, JigsawKinds } from './jigsaw-kind';
import { JigsawVisibilities } from './jigsaw-settings';
import { PlayChoice, Plays } from './play';
import { REASONS } from './reasons';

/** What is needed of a picture to be chosen. */
export type DailyCandidate = { id: string; kind?: JigsawKind; visibility?: string; packageId?: string; grade?: unknown; width: number; height: number };

/** What an admin chose for a day: the picture, the number of pieces (columns and rows) and the difficulty (the snap range in percent). */
export interface DailyEntry {
  /** the day, as `2026-12-20` (UTC) */
  date: string;
  jigsawId: string;
  columns: number;
  rows: number;
  snapPercent: number;
}

/** What a day has: the picture and the cut it is played with, and whether an admin chose them. */
export interface DailyChosen<T> {
  picture: T;
  choice: PlayChoice;
  scheduled: boolean;
}

export class DailyPictures {
  /** the number of pieces a daily picture that nobody chose is played with (the nearest the shape of the picture allows) */
  static readonly PIECES = 48;
  /** the difficulty of a daily picture that nobody chose: medium (`SNAP_LEVELS`, in percent of the grid) */
  static readonly SNAP_PERCENT = 25;

  /** The day a moment is in, as `2026-12-20` (UTC, so it is the same day for everybody). */
  static dayOf(moment: number): string {
    return new Date(moment).toISOString().slice(0, 10);
  }

  /** The reason `date` is not a day an admin may choose for (`today` is the day it is), or '': a real date, today or later. */
  static dateError(date: unknown, today: string): string {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return 'The day is written as 2026-12-31.';
    return date < today ? REASONS.dailyPast : '';
  }

  /** Whether a picture is one a day can be given: **on the front page** (not owner public), **a picture** (a ready jigsaw has its own cut and difficulty) and **in no package** (it cannot be played without the package). */
  static mayBeChosen(j: Pick<DailyCandidate, 'kind' | 'visibility' | 'packageId'>): boolean {
    return JigsawVisibilities.onFrontPage(j.visibility) && !j.packageId && JigsawKinds.isPicture(j);
  }

  /** Whether a picture may be the daily one **by chance**: one that may be chosen, of class A. */
  static may(j: Pick<DailyCandidate, 'kind' | 'visibility' | 'packageId' | 'grade'>): boolean {
    return DailyPictures.mayBeChosen(j) && Grades.of(j) === 'A';
  }

  /** The cut an entry plays with. */
  static choiceOf(entry: Pick<DailyEntry, 'columns' | 'rows' | 'snapPercent'>): PlayChoice {
    return { columns: entry.columns, rows: entry.rows, snapPercent: entry.snapPercent };
  }

  /** The reason what an admin sent is not an entry that can be kept (`picture`: the picture it names, when there is one; `today`: the day it is), or ''. One check for the page and the service. */
  static entryError(entry: unknown, picture: DailyCandidate | undefined, today: string): string {
    if (!entry || typeof entry !== 'object') return 'Choose a day, a picture, the number of pieces and the difficulty.';
    const e = entry as Partial<DailyEntry>;
    const day = DailyPictures.dateError(e.date, today);
    if (day) return day;
    if (typeof e.jigsawId !== 'string' || !picture || picture.id !== e.jigsawId) return 'There is no such picture.';
    if (!DailyPictures.mayBeChosen(picture)) return REASONS.dailyPicture;
    return Plays.choiceError(picture, DailyPictures.choiceOf(e as DailyEntry));
  }

  /** What is kept of an entry: only the known fields. */
  static stored(entry: DailyEntry): DailyEntry {
    return { date: entry.date, jigsawId: entry.jigsawId, columns: entry.columns, rows: entry.rows, snapPercent: entry.snapPercent };
  }

  /** An entry as it was kept (under the date it is kept by), or null when what is there is not one. */
  static fromStored(date: string, data: unknown): DailyEntry | null {
    const d = (data ?? {}) as Partial<DailyEntry>;
    const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
    return typeof d.jigsawId === 'string' && whole(d.columns) && whole(d.rows) && whole(d.snapPercent) ? { date, jigsawId: d.jigsawId, columns: d.columns, rows: d.rows, snapPercent: d.snapPercent } : null;
  }

  /** **The picture of a day by chance**: of those that may be, in the order of their ids, the one a hash of the day points at. None when there is none. */
  static pick<T extends DailyCandidate>(pictures: readonly T[], day: string): T | undefined {
    const pool = pictures.filter(DailyPictures.may).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return pool.length ? pool[Math.floor(HomeShake.unit(day, 1) * pool.length)] : undefined;
  }

  /** **The cut a picture is played with when nobody chose one**: the preset number of pieces (the nearest the picture's shape has), medium difficulty; the rest as every round starts (public, timed, classic cut). */
  static choiceFor(picture: Pick<DailyCandidate, 'width' | 'height'>): PlayChoice | undefined {
    const options: PieceChoice[] = JigsawCut.pieceChoices(picture.width, picture.height);
    const near = Plays.choiceNear(options, DailyPictures.PIECES);
    return near && { columns: near.columns, rows: near.rows, snapPercent: DailyPictures.SNAP_PERCENT };
  }

  /**
   * **What a day has**: what an admin chose for it, while that picture can still be played (it may have been made private, put in a package or deleted since, and the choice no longer fits it); else one by chance
   * with the preset cut. None when there is nothing to show.
   */
  static of<T extends DailyCandidate>(pictures: readonly T[], day: string, entry?: DailyEntry | null): DailyChosen<T> | undefined {
    const chosen = entry && pictures.find((p) => p.id === entry.jigsawId);
    if (entry && chosen && !DailyPictures.entryError(entry, chosen, entry.date)) return { picture: chosen, choice: DailyPictures.choiceOf(entry), scheduled: true };
    const picture = DailyPictures.pick(pictures, day);
    const choice = picture && DailyPictures.choiceFor(picture);
    return picture && choice ? { picture, choice, scheduled: false } : undefined;
  }
}
