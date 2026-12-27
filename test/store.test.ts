import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PACKS, type Entry } from '../src/lib/pack';
import { packKeysStorageKey } from '../src/lib/pack-keys';

const data = new Map<string, unknown>();
let writes = 0;
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => {
          writes++;
          Object.entries(items).forEach(([k, v]) => data.set(k, v));
        },
        remove: async (key: string) => void data.delete(key),
      },
    },
  },
}));

const { getSettings, setSettings, markWord, getProgress, toggleEnabled, getReviewDirection, setReviewDirection } = await import('../src/lib/store');

beforeEach(() => data.clear());

describe('settings', () => {
  it('starts at level 1 of English to Spanish', async () => {
    expect(await getSettings()).toMatchObject({ enabled: true, pack: 'en-es', level: 1, density: 'medium', furigana: false });
  });

  it('keeps a separate level for each language', async () => {
    await setSettings({ level: 4 });
    await setSettings({ pack: 'en-ja' });
    expect((await getSettings()).level).toBe(1);
    await setSettings({ level: 2 });
    await setSettings({ pack: 'en-es' });
    expect((await getSettings()).level).toBe(4);
  });

  it('leaves the Spanish variety unset for an older save, and can clear it again', async () => {
    data.set('settings', { enabled: true, disabledSites: [], level: 2, density: 'medium', pack: 'en-es' });
    expect((await getSettings()).variant).toBeUndefined();
    data.set('settings', { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: { 'en-es': 2 }, variant: 'mx' });
    expect((await getSettings()).variant).toBeUndefined();
    await setSettings({ variant: 'latam' });
    expect((await getSettings()).variant).toBe('latam');
    await setSettings({ variant: undefined });
    expect((await getSettings()).variant).toBeUndefined();
    expect((await getSettings()).level).toBe(2);
  });

  it('keeps the level saved by version 0.1.0 for Spanish only', async () => {
    data.set('settings', { enabled: false, disabledSites: ['a.com'], level: 3, density: 'low', pack: 'en-es' });
    expect(await getSettings()).toMatchObject({ enabled: false, level: 3, density: 'low', furigana: false });
    await setSettings({ pack: 'en-ja' });
    expect((await getSettings()).level).toBe(1);
  });

  it('turns swaps off and on, and leaves the rest of the settings', async () => {
    await setSettings({ level: 3, density: 'high' });
    expect(await toggleEnabled()).toMatchObject({ enabled: false, level: 3, density: 'high', pack: 'en-es' });
    expect(await getSettings()).toMatchObject({ enabled: false, level: 3, density: 'high' });
    expect((await toggleEnabled()).enabled).toBe(true);
    expect((await getSettings()).enabled).toBe(true);
    await Promise.all([toggleEnabled(), toggleEnabled()]);
    expect((await getSettings()).enabled).toBe(true);
  });
});

describe('furigana', () => {
  it('stays off until it is turned on, and stays on when the language changes', async () => {
    expect((await getSettings()).furigana).toBe(false);
    await setSettings({ furigana: true });
    await setSettings({ pack: 'en-ja' });
    expect(await getSettings()).toMatchObject({ pack: 'en-ja', furigana: true });
  });
});

describe('review direction', () => {
  it('starts as recognize, then stays as the last choice, even when the saved value is junk', async () => {
    expect(await getReviewDirection()).toBe('recognize');
    await setReviewDirection('produce');
    expect(await getReviewDirection()).toBe('produce');
    await setReviewDirection('recognize');
    expect(await getReviewDirection()).toBe('recognize');
    data.set('reviewDirection', 'sideways');
    expect(await getReviewDirection()).toBe('recognize');
  });
});

describe('word marks', () => {
  it('are kept per language', async () => {
    await markWord('dog', 'known');
    await setSettings({ pack: 'en-ja' });
    await markWord('cat', 'learning');
    expect(await getProgress('en-ja')).toEqual({ cat: 'learning' });
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
  });

  it('levels up once enough level-1 words are marked known and stays put below the threshold', async () => {
    const levelOneWords = [
      'time', 'people', 'life', 'day', 'god',
      'thought', 'new', 'money', 'place', 'father',
    ];

    for (const word of levelOneWords.slice(0, 9)) {
      await markWord(word, 'known');
    }
    expect((await getSettings()).level).toBe(1);

    await markWord(levelOneWords[9]!, 'known');
    expect((await getSettings()).level).toBe(2);
  });

  it('waits until known words reach the required share before levelling up', async () => {
    const learningWords = ['big', 'house', 'dad'];
    const knownWords = [
      'time', 'people', 'life', 'day', 'god',
      'thought', 'new', 'money', 'place', 'father',
      'world', 'bad',
    ];

    for (const word of learningWords) {
      await markWord(word, 'learning');
    }
    for (const word of knownWords.slice(0, 11)) {
      await markWord(word, 'known');
    }
    expect((await getSettings()).level).toBe(1);

    await markWord(knownWords[11]!, 'known');
    expect((await getSettings()).level).toBe(2);
  });
});

describe('packKeys cache', () => {
  it('rewrites when a middle entry changes and skips writing when unchanged', async () => {
    const pack = PACKS['en-es'] as { entries: ReadonlyMap<string, Entry> };
    const original = pack.entries;
    const rows = [...original.entries()];
    const mid = Math.floor(rows.length / 2);
    const [oldWord, entry] = rows[mid]!;
    const newWord = '__replaced__';
    const cached = () => data.get(packKeysStorageKey('en-es')) as Record<string, 1>;
    try {
      await getSettings();
      expect(cached()[oldWord]).toBe(1);
      expect(cached()[newWord]).toBeUndefined();
      writes = 0;
      await getSettings();
      expect(writes).toBe(0);
      rows[mid] = [newWord, { ...entry, source: newWord }];
      pack.entries = new Map(rows);
      await getSettings();
      expect(writes).toBe(1);
      expect(cached()[newWord]).toBe(1);
      expect(cached()[oldWord]).toBeUndefined();
    } finally {
      pack.entries = original;
    }
  });
});
