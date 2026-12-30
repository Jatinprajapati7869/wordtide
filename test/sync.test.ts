import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SYNC_QUOTA_BYTES,
  SYNC_QUOTA_BYTES_PER_ITEM,
  SYNC_SETTINGS_KEY,
  chunkRecords,
  decideSync,
  fitsSyncArea,
  mergeMarks,
  nextTimestamp,
  preferMark,
  progressChunkKey,
  progressIndexKey,
  readRemotePack,
  readSyncLimits,
  readSyncPayload,
  syncItemBytes,
  toSyncable,
  visibleProgress,
  withinSyncQuota,
  type MarkRecord,
  type SyncPayload,
  type SyncableSettings,
} from '../src/lib/sync';

const memory = vi.hoisted(() => {
  const local = new Map<string, unknown>();
  const sync = new Map<string, unknown>();
  const listeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];
  const counts = { syncWrites: 0, syncReads: 0 };
  const quotas: { QUOTA_BYTES?: number; QUOTA_BYTES_PER_ITEM?: number } = {
    QUOTA_BYTES: 102400,
    QUOTA_BYTES_PER_ITEM: 8192,
  };
  const clone = <T>(value: T): T => structuredClone(value);
  const read = (area: Map<string, unknown>, key: string) => (area.has(key) ? { [key]: clone(area.get(key)) } : {});
  return { local, sync, listeners, counts, quotas, clone, read };
});

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      onChanged: {
        addListener: (listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => {
          memory.listeners.push(listener);
        },
      },
      local: {
        get: async (key: string) => memory.read(memory.local, key),
        set: async (items: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(items)) memory.local.set(key, memory.clone(value));
        },
        remove: async (key: string) => {
          memory.local.delete(key);
        },
      },
      sync: {
        get QUOTA_BYTES() {
          return memory.quotas.QUOTA_BYTES;
        },
        get QUOTA_BYTES_PER_ITEM() {
          return memory.quotas.QUOTA_BYTES_PER_ITEM;
        },
        get: async (keys?: string | string[] | null) => {
          memory.counts.syncReads += 1;
          if (keys === undefined || keys === null) {
            return Object.fromEntries([...memory.sync.entries()].map(([key, value]) => [key, memory.clone(value)]));
          }
          if (Array.isArray(keys)) {
            const found: Record<string, unknown> = {};
            for (const key of keys) {
              if (memory.sync.has(key)) found[key] = memory.clone(memory.sync.get(key));
            }
            return found;
          }
          return memory.read(memory.sync, keys);
        },
        set: async (items: Record<string, unknown>) => {
          memory.counts.syncWrites += 1;
          const changes: Record<string, { newValue?: unknown }> = {};
          for (const [key, value] of Object.entries(items)) {
            const stored = memory.clone(value);
            memory.sync.set(key, stored);
            changes[key] = { newValue: stored };
          }
          queueMicrotask(() => {
            for (const listener of [...memory.listeners]) listener(changes, 'sync');
          });
        },
        remove: async (keys: string | string[]) => {
          const changes: Record<string, { newValue?: unknown }> = {};
          for (const key of Array.isArray(keys) ? keys : [keys]) {
            if (!memory.sync.has(key)) continue;
            memory.sync.delete(key);
            changes[key] = { newValue: undefined };
          }
          if (!Object.keys(changes).length) return;
          queueMicrotask(() => {
            for (const listener of [...memory.listeners]) listener(changes, 'sync');
          });
        },
      },
    },
  },
}));

const {
  catchUpProgressSync,
  getReview,
  reviewWord,
  catchUpSettingsSync,
  clearWord,
  getProgress,
  getSettings,
  getSyncEnabled,
  getSyncMarksEnabled,
  importBackup,
  markWord,
  resetProgress,
  setSettings,
  setSyncEnabled,
  setSyncMarksEnabled,
  toggleEnabled,
  watchProgressSync,
  watchSettingsSync,
  whenStored,
} = await import('../src/lib/store');
const { parseBackup } = await import('../src/lib/backup');

watchSettingsSync();
watchProgressSync();

const saved = (): SyncPayload => {
  const value = memory.sync.get(SYNC_SETTINGS_KEY);
  if (!value || typeof value !== 'object') throw new Error('nothing is in sync storage');
  return value as SyncPayload;
};

/** A value arriving from another browser: already stored, then announced. */
function arrive(value: unknown) {
  memory.sync.set(SYNC_SETTINGS_KEY, value);
  for (const listener of memory.listeners) listener({ [SYNC_SETTINGS_KEY]: { newValue: value } }, 'sync');
}

async function settle() {
  let seen = -1;
  for (let i = 0; i < 8; i++) {
    await whenStored();
    if (memory.counts.syncWrites === seen) return;
    seen = memory.counts.syncWrites;
  }
  throw new Error(`sync writes did not settle (${memory.counts.syncWrites})`);
}

const manySites = (count: number) => Array.from({ length: count }, (_, index) => `s${String(index).padStart(4, '0')}.example.com`);

function valueOfByteSize(bytes: number): string {
  return 'a'.repeat(bytes - SYNC_SETTINGS_KEY.length - 2);
}

const spanish: SyncableSettings = {
  enabled: true,
  disabledSites: ['example.com'],
  density: 'medium',
  pack: 'en-es',
  levels: { 'en-es': 2 },
  furigana: false,
  skipSameAsEnglish: false,
};

beforeEach(async () => {
  await settle();
  memory.local.clear();
  memory.sync.clear();
  memory.counts.syncReads = 0;
  memory.counts.syncWrites = 0;
  memory.quotas.QUOTA_BYTES = 102400;
  memory.quotas.QUOTA_BYTES_PER_ITEM = 8192;
});

