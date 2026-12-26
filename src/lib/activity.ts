import { browser } from 'wxt/browser';
import type { PackId } from './pack-ids';
import { inOrder } from './settings-sync';

/** Keep today plus a few extra days so "this week" still has yesterday after a timezone edge. */
export const ACTIVITY_KEEP_DAYS = 8;
/** Unique words counted across today and the six local calendar days before it. */
export const ACTIVITY_WEEK_DAYS = 7;
const MAX_WORD_LENGTH = 64;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** Caps a stored streak so a junk value cannot grow without bound. ~270 years of daily use. */
const MAX_STREAK = 100_000;

export interface DayActivity {
  seen: string[];
  known: string[];
}

/** Consecutive local days with activity, stored beside the pruned day lists so a long run survives. */
export interface Streak {
  current: number;
  best: number;
  lastDay: string;
}

export interface Activity {
  days: Record<string, DayActivity>;
  streak?: Streak;
}

export interface ActivitySummary {
  todaySeen: number;
  todayKnown: number;
  weekSeen: number;
  weekKnown: number;
}

export interface StreakSummary {
  current: number;
  best: number;
}

const EMPTY_DAY: DayActivity = { seen: [], known: [] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const activityLocalKey = (pack: PackId) => `activity:${pack}`;

/** Local calendar day as YYYY-MM-DD. */
export function localDayKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const next = new Date(year!, month! - 1, date);
  next.setDate(next.getDate() + delta);
  return localDayKey(next);
}

function uniqueWords(values: Iterable<string>): string[] {
  const words = new Set<string>();
  for (const value of values) {
    if (value.length > 0 && value.length <= MAX_WORD_LENGTH) words.add(value);
  }
  return [...words].sort();
}

function readDay(value: unknown): DayActivity {
  if (!isRecord(value)) return { seen: [], known: [] };
  const seen = Array.isArray(value.seen) ? uniqueWords(value.seen.filter((word): word is string => typeof word === 'string')) : [];
  const known = Array.isArray(value.known) ? uniqueWords(value.known.filter((word): word is string => typeof word === 'string')) : [];
  return { seen, known };
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((word, index) => word === right[index]);
}

function dayActive(day: DayActivity | undefined): boolean {
  return day !== undefined && (day.seen.length > 0 || day.known.length > 0);
}

function clampStreak(value: number): number {
  return Math.min(Math.max(0, value), MAX_STREAK);
}

function parseStreak(value: unknown): Streak | undefined {
  if (!isRecord(value)) return undefined;
  const rawCurrent = value.current;
  const rawBest = value.best;
  if (typeof rawCurrent !== 'number' || typeof rawBest !== 'number') return undefined;
  if (!Number.isInteger(rawCurrent) || !Number.isInteger(rawBest)) return undefined;
  if (typeof value.lastDay !== 'string' || !DAY_KEY.test(value.lastDay)) return undefined;
  const current = clampStreak(rawCurrent);
  const best = clampStreak(Math.max(rawBest, current));
  return { current, best, lastDay: value.lastDay };
}

function parseDays(value: unknown): Record<string, DayActivity> {
  if (!isRecord(value)) return {};
  const days: Record<string, DayActivity> = {};
  for (const [day, rec] of Object.entries(value)) {
    if (!DAY_KEY.test(day)) continue;
    const parsed = readDay(rec);
    if (!dayActive(parsed)) continue;
    days[day] = parsed;
  }
  return days;
}

function withStreak(days: Record<string, DayActivity>, streak: Streak | undefined): Activity {
  return streak ? { days, streak } : { days };
}

function sameStreak(left: Streak | undefined, right: Streak | undefined): boolean {
  if (left === undefined && right === undefined) return true;
  if (left === undefined || right === undefined) return false;
  return left.current === right.current && left.best === right.best && left.lastDay === right.lastDay;
}

/**
 * A day counts when unique words were swapped on a page (`seen`) or marked known (`known`).
 * That is the same activity the popup already shows, so opening the popup does not count.
 */
function deriveStreak(days: Record<string, DayActivity>, today: string): Streak {
  let lastDay: string | undefined;
  for (const day of Object.keys(days)) {
    if (day > today || !dayActive(days[day])) continue;
    if (lastDay === undefined || day > lastDay) lastDay = day;
  }
  if (lastDay === undefined) return { current: 0, best: 0, lastDay: '' };
  let current = 0;
  for (let day = lastDay; dayActive(days[day]) && current < MAX_STREAK; day = shiftDay(day, -1)) current += 1;
  return { current, best: current, lastDay };
}

