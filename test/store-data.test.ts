import { beforeEach, describe, expect, it, vi } from 'vitest';

const data = new Map<string, unknown>();
let lag = false; // when true, storage answers a little late, so a read can finish after another write has started
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => {
          const found = data.has(key) ? { [key]: data.get(key) } : {};
          if (lag) await new Promise((resolve) => setTimeout(resolve, Math.random() * 5));
          return found;
        },
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
    },
  },
}));

const { getSettings, setSettings, updateSettings, markWord, reviewWord, getReview, getProgress, clearWord, resetProgress, exportBackup, importBackup, changesAffectPage } = await import('../src/lib/store');
const { parseBackup } = await import('../src/lib/backup');
const { PACKS } = await import('../src/lib/pack');
const { packKeysStorageKey } = await import('../src/lib/pack-keys');
const { getActivity, rememberSeen, summarizeActivity } = await import('../src/lib/activity');

beforeEach(() => {
  data.clear();
  lag = false;
});

describe('pack keys for the toolbar badge', () => {
  it('writes the current pack\'s English sources so the badge can count without loading the lists', async () => {
    await getSettings();
    expect(Object.keys(data.get(packKeysStorageKey('en-es')) as object)).toEqual([...PACKS['en-es'].entries.keys()]);
    await setSettings({ pack: 'en-ja' });
    await getSettings();
    expect(Object.keys(data.get(packKeysStorageKey('en-ja')) as object)).toEqual([...PACKS['en-ja'].entries.keys()]);
  });

  it('stays out of the backup file', async () => {
    await getSettings();
    expect(data.has(packKeysStorageKey('en-es'))).toBe(true);
    expect(JSON.stringify(await exportBackup())).not.toContain('keys:');
  });
});

describe('taking marks back', () => {
  it('clears one word and leaves the rest and the level alone', async () => {
    await setSettings({ level: 3 });
    await markWord('house', 'known');
    await markWord('dog', 'learning');
    await clearWord('en-es', 'house');
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });
    expect((await getSettings()).level).toBe(3);
  });

  it('removes a cleared known word from activity without changing seen or other known words', async () => {
    await markWord('house', 'known');
    await markWord('dog', 'known');
    await rememberSeen('en-es', ['house', 'dog']);

    await clearWord('en-es', 'house');

    expect(summarizeActivity(await getActivity('en-es'))).toEqual({
      todaySeen: 2,
      todayKnown: 1,
      weekSeen: 2,
      weekKnown: 1,
    });
    expect(Object.values((await getActivity('en-es')).days).flatMap((day) => day.seen)).toEqual(['dog', 'house']);
    expect(Object.values((await getActivity('en-es')).days).flatMap((day) => day.known)).toEqual(['dog']);
  });

  it('forgets every mark in one language only', async () => {
    await markWord('house', 'known');
    await setSettings({ pack: 'en-ja' });
    await markWord('book', 'known');
    await resetProgress('en-ja');
    expect(await getProgress('en-ja')).toEqual({});
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
  });
});

describe('moving your data to another browser', () => {
  it('exports and imports settings, levels and marks in every language', async () => {
    await setSettings({ level: 4, density: 'low', disabledSites: ['example.com'], furigana: true });
    await markWord('house', 'known');
    await setSettings({ pack: 'en-ja', level: 2 });
    await markWord('book', 'learning');
    const text = JSON.stringify(await exportBackup());

    data.clear();
    await importBackup(parseBackup(text));

    expect(await getSettings()).toMatchObject({ pack: 'en-ja', level: 2, density: 'low', disabledSites: ['example.com'], furigana: true });
    expect(await getProgress('en-ja')).toEqual({ book: 'learning' });
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
    await setSettings({ pack: 'en-es' });
    expect((await getSettings()).level).toBe(4);
  });

  it('replaces what was there, including the marks of a language the file does not mention', async () => {
    await markWord('house', 'known');
    await setSettings({ pack: 'en-ja' });
    await markWord('book', 'known');
    const backup = parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: { 'en-es': { dog: 'learning' } } }));
    await importBackup(backup);
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });
    expect(await getProgress('en-ja')).toEqual({});
  });

  it('adds a file\'s marks without replacing settings or the other languages', async () => {
    await setSettings({ pack: 'en-es', level: 3, density: 'high' });
    await markWord('house', 'known');
    await setSettings({ pack: 'en-ja', level: 2 });
    await markWord('book', 'known');
    const backup = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { pack: 'en-es', density: 'low', enabled: false },
      progress: { 'en-es': { dog: 'learning', house: 'learning' } },
    }));
    await importBackup(backup, 'merge');
    expect(await getSettings()).toMatchObject({ pack: 'en-ja', level: 2, density: 'high', enabled: true });
    expect(await getProgress('en-es')).toEqual({ house: 'learning', dog: 'learning' });
    expect(await getProgress('en-ja')).toEqual({ book: 'known' });
  });

  it('leaves marks alone when the file has none to add', async () => {
    await markWord('house', 'known');
    const backup = parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: {} }));
    await importBackup(backup, 'merge');
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
  });
});