describe('which copy wins', () => {
  it('uses the later stamp, and one past the previous stamp when the clock is behind', () => {
    expect(nextTimestamp(10, 4)).toBe(10);
    expect(nextTimestamp(4, 10)).toBe(11);
    expect(nextTimestamp(10, 10)).toBe(11);
  });

  it('takes the remote settings when they were saved later', () => {
    const remote: SyncableSettings = { ...spanish, pack: 'en-ja', density: 'low', levels: { 'en-ja': 4 } };
    expect(decideSync(100, { updatedAt: 200, settings: remote })).toEqual({
      kind: 'take-remote',
      payload: { updatedAt: 200, settings: remote },
    });
  });

  it('keeps the local settings when the remote stamp is older, and writes them back', () => {
    expect(decideSync(200, { updatedAt: 100, settings: spanish })).toEqual({ kind: 'keep-local', push: true });
  });

  it('keeps the local settings when the stamps match, without writing again', () => {
    expect(decideSync(200, { updatedAt: 200, settings: spanish })).toEqual({ kind: 'keep-local', push: false });
  });

  it('writes the local settings up when sync storage is empty', () => {
    expect(decideSync(0, undefined)).toEqual({ kind: 'keep-local', push: true });
    expect(decideSync(0, null)).toEqual({ kind: 'keep-local', push: true });
  });

  it('drops a site or a level it cannot use, and ignores a value that is not settings', () => {
    expect(decideSync(0, {
      updatedAt: 5,
      settings: { ...spanish, disabledSites: ['https://Example.com/x', 'not a site', 'example.com'], levels: { 'en-es': 9, 'en-ja': 3 } },
    })).toEqual({
      kind: 'take-remote',
      payload: {
        updatedAt: 5,
        settings: { ...spanish, disabledSites: ['example.com'], levels: { 'en-ja': 3 } },
      },
    });
    expect(decideSync(0, { updatedAt: 5, settings: { pack: 'en-xx' } })).toEqual({ kind: 'ignore' });
    expect(decideSync(0, { updatedAt: 5, settings: { ...spanish, variant: 'mx', furigana: 'yes' } })).toEqual({
      kind: 'take-remote',
      payload: { updatedAt: 5, settings: spanish },
    });
    expect(decideSync(0, { hello: 'there' })).toEqual({ kind: 'ignore' });
  });

  it('keeps only the first 2,000 distinct valid disabled sites in input order', () => {
    const hosts = manySites(2_001);
    const disabledSites = ['bad site', 7, ...hosts.flatMap((host) => [host.toUpperCase(), host])];
    const payload = readSyncPayload({ updatedAt: 5, settings: { ...spanish, disabledSites } });
    expect(payload?.settings.disabledSites).toEqual(hosts.slice(0, 2_000));
  });

  it('folds the level saved by version 0.1.0 into Spanish, and does not let it replace a per-language level', () => {
    expect(toSyncable({ enabled: false, disabledSites: [], density: 'low', pack: 'en-es', levels: {}, furigana: false, skipSameAsEnglish: false, level: 3 })).toEqual({
      enabled: false, disabledSites: [], density: 'low', pack: 'en-es', levels: { 'en-es': 3 }, furigana: false, skipSameAsEnglish: false,
    });
    expect(toSyncable({ enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: { 'en-es': 2 }, furigana: true, skipSameAsEnglish: false, variant: 'latam', level: 4 })).toEqual({
      enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: { 'en-es': 2 }, furigana: true, skipSameAsEnglish: false, variant: 'latam', variants: { 'en-es': 'latam' },
    });
  });
});

describe('the sync limits', () => {
  it('allows an item of exactly 8 KB and refuses one byte more', () => {
    const atLimit = valueOfByteSize(SYNC_QUOTA_BYTES_PER_ITEM);
    expect(syncItemBytes(SYNC_SETTINGS_KEY, atLimit)).toBe(SYNC_QUOTA_BYTES_PER_ITEM);
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, atLimit)).toBe(true);
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, valueOfByteSize(SYNC_QUOTA_BYTES_PER_ITEM + 1))).toBe(false);
  });

  it('also refuses an item that fits in 8 KB but not in the 100 KB total', () => {
    const value = valueOfByteSize(200);
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, value, { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: 100 })).toBe(false);
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, value, { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: 200 })).toBe(true);
  });

  it('ignores a remote value that is over the quota, even when its stamp is later', () => {
    const huge = { updatedAt: 50, settings: spanish, pad: 'x'.repeat(9_000) };
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, huge)).toBe(false);
    expect(decideSync(0, huge)).toEqual({ kind: 'ignore' });
  });

  it('fits ordinary settings, and not a few hundred turned-off sites', () => {
    const ordinary = { updatedAt: 1, settings: spanish };
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, ordinary)).toBe(true);
    expect(syncItemBytes(SYNC_SETTINGS_KEY, ordinary)).toBeLessThan(500);
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, { updatedAt: 1, settings: { ...spanish, disabledSites: manySites(450) } })).toBe(false);
  });

  it('uses the documented limits when the browser leaves the quota constants undefined', () => {
    expect(readSyncLimits({})).toEqual({ perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: SYNC_QUOTA_BYTES });
    expect(readSyncLimits({ QUOTA_BYTES: undefined, QUOTA_BYTES_PER_ITEM: undefined })).toEqual({
      perItem: SYNC_QUOTA_BYTES_PER_ITEM,
      total: SYNC_QUOTA_BYTES,
    });
    expect(readSyncLimits({ QUOTA_BYTES: Number.NaN, QUOTA_BYTES_PER_ITEM: 0 })).toEqual({
      perItem: SYNC_QUOTA_BYTES_PER_ITEM,
      total: SYNC_QUOTA_BYTES,
    });
  });

  it('keeps a browser-reported quota when it is a positive number', () => {
    expect(readSyncLimits({ QUOTA_BYTES: 50_000, QUOTA_BYTES_PER_ITEM: 4096 })).toEqual({ perItem: 4096, total: 50_000 });
  });
});

