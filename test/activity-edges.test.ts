import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mergeKnown,
  mergeSeen,
  parseActivity,
  pruneActivity,
  sameActivity,
  seenByDay,
  summarizeActivity,
  type Activity,
} from '../src/lib/activity';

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

const { rememberSeen, recordKnown, getActivity, activityLocalKey } = await import('../src/lib/activity');

beforeEach(() => data.clear());

const today = '2026-12-08';
const now = new Date(2026, 11, 8, 10);
const activity = (days: Activity['days']): Activity => ({ days });

describe('empty inputs and word-length boundaries', () => {
  it('does not count an empty list of seen words, or write storage for one', async () => {
    expect(mergeSeen(activity({}), [], today)).toEqual({ days: {} });
    await rememberSeen('en-es', [], now);
    expect(data.has(activityLocalKey('en-es'))).toBe(false);
  });

  it('keeps a 64-character word and drops a 65-character one', async () => {
    const fits = 'a'.repeat(64);
    const long = 'a'.repeat(65);
    const saved = mergeSeen(activity({}), [fits, long, ''], today);
    expect(saved.days[today]?.seen).toEqual([fits]);

    await rememberSeen('en-es', [long], now);
    expect(data.has(activityLocalKey('en-es'))).toBe(false);
    await recordKnown('en-es', fits, now);
    expect((await getActivity('en-es')).days[today]?.known).toEqual([fits]);
    await recordKnown('en-es', long, now);
    expect((await getActivity('en-es')).days[today]?.known).toEqual([fits]);
  });
});

describe('unicode and CJK words', () => {
  it('counts accented Latin and CJK words once, in code-point order', () => {
    const once = mergeSeen(activity({}), ['家族', 'café', 'house', '家族', 'café'], today);
    expect(once.days[today]?.seen).toEqual(['café', 'house', '家族']);
    expect(mergeSeen(once, ['家族'], today)).toEqual(once);
    expect(mergeKnown(once, '家族', today).days[today]?.known).toEqual(['家族']);
  });

  it('treats a combining accent as a different word from the precomposed letter', () => {
    const precomposed = 'café';
    const combining = 'cafe\u0301';
    const saved = mergeSeen(activity({}), [precomposed, combining], today);
    expect(saved.days[today]?.seen).toEqual([precomposed, combining].sort());
  });
});

describe('junk, missing days and the week window', () => {
  it('skips a day whose seen and known lists are both empty after cleaning', () => {
    expect(parseActivity({ days: { '2026-12-08': { seen: ['', 1], known: [null] } } })).toEqual({ days: {} });
    expect(parseActivity({ days: 'nope' })).toEqual({ days: {} });
    expect(parseActivity([])).toEqual({ days: {} });
  });

  it('does not treat two days with the same words as the same week', () => {
    const left = activity({ '2026-12-08': { seen: ['house'], known: [] } });
    const right = activity({ '2026-12-07': { seen: ['house'], known: [] } });
    expect(sameActivity(left, right)).toBe(false);
    expect(sameActivity(left, activity({ '2026-12-08': { seen: ['house'], known: ['house'] } }))).toBe(false);
  });

  it('counts an empty today as zero even when earlier days in the week have words', () => {
    const saved = activity({
      '2026-12-07': { seen: ['house', 'dog'], known: ['house'] },
      '2026-12-03': { seen: ['book'], known: [] },
    });
    expect(summarizeActivity(saved, today)).toEqual({
      todaySeen: 0,
      todayKnown: 0,
      weekSeen: 3,
      weekKnown: 1,
    });
    expect(seenByDay(saved, today).at(-1)).toEqual({ day: today, seen: 0 });
  });

  it('keeps a week that crosses February in a leap year', () => {
    expect(summarizeActivity(activity({
      '2028-03-01': { seen: ['house'], known: [] },
      '2028-02-28': { seen: ['dog'], known: ['dog'] },
      '2028-02-23': { seen: ['old'], known: [] },
    }), '2028-03-01')).toEqual({
      todaySeen: 1,
      todayKnown: 0,
      weekSeen: 2,
      weekKnown: 1,
    });
  });

  it('drops a day that falls off the keep window after a later write', async () => {
    await rememberSeen('en-es', ['old'], new Date(2026, 10, 30, 10));
    expect((await getActivity('en-es')).days['2026-11-30']?.seen).toEqual(['old']);
    await rememberSeen('en-es', ['house'], now);
    expect(Object.keys((await getActivity('en-es')).days).sort()).toEqual([today]);
    expect(pruneActivity(await getActivity('en-es'), today).days[today]?.seen).toEqual(['house']);
  });
});
