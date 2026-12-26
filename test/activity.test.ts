import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activityLocalKey,
  localDayKey,
  mergeKnown,
  mergeSeen,
  parseActivity,
  pruneActivity,
  removeKnown,
  sameActivity,
  seenByDay,
  stampStreak,
  summarizeActivity,
  summarizeStreak,
  trackPlannerSources,
  type Activity,
} from '../src/lib/activity';
import { swapElements, swapReadable } from '../src/lib/dom';
import { PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const data = new Map<string, unknown>();
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
    },
  },
}));

const { rememberSeen, recordKnown, recordReview, forgetKnown, getActivity, clearActivity } = await import('../src/lib/activity');
const { markWord, resetProgress, reviewWord, setSettings, exportBackup } = await import('../src/lib/store');

beforeEach(() => {
  data.clear();
  document.body.innerHTML = '';
});

const today = '2026-12-08';
const activity = (days: Activity['days']): Activity => ({ days });

describe('local calendar days', () => {
  it('writes YYYY-MM-DD from a local date, including January', () => {
    expect(localDayKey(new Date(2026, 11, 8, 23, 59))).toBe('2026-12-08');
    expect(localDayKey(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });
});

describe('merging unique words', () => {
  it('counts a swapped word once on the same day', () => {
    const once = mergeSeen(activity({}), ['house', 'dog'], today);
    const twice = mergeSeen(once, ['dog', 'house'], today);
    expect(twice.days[today]?.seen).toEqual(['dog', 'house']);
    expect(sameActivity(once, twice)).toBe(true);
  });

  it('counts a known mark once, and ignores an empty word', () => {
    const once = mergeKnown(activity({}), 'house', today);
    expect(mergeKnown(once, 'house', today)).toEqual(once);
    expect(mergeKnown(once, '', today)).toEqual(once);
  });
});

describe('removing known words', () => {
  it('removes a word from every day, keeps other activity and streak, and drops empty days', () => {
    const saved: Activity = {
      days: {
        '2026-12-07': { seen: ['house'], known: ['house', 'dog'] },
        '2026-12-08': { seen: [], known: ['house'] },
        '2026-12-09': { seen: ['book'], known: [] },
      },
      streak: { current: 3, best: 4, lastDay: '2026-12-09' },
    };
    expect(removeKnown(saved, 'house')).toEqual({
      days: {
        '2026-12-07': { seen: ['house'], known: ['dog'] },
        '2026-12-09': { seen: ['book'], known: [] },
      },
      streak: saved.streak,
    });
  });

  it('preserves a derived streak when clearing the only known word from a legacy save', () => {
    const saved = activity({
      '2026-12-08': { seen: [], known: ['house'] },
    });
    expect(removeKnown(saved, 'house', today)).toEqual({
      days: {},
      streak: { current: 1, best: 1, lastDay: today },
    });
  });

  it('returns the original activity for a missing or empty word', () => {
    const saved = activity({ '2026-12-08': { seen: ['house'], known: [] } });
    expect(removeKnown(saved, '')).toBe(saved);
    expect(removeKnown(saved, 'missing')).toBe(saved);
  });
});

describe('today and this week', () => {
  it('counts unique words across the last 7 local days, not older ones', () => {
    const saved = activity({
      '2026-12-08': { seen: ['house'], known: ['house'] },
      '2026-12-07': { seen: ['house', 'dog'], known: ['dog'] },
      '2026-12-02': { seen: ['book'], known: ['book'] },
      '2026-12-01': { seen: ['old'], known: ['old'] },
    });
    expect(summarizeActivity(saved, today)).toEqual({
      todaySeen: 1,
      todayKnown: 1,
      weekSeen: 3,
      weekKnown: 3,
    });
  });

  it('gives the seen count of each of the last 7 days, oldest first, with empty days as 0', () => {
    const saved = activity({
      '2026-12-08': { seen: ['house', 'dog'], known: [] },
      '2026-12-05': { seen: ['book'], known: ['book'] },
      '2026-12-01': { seen: ['old'], known: [] },
    });
    expect(seenByDay(saved, today)).toEqual([
      { day: '2026-12-02', seen: 0 },
      { day: '2026-12-03', seen: 0 },
      { day: '2026-12-04', seen: 0 },
      { day: '2026-12-05', seen: 1 },
      { day: '2026-12-06', seen: 0 },
      { day: '2026-12-07', seen: 0 },
      { day: '2026-12-08', seen: 2 },
    ]);
  });

  it('drops days outside the keep window, including a future day', () => {
    const saved = activity({
      '2026-12-08': { seen: ['house'], known: [] },
      '2026-11-30': { seen: ['old'], known: ['old'] },
      '2026-12-09': { seen: ['future'], known: [] },
    });
    expect(pruneActivity(saved, today).days).toEqual({
      '2026-12-08': { seen: ['house'], known: [] },
    });
  });

  it('keeps a week that crosses a year boundary', () => {
    const newYear = activity({
      '2026-01-01': { seen: ['house'], known: [] },
      '2025-12-28': { seen: ['dog'], known: ['dog'] },
      '2025-12-25': { seen: ['old'], known: [] },
    });
    expect(summarizeActivity(newYear, '2026-01-01')).toEqual({
      todaySeen: 1,
      todayKnown: 0,
      weekSeen: 2,
      weekKnown: 1,
    });
  });
});

describe('stored activity', () => {
  it('ignores junk and empty days', () => {
    expect(parseActivity(null)).toEqual({ days: {} });
    expect(parseActivity({ days: { nope: { seen: ['house'] }, '2026-12-08': { seen: [1, 'dog', ''], known: 'house' } } })).toEqual({
      days: { '2026-12-08': { seen: ['dog'], known: [] } },
    });
  });

  it('records seen words and known marks per language', async () => {
    const now = new Date(2026, 11, 8, 10);
    await rememberSeen('en-es', ['house', 'dog', 'house'], now);
    await recordKnown('en-es', 'house', now);
    await rememberSeen('en-ja', ['book'], now);
    expect(summarizeActivity(await getActivity('en-es'), today)).toEqual({
      todaySeen: 2,
      todayKnown: 1,
      weekSeen: 2,
      weekKnown: 1,
    });
    expect(summarizeActivity(await getActivity('en-ja'), today)).toEqual({
      todaySeen: 1,
      todayKnown: 0,
      weekSeen: 1,
      weekKnown: 0,
    });
    expect(data.has(activityLocalKey('en-fr'))).toBe(false);
  });

  it('counts only words the planner swapped, not page-injected wordtide-word spans', async () => {
    document.body.innerHTML = `<p>house</p>${Array.from({ length: 20 }, (_, i) => `<span class="wordtide-word" data-source="fake${i}"></span>`).join('')}`;
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const sources = new Set<string>();
    const added = swapReadable(document.body, trackPlannerSources(plan, sources), { swapped: 0, cap: 60 });
    expect(added).toBeGreaterThan(0);
    expect(swapElements(document.body).some((el) => el.dataset.source?.startsWith('fake'))).toBe(true);
    expect([...sources]).toEqual(['house']);
    await rememberSeen('en-es', [...sources]);
    expect(summarizeActivity(await getActivity('en-es')).todaySeen).toBe(1);
  });

  it('skips a write when every word is already recorded', async () => {
    const now = new Date(2026, 11, 8, 10);
    await rememberSeen('en-es', ['house'], now);
    const first = data.get(activityLocalKey('en-es'));
    await rememberSeen('en-es', ['house'], now);
    expect(data.get(activityLocalKey('en-es'))).toBe(first);
  });

  it('removes known activity from storage and deletes an empty activity key', async () => {
    const key = activityLocalKey('en-es');
    data.set(key, {
      days: {
        '2026-12-07': { seen: [], known: ['house'] },
        '2026-12-08': { seen: ['house'], known: ['house', 'dog'] },
      },
      streak: { current: 2, best: 2, lastDay: '2026-12-08' },
    });
    await forgetKnown('en-es', 'house', new Date(2026, 11, 8));
    expect(await getActivity('en-es')).toEqual({
      days: { '2026-12-08': { seen: ['house'], known: ['dog'] } },
      streak: { current: 2, best: 2, lastDay: '2026-12-08' },
    });

    data.set(key, { days: { '2026-12-08': { seen: [], known: ['house'] } } });
    await forgetKnown('en-es', 'house', new Date(2026, 11, 8));
    expect(await getActivity('en-es')).toEqual({
      days: {},
      streak: { current: 1, best: 1, lastDay: '2026-12-08' },
    });
    expect(data.has(key)).toBe(true);
  });
});

describe('marks and reset', () => {
  it('counts a known mark from the card, and forgets activity when the language is reset', async () => {
    await markWord('house', 'known');
    await markWord('house', 'known');
    await markWord('dog', 'learning');
    expect(summarizeActivity(await getActivity('en-es')).todayKnown).toBe(1);
    await setSettings({ pack: 'en-ja' });
    await markWord('book', 'known');
    await resetProgress('en-es');
    expect(await getActivity('en-es')).toEqual({ days: {} });
    expect(summarizeActivity(await getActivity('en-ja')).todayKnown).toBe(1);
  });

  it('stays out of the backup file', async () => {
    await rememberSeen('en-es', ['house']);
    await markWord('house', 'known');
    expect(JSON.stringify(await exportBackup())).not.toContain('activity:');
  });

  it('can drop a language that only had activity', async () => {
    await rememberSeen('en-es', ['house'], new Date(2026, 11, 8));
    await clearActivity('en-es');
    expect(data.has(activityLocalKey('en-es'))).toBe(false);
  });
});

const at = (day: string, hour = 10) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date, hour);
};