describe('sync while it is off', () => {
  it('starts off, and a settings change or a mark writes nothing to sync storage', async () => {
    expect(await getSyncEnabled()).toBe(false);
    await setSettings({ level: 3, density: 'high', disabledSites: ['example.com'] });
    await toggleEnabled();
    await markWord('dog', 'known');
    await settle();
    expect(memory.counts.syncReads).toBe(0);
    expect(memory.counts.syncWrites).toBe(0);
    expect(memory.sync.size).toBe(0);
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
    expect((await getSettings()).enabled).toBe(false);
  });

  it('does not apply a copy that arrives from another browser', async () => {
    await setSettings({ level: 3, density: 'high' });
    arrive({ updatedAt: 9_000, settings: { ...spanish, enabled: false, pack: 'en-ja', density: 'low', levels: {} } });
    await settle();
    expect(await getSettings()).toMatchObject({ level: 3, density: 'high', pack: 'en-es', enabled: true });
    expect(memory.counts.syncWrites).toBe(0);
    expect(memory.counts.syncReads).toBe(0);
  });

  it('does not read sync storage while catching up', async () => {
    await catchUpSettingsSync();
    await catchUpProgressSync();
    expect(memory.counts.syncReads).toBe(0);
    expect(memory.counts.syncWrites).toBe(0);
  });
});

