import { beforeEach, describe, expect, it, vi } from 'vitest';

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

const { getSettings, setSettings, exportBackup, importBackup } = await import('../src/lib/store');
const { parseBackup } = await import('../src/lib/backup');
const { readSyncPayload, toSyncable } = await import('../src/lib/sync');
const { readVariants } = await import('../src/lib/pack-ids');

beforeEach(() => data.clear());

const old = { enabled: true, disabledSites: [], density: 'medium', levels: {} };

describe('older saves with one variety for every language', () => {
  it('reads the old variety as the Spanish one, and it keeps working after the upgrade', async () => {
    data.set('settings', { ...old, pack: 'en-es', variant: 'latam' });
    expect(await getSettings()).toMatchObject({ variant: 'latam', variants: { 'en-es': 'latam' } });
    await setSettings({ pack: 'en-pt' });
    expect((await getSettings()).variant).toBeUndefined();
    await setSettings({ pack: 'en-es' });
    expect((await getSettings()).variant).toBe('latam');
  });

  it('reads an old Portuguese variety as Portuguese', async () => {
    data.set('settings', { ...old, pack: 'en-pt', variant: 'pt' });
    expect(await getSettings()).toMatchObject({ variant: 'pt', variants: { 'en-pt': 'pt' } });
  });

  it('lets the per-language map win over the old key', () => {
    expect(readVariants({ 'en-es': 'es' }, 'latam')).toEqual({ 'en-es': 'es' });
  });

  it('ignores a choice the language does not offer, and junk', () => {
    expect(readVariants({ 'en-es': 'br', 'en-pt': 'latam', 'en-fr': 'es', 'en-xx': 'es' }, 'mx')).toEqual({});
    expect(readVariants('nope', 3)).toEqual({});
  });
});

describe('switching between Spanish and Portuguese', () => {
  it('keeps each language\'s choice when the other is changed', async () => {
    await setSettings({ pack: 'en-es', variant: 'latam' });
    await setSettings({ pack: 'en-pt' });
    await setSettings({ variant: 'pt' });
    expect((await getSettings()).variant).toBe('pt');
    await setSettings({ pack: 'en-es' });
    expect((await getSettings()).variant).toBe('latam');
    await setSettings({ variant: 'es' });
    await setSettings({ pack: 'en-pt' });
    expect((await getSettings()).variant).toBe('pt');
  });

  it('clears only the language that was cleared', async () => {
    await setSettings({ pack: 'en-es', variant: 'latam' });
    await setSettings({ pack: 'en-pt', variant: 'pt' });
    await setSettings({ variant: undefined });
    expect((await getSettings()).variant).toBeUndefined();
    await setSettings({ pack: 'en-es' });
    expect((await getSettings()).variant).toBe('latam');
  });

  it('refuses a choice the language does not offer', async () => {
    await setSettings({ pack: 'en-pt', variant: 'latam' });
    expect((await getSettings()).variant).toBeUndefined();
  });

  it('keeps the old single key in step with the Spanish choice, for an older version', async () => {
    await setSettings({ pack: 'en-es', variant: 'latam' });
    await setSettings({ pack: 'en-pt', variant: 'pt' });
    expect(data.get('settings')).toMatchObject({ variant: 'latam', variants: { 'en-es': 'latam', 'en-pt': 'pt' } });
    await setSettings({ pack: 'en-es', variant: undefined });
    expect(data.get('settings')).not.toHaveProperty('variant');
    expect(data.get('settings')).toMatchObject({ variants: { 'en-pt': 'pt' } });
  });
});

describe('sync and export carry the per-language choices', () => {
  it('sends both the map and the old Spanish key, and reads either', () => {
    const stored = { ...old, density: 'medium' as const, pack: 'en-pt' as const, variants: { 'en-es': 'latam' as const, 'en-pt': 'pt' as const }, furigana: false };
    expect(toSyncable(stored)).toMatchObject({ variant: 'latam', variants: { 'en-es': 'latam', 'en-pt': 'pt' } });
    const remote = { updatedAt: 5, settings: { ...old, pack: 'en-pt', furigana: false, variant: 'latam', variants: { 'en-pt': 'pt' } } };
    expect(readSyncPayload(remote)?.settings.variants).toEqual({ 'en-es': 'latam', 'en-pt': 'pt' });
    const oldRemote = { updatedAt: 5, settings: { ...old, pack: 'en-es', furigana: false, variant: 'es' } };
    expect(readSyncPayload(oldRemote)?.settings.variants).toEqual({ 'en-es': 'es' });
  });

  it('exports and imports the choices of both languages', async () => {
    await setSettings({ pack: 'en-es', variant: 'latam' });
    await setSettings({ pack: 'en-pt', variant: 'pt' });
    const backup = await exportBackup();
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.settings.variants).toEqual({ 'en-es': 'latam', 'en-pt': 'pt' });
    data.clear();
    await importBackup(parsed, 'replace');
    expect((await getSettings()).variants).toEqual({ 'en-es': 'latam', 'en-pt': 'pt' });
  });

  it('reads an old backup file that has only the single variety', () => {
    const file = { app: 'wordtide', version: 1, settings: { ...old, pack: 'en-es', variant: 'latam' } };
    expect(parseBackup(JSON.stringify(file)).settings.variants).toEqual({ 'en-es': 'latam' });
  });
});