describe('daily streak', () => {
  it('counts a local day once when words were seen or marked known', () => {
    const seen = stampStreak(mergeSeen(activity({}), ['house'], today), today);
    expect(summarizeStreak(seen, today)).toEqual({ current: 1, best: 1 });
    expect(summarizeStreak(stampStreak(seen, today), today)).toEqual({ current: 1, best: 1 });

    const known = stampStreak(mergeKnown(activity({}), 'dog', today), today);
    expect(summarizeStreak(known, today)).toEqual({ current: 1, best: 1 });
  });

  it('grows across midnight into the next local calendar day, including a year boundary', () => {
    const late = stampStreak(mergeSeen(activity({}), ['house'], '2026-12-31'), '2026-12-31');
    const afterMidnight = stampStreak(mergeSeen(late, ['dog'], '2027-01-01'), '2027-01-01');
    expect(summarizeStreak(late, '2026-12-31')).toEqual({ current: 1, best: 1 });
    expect(summarizeStreak(afterMidnight, '2027-01-01')).toEqual({ current: 2, best: 2 });
    expect(afterMidnight.streak?.lastDay).toBe('2027-01-01');
  });

  it('treats consecutive local dates as consecutive even when the civil day is not 24 hours', () => {
    // Local Date math, not UTC offsets: a DST spring-forward still yields two calendar keys.
    const evening = stampStreak(mergeSeen(activity({}), ['house'], '2026-03-07'), '2026-03-07');
    const morning = stampStreak(mergeSeen(evening, ['dog'], '2026-03-08'), '2026-03-08');
    expect(summarizeStreak(morning, '2026-03-08')).toEqual({ current: 2, best: 2 });
  });

  it('does not count the same local day twice, including a lastDay after today', () => {
    const once = stampStreak(mergeSeen(activity({}), ['house'], today), today);
    const twice = stampStreak(mergeSeen(once, ['dog'], today), today);
    expect(summarizeStreak(twice, today)).toEqual({ current: 1, best: 1 });
    expect(twice.streak?.lastDay).toBe(today);

    const jumped = stampStreak({ ...once, streak: { current: 4, best: 4, lastDay: '2026-12-09' } }, today);
    expect(summarizeStreak(jumped, today)).toEqual({ current: 4, best: 4 });
    expect(jumped.streak?.lastDay).toBe('2026-12-09');
  });

  it('resets the current run after a missed day and keeps the best', () => {
    const two = stampStreak(mergeSeen(stampStreak(mergeSeen(activity({}), ['house'], '2026-12-07'), '2026-12-07'), ['dog'], '2026-12-08'), '2026-12-08');
    expect(summarizeStreak(two, '2026-12-08')).toEqual({ current: 2, best: 2 });
    expect(summarizeStreak(two, '2026-12-10')).toEqual({ current: 0, best: 2 });
    const resumed = stampStreak(mergeSeen(two, ['book'], '2026-12-10'), '2026-12-10');
    expect(summarizeStreak(resumed, '2026-12-10')).toEqual({ current: 1, best: 2 });
  });

  it('keeps yesterday as a live streak until local midnight passes', () => {
    const saved = stampStreak(mergeSeen(activity({}), ['house'], '2026-12-07'), '2026-12-07');
    expect(summarizeStreak(saved, '2026-12-08')).toEqual({ current: 1, best: 1 });
    expect(summarizeStreak(saved, '2026-12-09')).toEqual({ current: 0, best: 1 });
  });

  it('survives pruning the 8-day window, including a gap that predates the kept days', () => {
    const long = stampStreak(
      {
        days: { '2026-12-08': { seen: ['house'], known: [] } },
        streak: { current: 20, best: 20, lastDay: '2026-12-08' },
      },
      today,
    );
    const pruned = pruneActivity(long, today);
    expect(pruned.days['2026-11-30']).toBeUndefined();
    expect(summarizeStreak(pruned, today)).toEqual({ current: 20, best: 20 });

    const broken = pruneActivity(
      { days: { '2026-12-08': { seen: ['house'], known: [] } }, streak: { current: 9, best: 15, lastDay: '2026-11-20' } },
      today,
    );
    expect(summarizeStreak(broken, today)).toEqual({ current: 0, best: 15 });
  });

  it('derives a short streak from older saves that have days and no streak field', () => {
    const saved = activity({
      '2026-12-08': { seen: ['house'], known: [] },
      '2026-12-07': { seen: ['dog'], known: [] },
      '2026-12-06': { seen: ['book'], known: [] },
    });
    expect(summarizeStreak(saved, today)).toEqual({ current: 3, best: 3 });
    const stamped = stampStreak(saved, today);
    expect(stamped.streak).toEqual({ current: 3, best: 3, lastDay: today });
  });

  it('ignores a junk streak object and still reads the days', () => {
    expect(parseActivity({ days: { '2026-12-08': { seen: ['house'] } }, streak: { current: 1.5, best: 2, lastDay: today } })).toEqual({
      days: { '2026-12-08': { seen: ['house'], known: [] } },
    });
    expect(parseActivity({ streak: { current: 4, best: 4, lastDay: today } })).toEqual({
      days: {},
      streak: { current: 4, best: 4, lastDay: today },
    });
  });

  it('records a run longer than the keep window and does not count a day twice in storage', async () => {
    for (let date = 1; date <= 12; date++) {
      await rememberSeen('en-es', [`word${date}`], at(`2026-12-${String(date).padStart(2, '0')}`));
    }
    const saved = await getActivity('en-es');
    expect(Object.keys(saved.days).sort()).toEqual([
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
    expect(summarizeStreak(saved, '2026-12-12')).toEqual({ current: 12, best: 12 });

    await rememberSeen('en-es', ['word12', 'extra'], at('2026-12-12', 22));
    expect(summarizeStreak(await getActivity('en-es'), '2026-12-12')).toEqual({ current: 12, best: 12 });
  });

  it('crosses local midnight in storage and keeps best after a gap', async () => {
    await rememberSeen('en-es', ['house'], at('2026-12-08', 23));
    await rememberSeen('en-es', ['dog'], at('2026-12-09', 0));
    expect(summarizeStreak(await getActivity('en-es'), '2026-12-09')).toEqual({ current: 2, best: 2 });

    await rememberSeen('en-es', ['book'], at('2026-12-11', 8));
    expect(summarizeStreak(await getActivity('en-es'), '2026-12-11')).toEqual({ current: 1, best: 2 });
  });

  it('counts a review answer toward the streak without adding seen or known counts', async () => {
    const yesterday = '2026-12-07';
    await rememberSeen('en-es', ['house'], at(yesterday));
    await markWord('dog', 'learning');
    await markWord('cat', 'learning');

    // A non-learning word is ignored and does not stamp today's streak.
    expect(await reviewWord('en-es', 'missing', true, at(today).getTime())).toBeUndefined();
    expect(summarizeStreak(await getActivity('en-es'), today)).toEqual({ current: 1, best: 1 });
    expect((await getActivity('en-es')).streak?.lastDay).toBe(yesterday);

    // "Got it" continues yesterday's streak without inflating today's seen or known counts.
    expect(await reviewWord('en-es', 'dog', true, at(today).getTime())).toBe('schedule');
    const afterGotIt = await getActivity('en-es');
    expect(summarizeStreak(afterGotIt, today)).toEqual({ current: 2, best: 2 });
    expect(summarizeActivity(afterGotIt, today)).toMatchObject({ todaySeen: 0, todayKnown: 0 });
    expect(parseActivity(data.get(activityLocalKey('en-es'))).streak).toEqual({
      current: 2,
      best: 2,
      lastDay: today,
    });

    // "Again" on a review-only day (no days stored at all) still stamps and survives reload.
    await resetProgress('en-ja');
    await setSettings({ pack: 'en-ja' });
    await markWord('book', 'learning');
    await clearActivity('en-ja');
    expect(await reviewWord('en-ja', 'book', false, at(today).getTime())).toBe('schedule');
    const reloaded = parseActivity(data.get(activityLocalKey('en-ja')));
    expect(reloaded).toEqual({ days: {}, streak: { current: 1, best: 1, lastDay: today } });
    expect(summarizeStreak(reloaded, today)).toEqual({ current: 1, best: 1 });
    expect(summarizeActivity(reloaded, today)).toMatchObject({ todaySeen: 0, todayKnown: 0 });

    // Direct helper preserves no-op behavior when today already counted.
    const before = await getActivity('en-ja');
    await recordReview('en-ja', at(today, 22));
    expect(await getActivity('en-ja')).toEqual(before);
  });

  it('is per language and forgotten with that language, and stays out of the backup', async () => {
    await rememberSeen('en-es', ['house'], at(today));
    await rememberSeen('en-ja', ['book'], at('2026-12-07'));
    await rememberSeen('en-ja', ['book'], at(today));
    expect(summarizeStreak(await getActivity('en-es'), today)).toEqual({ current: 1, best: 1 });
    expect(summarizeStreak(await getActivity('en-ja'), today)).toEqual({ current: 2, best: 2 });
    await resetProgress('en-es');
    expect(summarizeStreak(await getActivity('en-es'), today)).toEqual({ current: 0, best: 0 });
    expect(summarizeStreak(await getActivity('en-ja'), today)).toEqual({ current: 2, best: 2 });
    expect(JSON.stringify(await exportBackup())).not.toContain('activity:');
  });
});