describe('exporting a level from version 0.1.0', () => {
  it('keeps the level it saved for English to Spanish', async () => {
    data.set('settings', { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', level: 4 });
    const backup = await exportBackup();
    expect(backup.settings.levels).toEqual({ 'en-es': 4 });
    data.clear();
    await importBackup(parseBackup(JSON.stringify(backup)));
    expect((await getSettings()).level).toBe(4);
  });

  it('does not let the old level win over one saved per language', async () => {
    data.set('settings', { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', level: 4, levels: { 'en-es': 2 } });
    expect((await exportBackup()).settings.levels).toEqual({ 'en-es': 2 });
  });
});

describe('changes made at the same time', () => {
  it('keeps every one of several quick settings changes', async () => {
    lag = true;
    await Promise.all([setSettings({ pack: 'en-ja' }), setSettings({ level: 5 }), setSettings({ density: 'high' })]);
    expect(await getSettings()).toMatchObject({ pack: 'en-ja', level: 5, density: 'high' });
  });

  it('keeps two sites added at once', async () => {
    await Promise.all(['a.com', 'b.com'].map((site) => updateSettings((now) => ({ disabledSites: [...now.disabledSites, site] }))));
    expect((await getSettings()).disabledSites).toEqual(['a.com', 'b.com']);
  });

  it('keeps two marks made at once', async () => {
    await Promise.all([markWord('house', 'known'), markWord('dog', 'learning')]);
    expect(await getProgress('en-es')).toEqual({ house: 'known', dog: 'learning' });
  });

  it('keeps working after a change fails', async () => {
    await expect(updateSettings(() => { throw new Error('no'); })).rejects.toThrow('no');
    await setSettings({ level: 2 });
    expect((await getSettings()).level).toBe(2);
  });
});

describe('telling an open page to swap again', () => {
  it('does for a settings change, and for marks the page does not show yet', () => {
    expect(changesAffectPage({ settings: { newValue: {} } }, 'en-es', {})).toBe(true);
    expect(changesAffectPage({ 'progress:en-es': { newValue: { house: 'known' } } }, 'en-es', {})).toBe(true);
    expect(changesAffectPage({ 'progress:en-es': { newValue: {} } }, 'en-es', { house: 'known' })).toBe(true);
    expect(changesAffectPage({ 'progress:en-es': {} }, 'en-es', { house: 'known' })).toBe(true);
  });

  it('does not for a mark the page already shows, or for another language', () => {
    expect(changesAffectPage({ 'progress:en-es': { newValue: { house: 'known' } } }, 'en-es', { house: 'known' })).toBe(false);
    expect(changesAffectPage({ 'progress:en-ja': { newValue: { book: 'known' } } }, 'en-es', {})).toBe(false);
    expect(changesAffectPage({ 'activity:en-es': { newValue: { days: {} } } }, 'en-es', {})).toBe(false);
  });
});

describe('reviewing words', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('schedules a learning word on "Got it" and sends it back to box 1 on "Again"', async () => {
    await markWord('dog', 'learning');
    expect(await reviewWord('en-es', 'dog', true, 1_000)).toBe('schedule');
    expect(await getReview('en-es')).toEqual({ dog: { box: 1, due: 1_000 + DAY } });
    await reviewWord('en-es', 'dog', true, 1_000 + DAY);
    expect((await getReview('en-es')).dog).toEqual({ box: 2, due: 1_000 + 3 * DAY });
    await reviewWord('en-es', 'dog', false, 1_000 + 3 * DAY);
    expect((await getReview('en-es')).dog).toEqual({ box: 1, due: 1_000 + 4 * DAY });
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });
  });

  it('marks the word known after six passes, drops its schedule, and counts it on the supplied review day', async () => {
    const reviewStart = new Date(2020, 5, 9, 12).getTime();
    const graduation = new Date(2020, 5, 10, 12).getTime();
    await markWord('dog', 'learning');
    let now = graduation - 31 * DAY;
    for (const wait of [1, 2, 4, 8, 16]) {
      expect(await reviewWord('en-es', 'dog', true, now)).toBe('schedule');
      now += wait * DAY;
    }
    // Pass 5 waits 16 days, so a separate word reviewed yesterday keeps the streak check on graduation day.
    await markWord('cat', 'learning');
    expect(await reviewWord('en-es', 'cat', true, reviewStart)).toBe('schedule');
    expect(await reviewWord('en-es', 'dog', true, graduation)).toBe('graduate');
    expect(await getProgress('en-es')).toEqual({ dog: 'known', cat: 'learning' });
    expect(await getReview('en-es')).toEqual({ cat: { box: 1, due: reviewStart + DAY } });
    expect(await getActivity('en-es')).toEqual({
      days: { '2020-06-10': { seen: [], known: ['dog'] } },
      streak: { current: 2, best: 2, lastDay: '2020-06-10' },
    });
  });

  it('lets graduated words raise the level like "I know it" does', async () => {
    await setSettings({ level: 1 });
    const level1 = [...PACKS['en-es'].entries.values()].filter((entry) => entry.level === 1).slice(0, 10).map((entry) => entry.source);
    for (const word of level1) await markWord(word, 'learning');
    for (const word of level1) {
      let now = 1;
      for (const wait of [1, 2, 4, 8, 16, 0]) {
        await reviewWord('en-es', word, true, now);
        now += wait * DAY;
      }
    }
    expect((await getSettings()).level).toBe(2);
  });

  it('ignores a review of a word that is not marked as learning', async () => {
    await markWord('house', 'known');
    expect(await reviewWord('en-es', 'house', true, 1)).toBeUndefined();
    expect(await reviewWord('en-es', 'nothing', false, 1)).toBeUndefined();
    expect(await getReview('en-es')).toEqual({});
  });

  it('ignores a second answer before a word is due, and accepts it once due again', async () => {
    const start = new Date(2020, 5, 9, 12).getTime();
    await markWord('dog', 'learning');
    expect(await Promise.all([reviewWord('en-es', 'dog', true, start), reviewWord('en-es', 'dog', true, start)])).toEqual(['schedule', undefined]);
    expect(await getReview('en-es')).toEqual({ dog: { box: 1, due: start + DAY } });
    expect(await getActivity('en-es')).toEqual({ days: {}, streak: { current: 1, best: 1, lastDay: '2020-06-09' } });
    expect(await reviewWord('en-es', 'dog', true, start + DAY - 1)).toBeUndefined();
    expect(await getReview('en-es')).toEqual({ dog: { box: 1, due: start + DAY } });
    expect(await getActivity('en-es')).toEqual({ days: {}, streak: { current: 1, best: 1, lastDay: '2020-06-09' } });
    expect(await reviewWord('en-es', 'dog', true, start + DAY)).toBe('schedule');
    expect(await getReview('en-es')).toEqual({ dog: { box: 2, due: start + 3 * DAY } });
    expect(await getActivity('en-es')).toEqual({ days: {}, streak: { current: 2, best: 2, lastDay: '2020-06-10' } });
  });

  it('keeps the schedule when a word is marked learning again, and drops it when known or taken back', async () => {
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, 1_000);
    await markWord('dog', 'learning');
    expect(await getReview('en-es')).toEqual({ dog: { box: 1, due: 1_000 + DAY } });
    await markWord('dog', 'known');
    expect(await getReview('en-es')).toEqual({});
    await markWord('car', 'learning');
    await reviewWord('en-es', 'car', true, 1_000);
    await clearWord('en-es', 'car');
    expect(await getReview('en-es')).toEqual({});
  });

  it('forgets every schedule of one language on reset, and leaves the others', async () => {
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, 1_000);
    await markWord('book', 'learning').then(() => setSettings({ pack: 'en-ja' }));
    await markWord('book', 'learning');
    await reviewWord('en-ja', 'book', true, 1_000);
    await resetProgress('en-ja');
    expect(await getReview('en-ja')).toEqual({});
    expect(Object.keys(await getReview('en-es'))).toEqual(['dog']);
  });

  it('ignores a stored schedule it cannot read', async () => {
    data.set('review:en-es', { dog: { box: 99, due: 1 }, cat: { box: 2, due: 5 }, bad: 'x' });
    expect(await getReview('en-es')).toEqual({ cat: { box: 2, due: 5 } });
  });
});