function bumpStreak(streak: Streak, today: string): Streak {
  const current = clampStreak(streak.current);
  const best = clampStreak(Math.max(streak.best, current));
  if (!DAY_KEY.test(streak.lastDay)) return { current: 1, best: Math.max(best, 1), lastDay: today };
  // lastDay on or after today: this local day (or a later one, after a timezone jump) is already counted.
  if (streak.lastDay >= today) return { current: Math.max(current, 1), best: Math.max(best, 1), lastDay: streak.lastDay };
  const next = streak.lastDay === shiftDay(today, -1) ? current + 1 : 1;
  return { current: clampStreak(next), best: clampStreak(Math.max(best, next)), lastDay: today };
}

/** Records today's visit in the compact streak. No-op when today already counted or has no activity. */
export function stampStreak(activity: Activity, today: string): Activity {
  if (!dayActive(activity.days[today])) return activity;
  const next = bumpStreak(activity.streak ?? deriveStreak(activity.days, today), today);
  if (sameStreak(activity.streak, next)) return activity;
  return { days: activity.days, streak: next };
}

/**
 * Current run if the last active local day is today or yesterday; otherwise 0.
 * YYYY-MM-DD compares in calendar order, so a lastDay after today (clock/timezone moved back)
 * still counts as live and is not incremented again.
 */
export function summarizeStreak(activity: Activity, today = localDayKey()): StreakSummary {
  const streak = activity.streak ?? deriveStreak(activity.days, today);
  const best = Math.max(streak.best, streak.current);
  if (streak.lastDay && streak.lastDay >= shiftDay(today, -1)) return { current: streak.current, best };
  return { current: 0, best };
}

export function parseActivity(value: unknown): Activity {
  if (!isRecord(value)) return { days: {} };
  return withStreak(parseDays(value.days), parseStreak(value.streak));
}

export function sameActivity(left: Activity, right: Activity): boolean {
  const days = Object.keys(left.days);
  if (days.length !== Object.keys(right.days).length) return false;
  if (!sameStreak(left.streak, right.streak)) return false;
  return days.every((day) => {
    const a = left.days[day];
    const b = right.days[day];
    return a !== undefined && b !== undefined && sameList(a.seen, b.seen) && sameList(a.known, b.known);
  });
}

export function pruneActivity(activity: Activity, today: string, keepDays = ACTIVITY_KEEP_DAYS): Activity {
  const oldest = shiftDay(today, 1 - keepDays);
  const days: Record<string, DayActivity> = {};
  for (const [day, rec] of Object.entries(activity.days)) {
    if (day >= oldest && day <= today) days[day] = rec;
  }
  return withStreak(days, activity.streak);
}

function withDay(activity: Activity, day: string, next: DayActivity): Activity {
  if (!dayActive(next)) {
    const { [day]: _dropped, ...days } = activity.days;
    return withStreak(days, activity.streak);
  }
  return withStreak({ ...activity.days, [day]: next }, activity.streak);
}

export function mergeSeen(activity: Activity, words: readonly string[], day: string): Activity {
  const current = activity.days[day] ?? EMPTY_DAY;
  const seen = uniqueWords([...current.seen, ...words]);
  if (sameList(current.seen, seen)) return activity;
  return withDay(activity, day, { seen, known: current.known });
}

export function mergeKnown(activity: Activity, word: string, day: string): Activity {
  const current = activity.days[day] ?? EMPTY_DAY;
  const known = uniqueWords([...current.known, word]);
  if (sameList(current.known, known)) return activity;
  return withDay(activity, day, { seen: current.seen, known });
}

export function removeKnown(activity: Activity, word: string, today = localDayKey()): Activity {
  if (!word || !Object.values(activity.days).some((day) => day.known.includes(word))) return activity;
  let next = activity.streak
    ? activity
    : withStreak(activity.days, deriveStreak(activity.days, today));
  for (const [day, rec] of Object.entries(activity.days)) {
    if (rec.known.includes(word)) {
      next = withDay(next, day, { seen: rec.seen, known: rec.known.filter((known) => known !== word) });
    }
  }
  return next;
}

