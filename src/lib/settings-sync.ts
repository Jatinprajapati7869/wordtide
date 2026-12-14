import { browser } from 'wxt/browser';
import { readVariants, withVariant, type Level, type PackId, type SavedVariants, type Variant } from './pack-ids';
import { decideSync, fitsSyncArea, nextTimestamp, readSyncLimits, readSyncPayload, SYNC_SETTINGS_KEY, toSyncable, withinSyncQuota, type SyncPayload, type SyncableSettings } from './sync';
import type { Density } from './swap';

/** What the rest of the extension sees. `level` is the level in the current `pack`. */
export interface Settings {
  enabled: boolean;
  /** Hostnames where wordtide stays off. */
  disabledSites: string[];
  level: Level;
  density: Density;
  pack: PackId;
  /** The regional choice of the current `pack`: Spain or Latin America, or Brazil or Portugal. Missing means the word list's own `target`. */
  variant?: Variant;
  /** The regional choice of every language, so choosing in one does not change another. */
  variants: SavedVariants;
  /** Show the reading above a swapped word that has one, such as kana over Japanese. */
  furigana: boolean;
}

/** What is saved. Each pack keeps its own level. `level` is the single level that version 0.1.0 saved for English to Spanish. */
export interface Stored extends Omit<Settings, 'level' | 'variant' | 'variants'> {
  levels: Partial<Record<PackId, Level>>;
  level?: Level;
  variants?: SavedVariants;
  /** Older saves: one regional choice for every language, read as the Spanish one. Kept in step with `variants['en-es']` so an older version still finds it. */
  variant?: Variant;
}

const DEFAULTS: Stored = { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {}, furigana: false };

/** A stored settings object, with anything the caller left out filled from the defaults. */
export function withDefaults(settings: Omit<Stored, 'level'>): Stored {
  return { ...DEFAULTS, ...settings };
}

export async function getStored(): Promise<Stored> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULTS, ...(settings as Partial<Stored> | undefined) };
}

export async function getSettings(): Promise<Settings> {
  const { level: legacy, levels, variant: oldVariant, variants: savedVariants, ...rest } = await getStored();
  const variants = readVariants(savedVariants, oldVariant);
  const variant = variants[rest.pack];
  return { ...rest, variants, ...(variant ? { variant } : {}), level: levels[rest.pack] ?? (rest.pack === 'en-es' ? legacy : undefined) ?? 1 };
}

/**
 * Settings and word-mark writes read, change and write back, so two at once would lose one of them. They run
 * one after another instead. (This covers one page. The popup, the settings page and a tab each have their own
 * queue. The background page has its own queue too, and that is the one that applies a copy arriving from another browser.)
 */
let queue: Promise<unknown> = Promise.resolve();
export function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}

/** Resolves when settings saves already queued on this page have finished. */
export function whenStored(): Promise<void> {
  return queue.then(() => undefined);
}

const SYNC_FLAG = 'syncEnabled';
const UPDATED_AT = 'settingsUpdatedAt';

function syncLimits(): { perItem: number; total: number } {
  return readSyncLimits(browser.storage.sync);
}

async function getSyncArea(): Promise<Record<string, unknown>> {
  return (await browser.storage.sync.get(null)) as Record<string, unknown>;
}

async function canWriteSync(key: string, value: unknown, area?: Record<string, unknown>): Promise<boolean> {
  const limits = syncLimits();
  if (!withinSyncQuota(key, value, limits)) return false;
  const current = area ?? (await getSyncArea());
  return fitsSyncArea({ ...current, [key]: value }, limits);
}

async function syncOn(): Promise<boolean> {
  const stored = await browser.storage.local.get(SYNC_FLAG);
  return stored[SYNC_FLAG] === true;
}

