import { isSpanishVariant, LEVELS, PACK_IDS, type Level, type PackId, type SpanishVariant } from './pack-ids';
import { normalizeHost } from './sites';
import type { Stored } from './settings-sync';
import type { Density } from './swap';

/** Key in `browser.storage.sync`. One object, settings only. Word marks are not stored here. */
export const SYNC_SETTINGS_KEY = 'settings';

/**
 * The same numbers as `browser.storage.sync.QUOTA_BYTES_PER_ITEM` and `QUOTA_BYTES`.
 * One item may be 8 KB. The whole sync area may be 100 KB.
 */
export const SYNC_QUOTA_BYTES_PER_ITEM = 8192;
export const SYNC_QUOTA_BYTES = 102400;

const DENSITIES: readonly Density[] = ['low', 'medium', 'high'];
const MAX_SITES = 2000;
const textEncoder = new TextEncoder();

/** Settings that can move between browsers. The sync switch itself is not one of them, and neither are word marks. */
export interface SyncableSettings {
  enabled: boolean;
  disabledSites: string[];
  density: Density;
  pack: PackId;
  levels: Partial<Record<PackId, Level>>;
  /** Spain or Latin America. Absent keeps the list's own words. */
  variant?: SpanishVariant;
  furigana: boolean;
}

export interface SyncPayload {
  /** Later stamp wins. A tie leaves this browser as it is. */
  updatedAt: number;
  settings: SyncableSettings;
}

/**
 * What to do with a value found in `storage.sync`.
 * `push` means that value is missing or older than this browser, so the local settings should be written back.
 */
export type SyncDecision =
  | { kind: 'take-remote'; payload: SyncPayload }
  | { kind: 'keep-local'; push: boolean }
  | { kind: 'ignore' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Bytes the quota counts: UTF-8 size of the key, plus UTF-8 size of `JSON.stringify` of the value. */
export function syncItemBytes(key: string, value: unknown): number {
  const json = JSON.stringify(value);
  const valueBytes = json === undefined ? 0 : textEncoder.encode(json).length;
  return textEncoder.encode(key).length + valueBytes;
}

/** A positive finite quota, or null when the browser did not expose one. */
function positiveQuota(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * The limits `storage.sync` actually has. Firefox currently leaves `QUOTA_BYTES` and
 * `QUOTA_BYTES_PER_ITEM` undefined (bug 2088316), so fall back to the documented 8 KB / 100 KB.
 */
export function readSyncLimits(sync: { QUOTA_BYTES?: unknown; QUOTA_BYTES_PER_ITEM?: unknown }): {
  perItem: number;
  total: number;
} {
  return {
    perItem: positiveQuota(sync.QUOTA_BYTES_PER_ITEM) ?? SYNC_QUOTA_BYTES_PER_ITEM,
    total: positiveQuota(sync.QUOTA_BYTES) ?? SYNC_QUOTA_BYTES,
  };
}

/**
 * True when this item fits both limits. A single settings key is the whole sync area today, so its
 * size is the total as well. Marks would add more keys, and those would have to be counted in.
 */
export function withinSyncQuota(
  key: string,
  value: unknown,
  limits: { perItem: number; total: number } = { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: SYNC_QUOTA_BYTES },
): boolean {
  const bytes = syncItemBytes(key, value);
  return bytes <= limits.perItem && bytes <= limits.total;
}

/**
 * A stamp later than `previous`. Uses `now` when the clock is already ahead, otherwise one past
 * `previous`, so a browser whose clock is behind still wins when it is the one that just saved.
 */
export function nextTimestamp(now: number, previous: number): number {
  return now > previous ? now : previous + 1;
}

/** The saved settings, with the single level from version 0.1.0 folded into English to Spanish. */
export function toSyncable(stored: Stored): SyncableSettings {
  const { level, ...rest } = stored;
  const settings: SyncableSettings = {
    enabled: rest.enabled,
    disabledSites: [...rest.disabledSites],
    density: rest.density,
    pack: rest.pack,
    levels: { ...rest.levels },
    furigana: rest.furigana === true,
  };
  if (isSpanishVariant(rest.variant)) settings.variant = rest.variant;
  if (level !== undefined && settings.levels['en-es'] === undefined) settings.levels = { ...settings.levels, 'en-es': level };
  return settings;
}

/** A sync value this version understands, or null when it should be left alone. */
export function readSyncPayload(value: unknown): SyncPayload | null {
  if (!isRecord(value)) return null;
  const { updatedAt } = value;
  if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) return null;
  const settings = readSettings(value.settings);
  if (!settings) return null;
  return { updatedAt, settings };
}

function readSettings(value: unknown): SyncableSettings | null {
  if (!isRecord(value) || typeof value.enabled !== 'boolean') return null;
  const pack = PACK_IDS.find((id) => id === value.pack);
  const density = DENSITIES.find((item) => item === value.density);
  if (!pack || !density || !Array.isArray(value.disabledSites)) return null;

  const disabledSites: string[] = [];
  for (const site of value.disabledSites.slice(0, MAX_SITES)) {
    if (typeof site !== 'string') continue;
    const host = normalizeHost(site);
    if (host !== null && !disabledSites.includes(host)) disabledSites.push(host);
  }

  const rawLevels = isRecord(value.levels) ? value.levels : {};
  const levels: Partial<Record<PackId, Level>> = {};
  for (const id of PACK_IDS) {
    const level = LEVELS.find((item) => item === rawLevels[id]);
    if (level !== undefined) levels[id] = level;
  }

  const variant = isSpanishVariant(value.variant) ? value.variant : undefined;
  return { enabled: value.enabled, disabledSites, density, pack, levels, furigana: value.furigana === true, ...(variant ? { variant } : {}) };
}

/**
 * Last save wins, for the whole settings object. The save stamps itself later than the copy it read,
 * so the greater `updatedAt` is the later save. Equal stamps keep the local copy and do not write again.
 * A value over the sync quota, or one this version cannot read, is ignored.
 */
export function decideSync(
  localUpdatedAt: number,
  remote: unknown,
  limits?: { perItem: number; total: number },
): SyncDecision {
  if (remote === undefined || remote === null) return { kind: 'keep-local', push: true };
  if (!withinSyncQuota(SYNC_SETTINGS_KEY, remote, limits)) return { kind: 'ignore' };
  const payload = readSyncPayload(remote);
  if (!payload) return { kind: 'ignore' };
  if (payload.updatedAt > localUpdatedAt) return { kind: 'take-remote', payload };
  return { kind: 'keep-local', push: payload.updatedAt < localUpdatedAt };
}