describe('sync once it is on', () => {
  it('copies the current settings up, including a level saved by version 0.1.0', async () => {
    memory.local.set('settings', { enabled: true, disabledSites: ['example.com'], density: 'low', pack: 'en-es', level: 3 });
    const result = await setSyncEnabled(true, 50);
    await settle();
    expect(result).toEqual({ on: true, synced: true });
    expect(saved()).toEqual({
      updatedAt: 50,
      settings: { enabled: true, disabledSites: ['example.com'], density: 'low', pack: 'en-es', levels: { 'en-es': 3 }, furigana: false, skipSameAsEnglish: false },
    });
    expect(saved().settings).not.toHaveProperty('level');
    expect(memory.counts.syncWrites).toBe(1);
    expect(memory.listeners).toHaveLength(2);
  });

  it('copies the Spanish variety and furigana, and applies a later copy without touching word marks', async () => {
    await setSettings({ variant: 'es', furigana: true });
    await markWord('house', 'known');
    await setSyncEnabled(true, 20);
    await settle();
    expect(saved().settings).toMatchObject({ variant: 'es', furigana: true });
    expect(JSON.stringify(saved())).not.toContain('house');
    arrive({ updatedAt: 40, settings: { ...spanish, variant: 'latam', furigana: false } });
    await settle();
    expect(await getSettings()).toMatchObject({ variant: 'latam', furigana: false, pack: 'en-es' });
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
  });

  it('still copies this browser up when the other browser saved more recently', async () => {
    memory.sync.set(SYNC_SETTINGS_KEY, {
      updatedAt: 5_000,
      settings: { enabled: false, disabledSites: [], density: 'high', pack: 'en-ja', levels: { 'en-ja': 6 } },
    });
    await setSettings({ level: 4, density: 'low', disabledSites: ['example.com'] });
    const result = await setSyncEnabled(true, 100);
    await settle();
    expect(result).toEqual({ on: true, synced: true });
    expect(saved().updatedAt).toBe(5_001);
    expect(saved().settings).toMatchObject({ pack: 'en-es', density: 'low', disabledSites: ['example.com'], levels: { 'en-es': 4 }, enabled: true });
    expect(await getSettings()).toMatchObject({ pack: 'en-es', level: 4, density: 'low' });
  });

  it('copies the on/off switch when the shortcut flips it', async () => {
    await setSyncEnabled(true, 1_000);
    await settle();
    expect((await toggleEnabled()).enabled).toBe(false);
    await settle();
    expect(saved().settings.enabled).toBe(false);
    expect((await toggleEnabled()).enabled).toBe(true);
    await settle();
    expect(saved().settings.enabled).toBe(true);
  });

  it('sends a later change, and keeps several quick changes', async () => {
    await setSyncEnabled(true, 1_000);
    await Promise.all([setSettings({ pack: 'en-ja' }), setSettings({ level: 5 }), setSettings({ density: 'high' })]);
    await settle();
    expect(await getSettings()).toMatchObject({ pack: 'en-ja', level: 5, density: 'high' });
    expect(saved().settings).toMatchObject({ pack: 'en-ja', density: 'high', levels: { 'en-ja': 5 } });
    expect(saved().updatedAt).toBeGreaterThan(1_000);
  });

  it('applies a later copy from another browser without touching word marks', async () => {
    await markWord('dog', 'known');
    await setSyncEnabled(true, 1_000);
    await settle();
    const writes = memory.counts.syncWrites;
    arrive({
      updatedAt: 2_000,
      settings: {
        enabled: false,
        disabledSites: ['https://News.Example/path'],
        density: 'low',
        pack: 'en-ja',
        levels: { 'en-ja': 3, 'en-es': 9 },
      },
    });
    await settle();
    expect(await getSettings()).toMatchObject({ enabled: false, disabledSites: ['news.example'], density: 'low', pack: 'en-ja', level: 3 });
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    expect(memory.counts.syncWrites).toBe(writes);
  });

  it('keeps valid disabled sites after over 2,000 entries in a remote value within quota', async () => {
    await setSyncEnabled(true, 1_000);
    await settle();
    const writes = memory.counts.syncWrites;
    const disabledSites = [
      'https://X/path',
      ...Array.from({ length: 2_000 }, (_, index) => index % 3 === 0 ? 'x' : index % 3 === 1 ? '' : 7),
      'Second.Example',
      'X.',
      'https://third.example/path',
    ];
    const incoming = { updatedAt: 2_000, settings: { ...spanish, disabledSites } };
    expect(withinSyncQuota(SYNC_SETTINGS_KEY, incoming)).toBe(true);
    arrive(incoming);
    await settle();
    expect((await getSettings()).disabledSites).toEqual(['x', 'second.example', 'third.example']);
    expect(memory.counts.syncWrites).toBe(writes);
  });

  it('writes an older copy back, so a slow clock on the other browser does not stick', async () => {
    await setSettings({ level: 4, density: 'low', disabledSites: ['example.com'] });
    await setSyncEnabled(true, 3_000);
    await settle();
    const writes = memory.counts.syncWrites;
    arrive({ updatedAt: 10, settings: { enabled: true, disabledSites: [], density: 'high', pack: 'en-ja', levels: {} } });
    await settle();
    expect(await getSettings()).toMatchObject({ pack: 'en-es', level: 4, density: 'low', disabledSites: ['example.com'] });
    expect(saved().updatedAt).toBe(3_000);
    expect(saved().settings).toMatchObject({ pack: 'en-es', density: 'low', levels: { 'en-es': 4 } });
    expect(memory.counts.syncWrites).toBe(writes + 1);
  });

  it('does not write again when the arriving copy has the same stamp', async () => {
    await setSyncEnabled(true, 2_000);
    await settle();
    const writes = memory.counts.syncWrites;
    arrive({ updatedAt: 2_000, settings: { enabled: true, disabledSites: [], density: 'high', pack: 'en-ja', levels: {} } });
    await settle();
    expect(await getSettings()).toMatchObject({ pack: 'en-es', density: 'medium', level: 1 });
    expect(memory.counts.syncWrites).toBe(writes);
    expect(saved().settings.pack).toBe('en-ja');
  });

  it('catches up with a copy that arrived while this page was not listening', async () => {
    await setSyncEnabled(true, 1_000);
    await settle();
    memory.sync.set(SYNC_SETTINGS_KEY, {
      updatedAt: 4_000,
      settings: { enabled: true, disabledSites: ['news.example'], density: 'high', pack: 'en-es', levels: { 'en-es': 5 } },
    });
    await catchUpSettingsSync();
    await settle();
    expect(await getSettings()).toMatchObject({ level: 5, density: 'high', disabledSites: ['news.example'] });
  });

  it('does not copy word marks, including when a backup brings new ones', async () => {
    await setSyncEnabled(true, 1_000);
    await markWord('dog', 'known');
    await settle();
    const writes = memory.counts.syncWrites;
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    expect(saved().settings).not.toHaveProperty('progress');

    const backup = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { enabled: true, disabledSites: ['example.com'], density: 'low', pack: 'en-ja', levels: { 'en-ja': 2 } },
      progress: { 'en-ja': { book: 'learning' }, 'en-es': { dog: 'known' } },
    }));
    await importBackup(backup);
    await settle();
    expect(await getSettings()).toMatchObject({ pack: 'en-ja', level: 2, density: 'low', disabledSites: ['example.com'] });
    expect(await getProgress('en-ja')).toEqual({ book: 'learning' });
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
    expect(saved().settings).toMatchObject({ pack: 'en-ja', density: 'low', levels: { 'en-ja': 2 } });
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    expect(memory.counts.syncWrites).toBe(writes + 1);
  });

  it('stops writing when sync is turned off, and leaves the copy that is already there', async () => {
    await setSyncEnabled(true, 1_000);
    await setSettings({ density: 'low' });
    await settle();
    const writes = memory.counts.syncWrites;
    const remote = structuredClone(saved());
    await setSyncEnabled(false);
    await setSettings({ density: 'high', level: 6 });
    await settle();
    expect(await getSyncEnabled()).toBe(false);
    expect(memory.counts.syncWrites).toBe(writes);
    expect(saved()).toEqual(remote);
    expect(await getSettings()).toMatchObject({ density: 'high', level: 6 });
  });

  it('still turns on when the browser leaves the quota constants undefined', async () => {
    memory.quotas.QUOTA_BYTES = undefined;
    memory.quotas.QUOTA_BYTES_PER_ITEM = undefined;
    const result = await setSyncEnabled(true, 50);
    await settle();
    expect(result).toEqual({ on: true, synced: true });
    expect(saved().settings).toMatchObject({ pack: 'en-es', density: 'medium' });
  });

  it('refuses to turn on when the settings do not fit, and skips a later change until they fit again', async () => {
    await setSettings({ disabledSites: manySites(450) });
    const refused = await setSyncEnabled(true, 1_000);
    await settle();
    expect(refused).toEqual({ on: false, synced: false });
    expect(await getSyncEnabled()).toBe(false);
    expect(memory.counts.syncWrites).toBe(0);
    expect(memory.sync.size).toBe(0);
    expect((await getSettings()).disabledSites).toHaveLength(450);

    await setSettings({ disabledSites: [] });
    await setSyncEnabled(true, 1_000);
    await settle();
    const before = structuredClone(saved());
    const writes = memory.counts.syncWrites;
    await setSettings({ disabledSites: manySites(450) });
    await settle();
    expect(memory.counts.syncWrites).toBe(writes);
    expect(saved()).toEqual(before);
    expect((await getSettings()).disabledSites).toHaveLength(450);

    await setSettings({ disabledSites: ['example.com'] });
    await settle();
    expect(saved().settings.disabledSites).toEqual(['example.com']);
  });
});