describe('backups with review schedules', () => {
  it('exports schedules and brings them back, replacing the ones already here', async () => {
    await markWord('dog', 'learning');
    await markWord('car', 'learning');
    await reviewWord('en-es', 'dog', true, 1_000);
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    expect(backup.review).toEqual({ 'en-es': { dog: { box: 1, due: 1_000 + 24 * 60 * 60 * 1000 } } });

    await reviewWord('en-es', 'car', true, 5_000);
    await importBackup(backup);
    expect(Object.keys(await getReview('en-es'))).toEqual(['dog']);
  });

  it('leaves "review" out of the file when nothing is scheduled, so an old file and a new one look the same', async () => {
    await markWord('dog', 'learning');
    expect('review' in (await exportBackup())).toBe(false);
  });

  it('treats a backup from before the review list as having no schedules', async () => {
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, 1_000);
    await importBackup(parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: { 'en-es': { dog: 'learning' } } })));
    expect(await getReview('en-es')).toEqual({});
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });
  });

  it('merges: the file wins on a word both have, a word it makes known loses its schedule, and other schedules stay', async () => {
    await markWord('dog', 'learning');
    await markWord('car', 'learning');
    await markWord('door', 'learning');
    await reviewWord('en-es', 'dog', true, 1_000);
    await reviewWord('en-es', 'car', true, 1_000);
    const file = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { pack: 'en-es' },
      progress: { 'en-es': { dog: 'learning', car: 'known', door: 'learning' } },
      review: { 'en-es': { dog: { box: 4, due: 77 }, door: { box: 2, due: 88 } } },
    }));
    await importBackup(file, 'merge');
    expect(await getReview('en-es')).toEqual({ dog: { box: 4, due: 77 }, door: { box: 2, due: 88 } });
  });

  it('merges a file that only changes a schedule', async () => {
    await markWord('dog', 'learning');
    await importBackup(parseBackup(JSON.stringify({
      app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: { 'en-es': { dog: 'learning' } }, review: { 'en-es': { dog: { box: 3, due: 5 } } },
    })), 'merge');
    expect(await getReview('en-es')).toEqual({ dog: { box: 3, due: 5 } });
  });
});

