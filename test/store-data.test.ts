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

const { getSettings, setSettings, updateSettings, markWord, getProgress, clearWord, resetProgress, exportBackup, importBackup, changesAffectPage } = await import('../src/lib/store');
const { parseBackup } = await import('../src/lib/backup');

beforeEach(() => {
  data.clear();
  lag = false;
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