const mark = (word: string, state: MarkRecord['state'], at: number): MarkRecord => ({ word, state, at });

describe('merging word marks', () => {
  it('keeps both words when each browser marked a different one', () => {
    expect(mergeMarks([mark('house', 'known', 10)], [mark('dog', 'learning', 11)], 0)).toEqual([
      mark('dog', 'learning', 11),
      mark('house', 'known', 10),
    ]);
  });

  it('keeps the later stamp when both marked the same word', () => {
    expect(preferMark(mark('house', 'known', 10), mark('house', 'learning', 20))).toEqual(mark('house', 'learning', 20));
    expect(mergeMarks([mark('house', 'known', 10)], [mark('house', 'learning', 20)], 0)).toEqual([mark('house', 'learning', 20)]);
  });

  it('keeps still learning when the stamps match and one side is still learning', () => {
    expect(preferMark(mark('house', 'known', 10), mark('house', 'learning', 10))).toEqual(mark('house', 'learning', 10));
    expect(mergeMarks([mark('house', 'known', 10)], [mark('house', 'learning', 10)], 0)).toEqual([mark('house', 'learning', 10)]);
  });

  it('keeps a later unmark, and a later mark after that', () => {
    expect(mergeMarks([mark('house', 'cleared', 30)], [mark('house', 'known', 20)], 0)).toEqual([mark('house', 'cleared', 30)]);
    expect(visibleProgress([mark('house', 'cleared', 30)])).toEqual({});
    expect(mergeMarks([mark('house', 'cleared', 30)], [mark('house', 'known', 40)], 0)).toEqual([mark('house', 'known', 40)]);
  });

  it('drops marks older than a reset', () => {
    expect(mergeMarks([mark('house', 'known', 50)], [mark('dog', 'learning', 10), mark('cat', 'known', 60)], 40)).toEqual([
      mark('cat', 'known', 60),
      mark('house', 'known', 50),
    ]);
  });
});

describe('chunking word marks', () => {
  it('round-trips a language through compact chunks', () => {
    const records = [mark('dog', 'learning', 20), mark('house', 'known', 10)];
    const items = chunkRecords('en-es', records, 0);
    expect(items).not.toBeNull();
    expect(items![progressIndexKey('en-es')]).toEqual({ n: 1, r: 0 });
    expect(readRemotePack(items!, 'en-es')).toEqual({ records: [mark('dog', 'learning', 20), mark('house', 'known', 10)], resetAt: 0 });
  });

  it('splits when one item would go over 8 KB', () => {
    const records = Array.from({ length: 600 }, (_, index) => mark(`word${String(index).padStart(4, '0')}`, index % 2 ? 'known' : 'learning', 1_000 + index));
    const items = chunkRecords('en-es', records, 7);
    expect(items).not.toBeNull();
    const chunkCount = Object.keys(items!).filter((key) => key.startsWith(`${progressIndexKey('en-es')}:`)).length;
    expect(chunkCount).toBeGreaterThan(1);
    expect(items![progressIndexKey('en-es')]).toEqual({ n: chunkCount, r: 7 });
    expect(readRemotePack(items!, 'en-es')?.records).toEqual(records.sort((a, b) => (a.word < b.word ? -1 : 1)));
    for (const [key, value] of Object.entries(items!)) {
      expect(syncItemBytes(key, value)).toBeLessThanOrEqual(SYNC_QUOTA_BYTES_PER_ITEM);
    }
  });

  it('returns null when the chunks do not fit in the total', () => {
    const records = Array.from({ length: 50 }, (_, index) => mark(`word${String(index).padStart(4, '0')}`, 'known', 1));
    expect(chunkRecords('en-es', records, 0, { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: 200 })).toBeNull();
    expect(fitsSyncArea({ a: 'x'.repeat(50), b: 'y'.repeat(50) }, { perItem: 100, total: 80 })).toBe(false);
    expect(fitsSyncArea({ a: 'x'.repeat(10) }, { perItem: 100, total: 80 })).toBe(true);
  });

  it('ignores a remote pack whose chunks are missing', () => {
    expect(readRemotePack({ [progressIndexKey('en-es')]: { n: 2, r: 0 }, [progressChunkKey('en-es', 0)]: { b: 1, e: [['house', 1, 0]] } }, 'en-es')).toBeNull();
    expect(readRemotePack({}, 'en-es')).toEqual({ records: [], resetAt: 0 });
  });
});

function arriveProgress(items: Record<string, unknown>) {
  const changes: Record<string, { newValue?: unknown }> = {};
  for (const [key, value] of Object.entries(items)) {
    memory.sync.set(key, value);
    changes[key] = { newValue: value };
  }
  for (const listener of memory.listeners) listener(changes, 'sync');
}

