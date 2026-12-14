import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  activityLocalKey,
  localDayKey,
  mergeKnown,
  mergeSeen,
  parseActivity,
  pruneActivity,
  sameActivity,
  seenByDay,
  summarizeActivity,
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

const { rememberSeen, recordKnown, getActivity, clearActivity } = await import('../src/lib/activity');
const { markWord, resetProgress, setSettings, exportBackup } = await import('../src/lib/store');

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
