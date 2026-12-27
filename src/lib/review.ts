import type { Progress } from './swap';

/** Where a "still learning" word is in its review schedule: a Leitner box from 1 to 5, and when it is next due (ms since the epoch). */
export interface Schedule {
  box: number;
  due: number;
}

/** Schedules keyed by the English word. A learning word with no entry has not been reviewed yet and is due now. */
export type ReviewMap = Readonly<Record<string, Schedule>>;

const DAY = 24 * 60 * 60 * 1000;

/** Days to wait after landing in box 1, 2, 3, 4 and 5. */
export const BOX_DAYS: readonly number[] = [1, 2, 4, 8, 16];
export const MAX_BOX = BOX_DAYS.length;

/** Most words one sitting shows, so a long backlog does not turn into a chore. */
export const SESSION_SIZE = 20;

export type Outcome = { kind: 'schedule'; schedule: Schedule } | { kind: 'graduate' };

/**
 * What happens to a word after one review. "Got it" moves it up a box and waits that box's days; passing
 * from the top box (so six passes in a row) graduates it. "Again" sends it back to box 1.
 */
export function grade(current: Schedule | undefined, gotIt: boolean, now: number): Outcome {
  const box = gotIt ? (current?.box ?? 0) + 1 : 1;
  if (box > MAX_BOX) return { kind: 'graduate' };
  return { kind: 'schedule', schedule: { box, due: now + BOX_DAYS[box - 1]! * DAY } };
}

/** True when a learning word's schedule is due at `now`. A word never reviewed counts as due since the start. */
export function isDue(schedule: Schedule | undefined, now: number): boolean {
  return (schedule?.due ?? 0) <= now;
}

/**
 * How many learning words are due at `now` and present in `known`. `known` is the pack's source
 * keys, so a mark whose word left the list is not counted, matching the review page.
 */
export function dueCount(progress: Progress, review: ReviewMap, now: number, known: ReadonlySet<string>): number {
  let n = 0;
  for (const word of Object.keys(progress)) {
    if (known.has(word) && progress[word] === 'learning' && isDue(review[word], now)) n++;
  }
  return n;
}

/** Learning words that are due at `now`, longest overdue first. A word never reviewed counts as due since the start. */
export function dueWords(progress: Progress, review: ReviewMap, now: number): string[] {
  return Object.keys(progress)
    .filter((word) => progress[word] === 'learning' && isDue(review[word], now))
    .sort((a, b) => (review[a]?.due ?? 0) - (review[b]?.due ?? 0) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The schedules that still make sense: only for words that are marked as learning. */
export function pruneReview(review: ReviewMap, progress: Progress): ReviewMap {
  return Object.fromEntries(Object.entries(review).filter(([word]) => progress[word] === 'learning'));
}

/** A schedule from stored or imported data, or null when it is not one. */
export function readSchedule(value: unknown): Schedule | null {
  if (typeof value !== 'object' || value === null) return null;
  const { box, due } = value as Record<string, unknown>;
  if (typeof box !== 'number' || !Number.isInteger(box) || box < 1 || box > MAX_BOX) return null;
  if (typeof due !== 'number' || !Number.isFinite(due)) return null;
  return { box, due };
}

export function sameReview(left: ReviewMap, right: ReviewMap): boolean {
  const words = Object.keys(left);
  return words.length === Object.keys(right).length && words.every((word) => right[word]?.box === left[word]!.box && right[word]?.due === left[word]!.due);
}

/**
 * Which side of the card is shown first. `recognize` is the page default (target word, recall English).
 * `produce` shows English and asks for the target, which is the harder direction once a word is familiar.
 */
export type ReviewDirection = 'recognize' | 'produce';

/** A stored direction, or `recognize` when the value is missing or not one we know. */
export function readReviewDirection(value: unknown): ReviewDirection {
  return value === 'produce' ? 'produce' : 'recognize';
}