describe('sync of word marks', () => {
  it('starts off, and stays off while only settings sync is on', async () => {
    expect(await getSyncMarksEnabled()).toBe(false);
    await markWord('dog', 'known');
    await setSyncEnabled(true, 1_000);
    await settle();
    expect(await getSyncMarksEnabled()).toBe(false);
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
  });

  it('does not turn on until settings sync is on', async () => {
    const refused = await setSyncMarksEnabled(true, 50);
    await settle();
    expect(refused).toEqual({ on: false, synced: false });
    expect(await getSyncMarksEnabled()).toBe(false);
    expect(memory.sync.size).toBe(0);
  });

  it('copies current marks up, including a language that is not selected', async () => {
    await markWord('house', 'known');
    await setSettings({ pack: 'en-ja' });
    await markWord('book', 'learning');
    await setSyncEnabled(true, 20);
    const result = await setSyncMarksEnabled(true, 30);
    await settle();
    expect(result).toEqual({ on: true, synced: true });
    expect(await getSyncMarksEnabled()).toBe(true);
    expect(readRemotePack(Object.fromEntries(memory.sync), 'en-es')?.records).toEqual([mark('house', 'known', 30)]);
    expect(readRemotePack(Object.fromEntries(memory.sync), 'en-ja')?.records).toEqual([mark('book', 'learning', 30)]);
    expect(JSON.stringify([...memory.sync.keys()])).not.toContain('progress:');
  });

  it('sends a new mark and an unmark, and applies a copy from another browser', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await markWord('house', 'known');
    await settle();
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({ house: 'known' });

    await clearWord('en-es', 'house');
    await settle();
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({});
    expect(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records).toEqual([mark('house', 'cleared', expect.any(Number))]);

    const remote = chunkRecords('en-es', [mark('dog', 'learning', Date.now() + 1_000)], 0)!;
    arriveProgress(remote);
    await settle();
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });

    const later = chunkRecords('en-es', [mark('dog', 'learning', Date.now() + 1_000), mark('house', 'known', Date.now() + 60_000)], 0)!;
    arriveProgress(later);
    await settle();
    expect(await getProgress('en-es')).toEqual({ dog: 'learning', house: 'known' });
  });

  it('keeps both sides when two browsers mark different words', async () => {
    await markWord('house', 'known');
    await setSyncEnabled(true, 10);
    await setSyncMarksEnabled(true, 10);
    await settle();
    const remote = chunkRecords('en-es', [mark('house', 'known', 10), mark('dog', 'learning', 20)], 0)!;
    arriveProgress(remote);
    await settle();
    expect(await getProgress('en-es')).toEqual({ house: 'known', dog: 'learning' });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({ house: 'known', dog: 'learning' });
  });

  it('catches up with marks that arrived while this page was not listening', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await settle();
    const remote = chunkRecords('en-es', [mark('house', 'known', 4_000)], 0)!;
    for (const [key, value] of Object.entries(remote)) memory.sync.set(key, value);
    await catchUpProgressSync();
    await settle();
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
  });

  it('copies merged backup marks without dropping marks the file did not list', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await markWord('house', 'known');
    await settle();

    const backup = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { pack: 'en-ja', density: 'low' },
      progress: { 'en-es': { dog: 'learning' }, 'en-ja': { book: 'learning' } },
    }));
    await importBackup(backup, 'merge');
    await settle();

    expect(await getSettings()).toMatchObject({ pack: 'en-es', density: 'medium' });
    expect(await getProgress('en-es')).toEqual({ house: 'known', dog: 'learning' });
    expect(await getProgress('en-ja')).toEqual({ book: 'learning' });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({ house: 'known', dog: 'learning' });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-ja')!.records)).toEqual({ book: 'learning' });
    expect(saved().settings).toMatchObject({ pack: 'en-es', density: 'medium' });
  });

  it('keeps a replace import when another browser has later stamps', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await settle();
    const later = Date.now() + 60_000;
    arriveProgress(chunkRecords('en-es', [mark('dog', 'learning', later)], later)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });

    const backup = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {} },
      progress: { 'en-es': { house: 'known' } },
    }));
    await importBackup(backup);
    await settle();

    expect(await getProgress('en-es')).toEqual({ house: 'known' });
    expect(await getProgress('en-ja')).toEqual({});
    const after = readRemotePack(Object.fromEntries(memory.sync), 'en-es')!;
    expect(visibleProgress(after.records)).toEqual({ house: 'known' });
    expect(after.resetAt).toBeGreaterThan(later);
    expect(after.records.every((rec) => rec.at >= after.resetAt)).toBe(true);
  });

  it('does not follow a far-future remote stamp, so a later mark still wins', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await settle();
    arriveProgress(chunkRecords('en-es', [mark('dog', 'learning', 9_000_000_000_000)], 9_000_000_000_000)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({ dog: 'learning' });

    const before = Date.now();
    await importBackup(parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {} },
      progress: { 'en-es': { house: 'known' } },
    })));
    await settle();

    const imported = readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records.find((rec) => rec.word === 'house');
    expect(imported?.state).toBe('known');
    expect(imported!.at).toBeGreaterThanOrEqual(before);
    expect(imported!.at).toBeLessThan(before + 24 * 60 * 60 * 1000);

    await new Promise((resolve) => setTimeout(resolve, 5));
    await markWord('house', 'learning');
    await settle();
    expect(await getProgress('en-es')).toMatchObject({ house: 'learning' });
    const marked = readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records.find((rec) => rec.word === 'house');
    expect(marked?.state).toBe('learning');
    expect(marked!.at).toBeGreaterThan(imported!.at);
  });

  it('keeps the file\'s mark on merge when another browser stamped the same word later', async () => {
    await markWord('house', 'known');
    await setSyncEnabled(true, 10);
    await setSyncMarksEnabled(true, 10);
    await settle();
    const later = Date.now() + 60_000;
    arriveProgress(chunkRecords('en-es', [mark('house', 'known', later), mark('dog', 'learning', later)], 0)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({ house: 'known', dog: 'learning' });

    await importBackup(parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { pack: 'en-es' },
      progress: { 'en-es': { house: 'learning' } },
    })), 'merge');
    await settle();

    expect(await getProgress('en-es')).toEqual({ house: 'learning', dog: 'learning' });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({
      house: 'learning',
      dog: 'learning',
    });
  });

  it('copies marks from a backup, and a reset drops older remote marks', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await settle();
    const backup = parseBackup(JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {} },
      progress: { 'en-es': { house: 'known' }, 'en-ja': { book: 'learning' } },
    }));
    await importBackup(backup);
    await settle();
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({ house: 'known' });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-ja')!.records)).toEqual({ book: 'learning' });

    await resetProgress('en-es');
    await settle();
    expect(await getProgress('en-es')).toEqual({});
    const afterReset = readRemotePack(Object.fromEntries(memory.sync), 'en-es')!;
    expect(afterReset.records).toEqual([]);
    expect(afterReset.resetAt).toBeGreaterThan(0);

    arriveProgress(chunkRecords('en-es', [mark('dog', 'learning', 1)], 0)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({});
  });

  it('stops writing marks when that switch is off, and leaves the copy already there', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await markWord('house', 'known');
    await settle();
    const keys = [...memory.sync.keys()].sort();
    const copy = structuredClone(Object.fromEntries(memory.sync));
    const writes = memory.counts.syncWrites;
    await setSyncMarksEnabled(false);
    await markWord('dog', 'learning');
    await settle();
    expect(await getSyncMarksEnabled()).toBe(false);
    expect(await getProgress('en-es')).toEqual({ house: 'known', dog: 'learning' });
    expect(memory.counts.syncWrites).toBe(writes);
    expect([...memory.sync.keys()].sort()).toEqual(keys);
    expect(Object.fromEntries(memory.sync)).toEqual(copy);
  });

  it('still turns marks sync on when the browser leaves the quota constants undefined', async () => {
    await markWord('house', 'known');
    await setSyncEnabled(true, 20);
    memory.quotas.QUOTA_BYTES = undefined;
    memory.quotas.QUOTA_BYTES_PER_ITEM = undefined;
    const result = await setSyncMarksEnabled(true, 30);
    await settle();
    expect(result).toEqual({ on: true, synced: true });
    expect(visibleProgress(readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records)).toEqual({ house: 'known' });
  });

  it('keeps marks on this browser when they do not fit, and still copies settings', async () => {
    const lots = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`word${String(index).padStart(3, '0')}`, 'known']));
    memory.local.set('progress:en-es', lots);
    await setSyncEnabled(true, 1_000);
    await settle();
    memory.quotas.QUOTA_BYTES = 2_000;
    const result = await setSyncMarksEnabled(true, 2_000);
    await settle();
    expect(result).toEqual({ on: true, synced: false });
    expect(await getSyncMarksEnabled()).toBe(true);
    expect(await getProgress('en-es')).toEqual(lots);
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    expect(saved().settings.pack).toBe('en-es');

    await setSettings({ density: 'low' });
    await settle();
    expect(saved().settings.density).toBe('low');
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
  });
});

