// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { packKeysStorageKey } from '../src/lib/pack-keys';
import { dueCount } from '../src/lib/review';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 14, 12);

const data = new Map<string, unknown>();
const painted = { text: '', background: '', textColor: '', title: '' };
/** English sources a page that loads PACKS would write for the words these tests mark. */
const PACK_KEYS: Record<string, Record<string, 1>> = {
  'en-es': { house: 1, dog: 1, time: 1 },
  'en-ja': { book: 1 },
};

let packKeysGate: Promise<void> | undefined;

const listeners = {
  startup: [] as Array<() => void>,
  storage: [] as Array<(changes: Record<string, unknown>, area: string) => void>,
  activated: [] as Array<() => void>,
  focus: [] as Array<(id: number) => void>,
};

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => {
          if (typeof key === 'string' && key.startsWith('keys:') && packKeysGate) await packKeysGate;
          return data.has(key) ? { [key]: data.get(key) } : {};
        },
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
      onChanged: {
        addListener: (fn: (changes: Record<string, unknown>, area: string) => void) => listeners.storage.push(fn),
      },
    },
    action: {
      setBadgeText: async ({ text }: { text: string }) => {
        painted.text = text;
      },
      setBadgeBackgroundColor: async ({ color }: { color: string }) => {
        painted.background = color;
      },
      setBadgeTextColor: async ({ color }: { color: string }) => {
        painted.textColor = color;
      },
      setTitle: async ({ title }: { title: string }) => {
        painted.title = title;
      },
    },
    i18n: {
      getMessage: (key: string, substitutions?: string) => {
        if (key === 'badgeDueOne') return '1 word due for review';
        if (key === 'badgeDue') return `${substitutions} words due for review`;
        return '';
      },
    },
    runtime: {
      getURL: (path: string) => new URL(path, 'https://wordtide.test/').href,
      onStartup: {
        addListener: (fn: () => void) => listeners.startup.push(fn),
      },
    },
    tabs: {
      onActivated: {
        addListener: (fn: () => void) => listeners.activated.push(fn),
      },
    },
    windows: {
      onFocusChanged: {
        addListener: (fn: (id: number) => void) => listeners.focus.push(fn),
      },
    },
  },
}));

const { BADGE_BACKGROUND, BADGE_TEXT_COLOR, badgeFromDue, refreshBadge, watchBadge } = await import('../src/lib/badge');
const { getSettings } = await import('../src/lib/settings-sync');
const { localProgress, localReview } = await import('../src/lib/progress-sync');

function seed(options: {
  enabled?: boolean;
  pack?: 'en-es' | 'en-ja';
  progress?: Record<string, 'known' | 'learning'>;
  review?: Record<string, { box: number; due: number }>;
  jaProgress?: Record<string, 'known' | 'learning'>;
  /** Pass `null` to leave pack keys unwritten, as before a PACKS page has loaded. */
  packKeys?: Record<string, 1> | null;
} = {}) {
  const pack = options.pack ?? 'en-es';
  data.set('settings', {
    enabled: options.enabled ?? true,
    disabledSites: [],
    density: 'medium',
    pack,
    levels: {},
    furigana: false,
  });
  data.set('progress:en-es', options.progress ?? {});
  data.set('review:en-es', options.review ?? {});
  data.set('progress:en-ja', options.jaProgress ?? {});
  if (options.packKeys !== null) {
    data.set(packKeysStorageKey(pack), options.packKeys ?? PACK_KEYS[pack] ?? {});
  }
}

beforeEach(() => {
  data.clear();
  painted.text = '';
  painted.background = '';
  painted.textColor = '';
  painted.title = '';
  packKeysGate = undefined;
});

describe('badgeFromDue', () => {
  it('is blank when wordtide is off or nothing is due', () => {
    expect(badgeFromDue(false, 4)).toMatchObject({ text: '', title: '' });
    expect(badgeFromDue(true, 0)).toMatchObject({ text: '', title: '' });
  });

  it('shows the count, the learning colours, and a tooltip', () => {
    expect(badgeFromDue(true, 1)).toEqual({
      text: '1',
      background: BADGE_BACKGROUND,
      textColor: BADGE_TEXT_COLOR,
      title: '1 word due for review',
    });
    expect(badgeFromDue(true, 12).text).toBe('12');
    expect(badgeFromDue(true, 12).title).toBe('12 words due for review');
  });

  it('caps a four-digit backlog so the badge still fits', () => {
    expect(badgeFromDue(true, 1000)).toMatchObject({ text: '999+', title: '1000 words due for review' });
  });

  it('keeps the tooltip in step with the English catalog', () => {
    const messages = JSON.parse(readFileSync('public/_locales/en/messages.json', 'utf8')) as {
      badgeDue: { message: string };
      badgeDueOne: { message: string };
    };
    expect(badgeFromDue(true, 1).title).toBe(messages.badgeDueOne.message);
    expect(badgeFromDue(true, 12).title).toBe(messages.badgeDue.message.replace('$COUNT$', '12'));
  });

  it('uses the light-scheme sun tokens, which stay readable together', () => {
    const tokensCss = readFileSync('src/lib/tokens.css', 'utf8');
    const light = tokensCss.split('prefers-color-scheme: dark')[0]!;
    expect(light).toMatch(new RegExp(`--sun:\\s*${BADGE_BACKGROUND}`, 'i'));
    expect(light).toMatch(new RegExp(`--on-sun:\\s*${BADGE_TEXT_COLOR}`, 'i'));
  });
});