async function localUpdatedAt(): Promise<number> {
  const stored = await browser.storage.local.get(UPDATED_AT);
  const value = stored[UPDATED_AT];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

async function remoteUpdatedAt(area?: Record<string, unknown>): Promise<number> {
  const stored = area ?? (await getSyncArea());
  return readSyncPayload(stored[SYNC_SETTINGS_KEY])?.updatedAt ?? 0;
}

/** Writes the settings to sync storage. The local copy is already saved. Returns false when the copy does not fit or the browser refuses it. */
export async function copySettingsToSync(settings: SyncableSettings, now = Date.now()): Promise<boolean> {
  const area = await getSyncArea();
  const updatedAt = nextTimestamp(now, Math.max(await localUpdatedAt(), await remoteUpdatedAt(area)));
  await browser.storage.local.set({ [UPDATED_AT]: updatedAt });
  const payload: SyncPayload = { updatedAt, settings };
  if (!(await canWriteSync(SYNC_SETTINGS_KEY, payload, area))) return false;
  try {
    await browser.storage.sync.set({ [SYNC_SETTINGS_KEY]: payload });
  } catch {
    return false;
  }
  return true;
}

async function writeBack(updatedAt: number): Promise<void> {
  const payload: SyncPayload = { updatedAt, settings: toSyncable(await getStored()) };
  if (!(await canWriteSync(SYNC_SETTINGS_KEY, payload))) return;
  try {
    await browser.storage.sync.set({ [SYNC_SETTINGS_KEY]: payload });
  } catch {
    // The local settings stay. The next save tries again.
  }
}

/** The settings object written locally when another browser's copy wins. */
function syncedSettings(settings: SyncableSettings): Stored {
  const stored: Stored = {
    enabled: settings.enabled,
    disabledSites: settings.disabledSites,
    density: settings.density,
    pack: settings.pack,
    levels: settings.levels,
    furigana: settings.furigana,
  };
  if (settings.variants && Object.keys(settings.variants).length) stored.variants = settings.variants;
  if (settings.variant) stored.variant = settings.variant;
  return stored;
}

/** Applies a sync value, or puts this browser's newer settings back. Does nothing while sync is off. */
async function reconcile(remote: unknown): Promise<void> {
  if (!(await syncOn())) return;
  const updatedAt = await localUpdatedAt();
  const decision = decideSync(updatedAt, remote, syncLimits());
  switch (decision.kind) {
    case 'take-remote':
      await browser.storage.local.set({
        settings: syncedSettings(decision.payload.settings),
        [UPDATED_AT]: decision.payload.updatedAt,
      });
      return;
    case 'keep-local':
      if (!decision.push) return;
      if (updatedAt === 0) await copySettingsToSync(toSyncable(await getStored()));
      else await writeBack(updatedAt);
      return;
    case 'ignore':
      return;
    default: {
      const unreachable: never = decision;
      return unreachable;
    }
  }
}

/** True when this browser copies settings through the browser's own sync. Off unless the person turns it on. */
export function getSyncEnabled(): Promise<boolean> {
  return syncOn();
}

/**
 * Turns sync on or off for this browser only. Turning it on copies the current settings up, even when
 * another browser saved more recently, so this browser's settings are the ones that travel. Nothing is
 * written to sync storage while it is off, and turning it off leaves the copy already there alone.
 */
export function setSyncEnabled(on: boolean, now = Date.now()): Promise<{ on: boolean; synced: boolean }> {
  return inOrder(async () => {
    if (!on) {
      await browser.storage.local.set({ [SYNC_FLAG]: false });
      return { on: false, synced: false };
    }
    const settings = toSyncable(await getStored());
    const area = await getSyncArea();
    const updatedAt = nextTimestamp(now, Math.max(await localUpdatedAt(), await remoteUpdatedAt(area)));
    const payload: SyncPayload = { updatedAt, settings };
    if (!(await canWriteSync(SYNC_SETTINGS_KEY, payload, area))) return { on: false, synced: false };
    await browser.storage.local.set({ [SYNC_FLAG]: true, [UPDATED_AT]: updatedAt });
    try {
      await browser.storage.sync.set({ [SYNC_SETTINGS_KEY]: payload });
    } catch {
      await browser.storage.local.set({ [SYNC_FLAG]: false });
      return { on: false, synced: false };
    }
    return { on: true, synced: true };
  });
}

let watching = false;

/**
 * Applies settings saved on another browser. Call this once, from the background page, so every open
 * page is not writing at the same time. Pages already watch `storage.local`, so they update without a reload.
 */
export function watchSettingsSync(): void {
  if (watching) return;
  watching = true;
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    const change = changes[SYNC_SETTINGS_KEY];
    if (!change) return;
    void inOrder(() => reconcile(change.newValue));
  });
}

/** Pulls a copy that arrived while this background page was not running. */
export function catchUpSettingsSync(): Promise<void> {
  return inOrder(async () => {
    if (!(await syncOn())) return;
    const stored = await browser.storage.sync.get(SYNC_SETTINGS_KEY);
    await reconcile(stored[SYNC_SETTINGS_KEY]);
  });
}

export async function writeSettings(patch: Partial<Settings>): Promise<Settings> {
  const { level, variant, ...rest } = patch;
  const stored = await getStored();
  const pack = rest.pack ?? stored.pack;
  const next: Stored = { ...stored, ...rest };
  if (level !== undefined) next.levels = { ...stored.levels, [pack]: level };
  // A variety belongs to the language shown when it was picked. A cleared or unknown one is left unset,
  // so the word list keeps its current targets.
  if ('variant' in patch) {
    const variants = withVariant(readVariants(stored.variants, stored.variant), pack, variant);
    if (Object.keys(variants).length) next.variants = variants;
    else delete next.variants;
    if (variants['en-es']) next.variant = variants['en-es'];
    else delete next.variant;
  }
  await browser.storage.local.set({ settings: next });
  if (await syncOn()) await copySettingsToSync(toSyncable(next));
  return getSettings();
}

export function setSettings(patch: Partial<Settings>): Promise<Settings> {
  return inOrder(() => writeSettings(patch));
}

/** For a change that depends on what is saved now, such as adding one site to the list. `change` sees the latest settings. */
export function updateSettings(change: (current: Settings) => Partial<Settings>): Promise<Settings> {
  return inOrder(async () => writeSettings(change(await getSettings())));
}

/** Turns swaps off when they are on, and on when they are off. Same write as the popup's On checkbox, so a synced copy follows. */
export function toggleEnabled(): Promise<Settings> {
  return updateSettings((current) => ({ enabled: !current.enabled }));
}