describe('review schedules in sync', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const learning = (word: string, at: number, review?: { box: number; due: number }): MarkRecord => ({ word, state: 'learning', at, ...(review ? { review } : {}) });
  const remoteRecords = () => readRemotePack(Object.fromEntries(memory.sync), 'en-es')!.records;

  it('round-trips a schedule on a learning row, to the hour, and leaves other rows at three numbers', () => {
    const at = 1_800_000_000_000;
    const items = chunkRecords('en-es', [learning('dog', at, { box: 3, due: at + 4 * DAY }), learning('cat', at + 5), mark('house', 'known', at + 9)], 0)!;
    const chunk = items[progressChunkKey('en-es', 0)] as { b: number; e: unknown[][] };
    expect(chunk.e.map((row) => row.length)).toEqual([3, 5, 3]);
    expect(readRemotePack(items, 'en-es')!.records).toEqual([learning('cat', at + 5), learning('dog', at, { box: 3, due: at + 4 * DAY }), mark('house', 'known', at + 9)]);
  });

  it('reads rows from before schedules existed, and ignores a bad schedule without losing the mark', () => {
    const items = {
      [progressIndexKey('en-es')]: { n: 1, r: 0 },
      [progressChunkKey('en-es', 0)]: { b: 100, e: [['dog', 0, 1], ['cat', 0, 2, 9, 5], ['door', 1, 3, 2, 5], ['fish', 0, 4, 2]] },
    };
    expect(readRemotePack(items, 'en-es')!.records).toEqual([learning('dog', 101), learning('cat', 102), mark('door', 'known', 103), learning('fish', 104)]);
  });

  it('keeps the schedule when stamps tie, from whichever side has one', () => {
    const review = { box: 2, due: 50 };
    expect(preferMark(learning('dog', 5, review), learning('dog', 5))).toEqual(learning('dog', 5, review));
    expect(preferMark(learning('dog', 5), learning('dog', 5, review))).toEqual(learning('dog', 5, review));
    expect(preferMark(learning('dog', 5), learning('dog', 6, review))).toEqual(learning('dog', 6, review));
    expect(preferMark(learning('dog', 7, review), learning('dog', 6))).toEqual(learning('dog', 7, review));
  });

  it('adds only a few bytes to a learning row, and the chunk limit still holds', () => {
    const at = 1_800_000_000_000;
    const plain = Array.from({ length: 700 }, (_, index) => learning(`word${String(index).padStart(4, '0')}`, at + index * 60_000));
    const scheduled = plain.map((rec, index) => ({ ...rec, review: { box: 1 + (index % 5), due: at + (1 + (index % 16)) * DAY } }));
    const total = (records: MarkRecord[]) => Object.entries(chunkRecords('en-es', records, 0)!).reduce((sum, [key, value]) => sum + syncItemBytes(key, value), 0);
    const extraPerWord = (total(scheduled) - total(plain)) / plain.length;
    expect(extraPerWord).toBeGreaterThan(4);
    expect(extraPerWord).toBeLessThan(12);
    for (const [key, value] of Object.entries(chunkRecords('en-es', scheduled, 0)!)) expect(syncItemBytes(key, value)).toBeLessThanOrEqual(SYNC_QUOTA_BYTES_PER_ITEM);
  });

  it('sends a review to sync, and brings back one made on another browser', async () => {
    const t0 = Date.now();
    await setSyncEnabled(true, t0);
    await setSyncMarksEnabled(true, t0);
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, t0 + 1_000);
    await settle();
    expect(remoteRecords()).toEqual([learning('dog', t0 + 1_000, { box: 1, due: t0 + 1_000 + DAY })]);

    const later = t0 + 60_000;
    arriveProgress(chunkRecords('en-es', [learning('dog', later, { box: 3, due: later + 7 * DAY })], 0)!);
    await settle();
    expect((await getReview('en-es')).dog?.box).toBe(3);
    expect((await getReview('en-es')).dog?.due).toBe(later + 7 * DAY);
  });

  it('does not let an older remote schedule replace a newer review made here', async () => {
    const t0 = Date.now();
    await markWord('dog', 'learning');
    await setSyncEnabled(true, t0);
    await setSyncMarksEnabled(true, t0);
    await reviewWord('en-es', 'dog', true, t0 + 5_000);
    await settle();
    arriveProgress(chunkRecords('en-es', [learning('dog', t0 + 20, { box: 4, due: t0 + DAY })], 0)!);
    await settle();
    expect((await getReview('en-es')).dog).toEqual({ box: 1, due: t0 + 5_000 + DAY });
  });

  it('drops a schedule when the other browser made the word known', async () => {
    const t0 = Date.now();
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, t0);
    await setSyncEnabled(true, t0);
    await setSyncMarksEnabled(true, t0 + 100);
    await settle();
    arriveProgress(chunkRecords('en-es', [mark('dog', 'known', t0 + 60_000)], 0)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({ dog: 'known' });
    expect(await getReview('en-es')).toEqual({});
  });

  it('copies schedules when marks sync is turned on, and writes nothing while it is off', async () => {
    const t0 = Date.now();
    await markWord('dog', 'learning');
    await reviewWord('en-es', 'dog', true, t0);
    await setSyncEnabled(true, t0);
    await settle();
    expect([...memory.sync.keys()]).toEqual([SYNC_SETTINGS_KEY]);
    await setSyncMarksEnabled(true, t0 + 3_000);
    await settle();
    const [record] = remoteRecords();
    expect(record).toMatchObject({ word: 'dog', state: 'learning', at: t0 + 3_000, review: { box: 1 } });
    expect(Math.abs(record!.review!.due - (t0 + DAY))).toBeLessThanOrEqual(30 * 60 * 1000); // the due time travels to the nearest hour
  });

  it('copies a schedule that arrives with a merged backup', async () => {
    const due = Date.now() + 9 * DAY;
    await markWord('dog', 'learning');
    await setSyncEnabled(true, 10);
    await setSyncMarksEnabled(true, 20);
    await settle();
    await importBackup(parseBackup(JSON.stringify({ app: 'wordtide', version: 1, settings: { pack: 'en-es' }, progress: { 'en-es': { dog: 'learning' } }, review: { 'en-es': { dog: { box: 2, due } } } })), 'merge');
    await settle();
    const [record] = remoteRecords();
    expect(record).toMatchObject({ word: 'dog', review: { box: 2 } });
    expect(Math.abs(record!.review!.due - due)).toBeLessThanOrEqual(30 * 60 * 1000);
  });

  it('advances timestamps past ahead or tied remote stamps on set and clear', async () => {
    await setSyncEnabled(true, 1_000);
    await setSyncMarksEnabled(true, 1_000);
    await settle();

    // Remote clock slightly ahead of Date.now() with a learning mark.
    const ahead = Date.now() + 60_000;
    arriveProgress(chunkRecords('en-es', [mark('house', 'learning', ahead)], ahead)!);
    await settle();
    expect(await getProgress('en-es')).toEqual({ house: 'learning' });

    await markWord('house', 'known');
    await settle();
    expect(await getProgress('en-es')).toEqual({ house: 'known' });
    const afterSet = remoteRecords().find((r) => r.word === 'house');
    expect(afterSet?.state).toBe('known');
    expect(afterSet!.at).toBeGreaterThan(ahead);

    // Clear with a remote learning mark stamped at or ahead of the local clock.
    const aheadClear = Date.now() + 120_000;
    arriveProgress(chunkRecords('en-es', [mark('house', 'learning', aheadClear)], 0)!);
    await settle();
    await clearWord('en-es', 'house');
    await settle();
    expect(await getProgress('en-es')).toEqual({});
    const afterClear = remoteRecords().find((r) => r.word === 'house');
    expect(afterClear?.state).toBe('cleared');
    expect(afterClear!.at).toBeGreaterThan(aheadClear);
  });

  it('wins same-millisecond ties on set and clear against a remote learning mark', async () => {
    const fixedNow = 1_800_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
    try {
      await setSyncEnabled(true, fixedNow);
      await setSyncMarksEnabled(true, fixedNow);
      await settle();

      arriveProgress(chunkRecords('en-es', [mark('house', 'learning', fixedNow)], 0)!);
      await settle();
      await markWord('house', 'known');
      await settle();
      expect(await getProgress('en-es')).toEqual({ house: 'known' });
      expect(remoteRecords().find((r) => r.word === 'house')?.at).toBe(fixedNow + 1);

      arriveProgress(chunkRecords('en-es', [mark('house', 'learning', fixedNow + 1)], 0)!);
      await settle();
      await clearWord('en-es', 'house');
      await settle();
      expect(await getProgress('en-es')).toEqual({});
      expect(remoteRecords().find((r) => r.word === 'house')).toEqual(mark('house', 'cleared', fixedNow + 2));
    } finally {
      nowSpy.mockRestore();
    }
  });
});