describe('backups with activity', () => {
  const activity = { days: { '2026-12-25': { seen: ['dog', 'house'], known: ['house'] } }, streak: { current: 2, best: 5, lastDay: '2026-12-25' } };

  it('exports activity and brings it back, replacing the activity already here', async () => {
    data.set('activity:en-es', activity);
    const backup = parseBackup(JSON.stringify(await exportBackup()));
    expect(backup.activity).toEqual({ 'en-es': activity });

    data.set('activity:en-es', { days: { '2026-12-26': { seen: ['time'], known: [] } }, streak: { current: 1, best: 1, lastDay: '2026-12-26' } });
    data.set('activity:en-ja', activity);
    await importBackup(backup);
    expect(data.get('activity:en-es')).toEqual(activity);
    expect(data.get('activity:en-ja')).toEqual({ days: {} });
  });

  it('merges activity days and keeps the higher best streak, and an old file changes nothing', async () => {
    data.set('activity:en-es', { days: { '2026-12-25': { seen: ['time'], known: [] } }, streak: { current: 1, best: 8, lastDay: '2026-12-25' } });
    const file = parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: {}, activity: { 'en-es': activity } }));
    await importBackup(file, 'merge');
    expect(data.get('activity:en-es')).toEqual({
      days: { '2026-12-25': { seen: ['dog', 'house', 'time'], known: ['house'] } },
      streak: { current: 2, best: 8, lastDay: '2026-12-25' },
    });

    await importBackup(parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: {} })), 'merge');
    expect((data.get('activity:en-es') as typeof activity).streak.best).toBe(8);
  });
});