export function summarizeActivity(activity: Activity, today = localDayKey()): ActivitySummary {
  const todayDay = activity.days[today] ?? EMPTY_DAY;
  const seen = new Set<string>();
  const known = new Set<string>();
  for (let offset = 0; offset < ACTIVITY_WEEK_DAYS; offset++) {
    const rec = activity.days[shiftDay(today, -offset)];
    if (!rec) continue;
    for (const word of rec.seen) seen.add(word);
    for (const word of rec.known) known.add(word);
  }
  return {
    todaySeen: todayDay.seen.length,
    todayKnown: todayDay.known.length,
    weekSeen: seen.size,
    weekKnown: known.size,
  };
}

/** Unique words seen on each of the last seven local days, oldest first and ending today, for the popup's week strip. */
export function seenByDay(activity: Activity, today = localDayKey()): { day: string; seen: number }[] {
  return Array.from({ length: ACTIVITY_WEEK_DAYS }, (_, index) => {
    const day = shiftDay(today, index - ACTIVITY_WEEK_DAYS + 1);
    return { day, seen: activity.days[day]?.seen.length ?? 0 };
  });
}

export async function getActivity(pack: PackId): Promise<Activity> {
  const key = activityLocalKey(pack);
  const stored = await browser.storage.local.get(key);
  return parseActivity(stored[key]);
}

async function writeActivity(pack: PackId, next: Activity, today: string): Promise<void> {
  const pruned = pruneActivity(next, today);
  const key = activityLocalKey(pack);
  if (Object.keys(pruned.days).length === 0 && pruned.streak === undefined) {
    await browser.storage.local.remove(key);
    return;
  }
  await browser.storage.local.set({ [key]: pruned });
}

/** Runs `plan` and records the source of each swap it returns, ignoring anything else in the DOM. */
export function trackPlannerSources<T extends { entry: { source: string } }>(
  plan: (text: string, context: { atBlockStart: boolean }) => T[],
  into: Set<string>,
): (text: string, context: { atBlockStart: boolean }) => T[] {
  return (text, context) => {
    const swaps = plan(text, context);
    for (const swap of swaps) into.add(swap.entry.source);
    return swaps;
  };
}

/** Records unique swapped words for the local day. Safe to call outside the write queue. */
export function rememberSeen(pack: PackId, words: readonly string[], now = new Date()): Promise<void> {
  return inOrder(async () => {
    if (words.length === 0) return;
    const today = localDayKey(now);
    const current = await getActivity(pack);
    const next = stampStreak(mergeSeen(current, words, today), today);
    if (sameActivity(current, next)) return;
    await writeActivity(pack, next, today);
  });
}

/**
 * Records a word marked known for the local day. Caller must already be in the write queue
 * (`markWord` is).
 */
export async function recordKnown(pack: PackId, word: string, now = new Date()): Promise<void> {
  if (!word) return;
  const today = localDayKey(now);
  const current = await getActivity(pack);
  const next = stampStreak(mergeKnown(current, word, today), today);
  if (sameActivity(current, next)) return;
  await writeActivity(pack, next, today);
}

/**
 * Removes a word marked known from activity. Caller must already be in the write queue
 * (`clearWord` is).
 */
export async function forgetKnown(pack: PackId, word: string, now = new Date()): Promise<void> {
  if (!word) return;
  const current = await getActivity(pack);
  const next = removeKnown(current, word, localDayKey(now));
  if (sameActivity(current, next)) return;
  await writeActivity(pack, next, localDayKey(now));
}

/**
 * Records a review answer for the local day's streak without changing seen or
 * known counts. Caller must already be in the write queue (`reviewWord` is).
 */
export async function recordReview(pack: PackId, now = new Date()): Promise<void> {
  const today = localDayKey(now);
  const current = await getActivity(pack);
  const streak = bumpStreak(current.streak ?? deriveStreak(current.days, today), today);
  if (sameStreak(current.streak, streak)) return;
  await writeActivity(pack, withStreak(current.days, streak), today);
}

/** Drops one language's activity. Caller must already be in the write queue. */
export async function clearActivity(pack: PackId): Promise<void> {
  await browser.storage.local.remove(activityLocalKey(pack));
}