describe('refreshBadge', () => {
  it('matches the due count from storage for the current language', async () => {
    seed({
      progress: { house: 'learning', missing: 'learning', dog: 'learning', time: 'known' },
      review: { dog: { box: 1, due: NOW + DAY } },
    });
    const settings = await getSettings();
    const known = new Set(Object.keys(PACK_KEYS[settings.pack] ?? {}));
    const expected = dueCount(await localProgress(settings.pack), await localReview(settings.pack), NOW, known);
    await refreshBadge(NOW);
    expect(expected).toBe(1);
    expect(painted).toMatchObject({
      text: '1',
      background: BADGE_BACKGROUND,
      textColor: BADGE_TEXT_COLOR,
      title: '1 word due for review',
    });
  });

  it('hides the badge when wordtide is off, even if words are due', async () => {
    seed({ enabled: false, progress: { house: 'learning' } });
    await refreshBadge(NOW);
    expect(painted).toMatchObject({ text: '', title: '' });
  });

  it('hides the badge when every learning word is still waiting', async () => {
    seed({
      progress: { house: 'learning' },
      review: { house: { box: 2, due: NOW + DAY } },
    });
    await refreshBadge(NOW);
    expect(painted.text).toBe('');
  });

  it('follows the chosen language', async () => {
    seed({
      pack: 'en-ja',
      progress: { house: 'learning' },
      jaProgress: { book: 'learning' },
    });
    await refreshBadge(NOW);
    expect(painted.text).toBe('1');
    expect(painted.title).toBe('1 word due for review');
  });

  it('picks up a word that has become due since the last paint', async () => {
    seed({
      progress: { house: 'learning' },
      review: { house: { box: 1, due: NOW + 1 } },
    });
    await refreshBadge(NOW);
    expect(painted.text).toBe('');
    await refreshBadge(NOW + 1);
    expect(painted.text).toBe('1');
  });

  it('clears the badge after the last due word is marked known', async () => {
    seed({ progress: { house: 'learning', dog: 'known' } });
    await refreshBadge(NOW);
    expect(painted.text).toBe('1');
    data.set('progress:en-es', { house: 'known', dog: 'known' });
    await refreshBadge(NOW);
    expect(painted.text).toBe('');
  });

  it('shows two due words as 2', async () => {
    seed({ progress: { house: 'learning', dog: 'learning' } });
    await refreshBadge(NOW);
    expect(painted).toMatchObject({ text: '2', title: '2 words due for review' });
  });

  it('waits to count until a page writes the pack keys', async () => {
    seed({ progress: { house: 'learning' }, packKeys: null });
    await refreshBadge(NOW);
    expect(painted.text).toBe('');
    data.set(packKeysStorageKey('en-es'), PACK_KEYS['en-es']);
    await refreshBadge(NOW);
    expect(painted.text).toBe('1');
  });

  it('drops a slower refresh that a newer one has already replaced', async () => {
    seed({ progress: { house: 'learning' } });
    let release: (() => void) | undefined;
    packKeysGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = refreshBadge(NOW);
    data.set('progress:en-es', {});
    packKeysGate = undefined;
    await refreshBadge(NOW);
    expect(painted.text).toBe('');
    release?.();
    await first;
    expect(painted.text).toBe('');
  });
});

describe('watchBadge', () => {
  it('the background page starts the watcher', () => {
    const source = readFileSync('src/entrypoints/background.ts', 'utf8');
    expect(source).toContain("import { watchBadge } from '@/lib/badge'");
    expect(source).toContain('watchBadge()');
  });

  it('does not import the word lists into the background', () => {
    for (const file of ['src/entrypoints/background.ts', 'src/lib/badge.ts']) {
      const source = readFileSync(file, 'utf8');
      const imports = (source.match(/^import .+$/gm) ?? []).join('\n');
      expect(imports, file).not.toMatch(/from ['"][^'"]*\/pack['"]/);
      expect(imports, file).not.toContain('PACKS');
      expect(imports, file).not.toContain('reviewCards');
      expect(imports, file).not.toMatch(/from ['"][^'"]*\/store['"]/);
      expect(imports, file).not.toMatch(/from ['"][^'"]*\/i18n['"]/);
      expect(source, file).not.toContain('import(');
      expect(source, file).not.toMatch(/\bfetch\s*\(/);
    }
  });

  it('refreshes on startup, local storage, and tab or window activity, not on sync storage', async () => {
    seed({ progress: { house: 'learning' } });
    watchBadge();
    await vi.waitFor(() => expect(painted.text).toBe('1'));

    data.set('progress:en-es', {});
    painted.text = 'stale';
    listeners.storage.forEach((fn) => fn({}, 'sync'));
    await Promise.resolve();
    expect(painted.text).toBe('stale');

    listeners.storage.forEach((fn) => fn({}, 'local'));
    await vi.waitFor(() => expect(painted.text).toBe(''));

    data.set('progress:en-es', { house: 'learning' });
    listeners.startup.forEach((fn) => fn());
    await vi.waitFor(() => expect(painted.text).toBe('1'));

    data.set('progress:en-es', {});
    listeners.activated.forEach((fn) => fn());
    await vi.waitFor(() => expect(painted.text).toBe(''));

    data.set('progress:en-es', { house: 'learning' });
    listeners.focus.forEach((fn) => fn(1));
    await vi.waitFor(() => expect(painted.text).toBe('1'));

    const counts = {
      startup: listeners.startup.length,
      storage: listeners.storage.length,
      activated: listeners.activated.length,
      focus: listeners.focus.length,
    };
    watchBadge();
    expect({
      startup: listeners.startup.length,
      storage: listeners.storage.length,
      activated: listeners.activated.length,
      focus: listeners.focus.length,
    }).toEqual(counts);
  });
});
