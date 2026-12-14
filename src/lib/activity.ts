import { browser } from 'wxt/browser';
import type { PackId } from './pack-ids';
import { inOrder } from './settings-sync';

/** Keep today plus a few extra days so "this week" still has yesterday after a timezone edge. */
export const ACTIVITY_KEEP_DAYS = 8;
/** Unique words counted across today and the six local calendar days before it. */
export const ACTIVITY_WEEK_DAYS = 7;
const MAX_WORD_LENGTH = 64;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export interface DayActivity {
  seen: string[];
  known: string[];
}

export interface Activity {
  days: Record<string, DayActivity>;
}

export interface ActivitySummary {
  todaySeen: number;
  todayKnown: number;
  weekSeen: number;
  weekKnown: number;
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

export function parseActivity(value: unknown): Activity {
  if (!isRecord(value) || !isRecord(value.days)) return { days: {} };
  const days: Record<string, DayActivity> = {};
  for (const [day, rec] of Object.entries(value.days)) {
    if (!DAY_KEY.test(day)) continue;
    const parsed = readDay(rec);
    if (parsed.seen.length === 0 && parsed.known.length === 0) continue;
    days[day] = parsed;
  }
  return { days };
}

export function sameActivity(left: Activity, right: Activity): boolean {
  const days = Object.keys(left.days);
  if (days.length !== Object.keys(right.days).length) return false;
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
  return { days };
}

function withDay(activity: Activity, day: string, next: DayActivity): Activity {
  if (next.seen.length === 0 && next.known.length === 0) {
    const { [day]: _dropped, ...days } = activity.days;
    return { days };
  }
  return { days: { ...activity.days, [day]: next } };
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
  if (Object.keys(pruned.days).length === 0) {
    await browser.storage.local.remove(key);
    return;
  }
  await browser.storage.local.set({ [key]: pruned });
}

/** Runs `plan` and records the source of each swap it returns, ignoring anything else in the DOM. */
export function trackPlannerSources<T extends { entry: { source: string } }>(
  plan: (text: string) => T[],
  into: Set<string>,
): (text: string) => T[] {
  return (text) => {
    const swaps = plan(text);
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
    const next = mergeSeen(current, words, today);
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
  const next = mergeKnown(current, word, today);
  if (sameActivity(current, next)) return;
  await writeActivity(pack, next, today);
}

/** Drops one language's activity. Caller must already be in the write queue. */
export async function clearActivity(pack: PackId): Promise<void> {
  await browser.storage.local.remove(activityLocalKey(pack));
}
