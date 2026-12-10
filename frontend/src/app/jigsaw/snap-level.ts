import { JigsawSettings } from '../models/shared/jigsaw-settings';

/** How easy it is to make a piece click into place: the three levels (stored in the jigsaw as the number `percent`, which only names the level; the distance each gives is `SnapReach`). */
export const SNAP_LEVELS = [
  { key: 'hard', label: 'Hard', percent: 10 },
  { key: 'medium', label: 'Medium', percent: 25 },
  { key: 'easy', label: 'Easy', percent: 40 },
] as const;

export type SnapLevelKey = (typeof SNAP_LEVELS)[number]['key'];

/** The level a stored number is closest to (a jigsaw made with another number is shown as the nearest level until another is chosen). */
export function snapLevelOf(percent: number): SnapLevelKey {
  return SNAP_LEVELS.reduce((best, level) => (Math.abs(level.percent - percent) < Math.abs(best.percent - percent) ? level : best)).key;
}

/** The level of a saved jigsaw (one saved without a snap range has the model's default). */
export function snapLevelOfJigsaw(jigsaw: { snapPercent?: number }): SnapLevelKey {
  return snapLevelOf(jigsaw.snapPercent ?? JigsawSettings.DEFAULT_SNAP_PERCENT);
}

/** The number a level is stored as. */
export function snapPercentOf(key: string): number | null {
  return SNAP_LEVELS.find((level) => level.key === key)?.percent ?? null;
}
