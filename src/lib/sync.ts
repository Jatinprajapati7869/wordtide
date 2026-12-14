import { readVariants, LEVELS, PACK_IDS, type Level, type PackId, type SavedVariants, type Variant } from './pack-ids';
import { readSchedule, type ReviewMap, type Schedule } from './review';
import { normalizeHost } from './sites';
import type { Stored } from './settings-sync';
import type { Density, Progress, WordState } from './swap';

/** Key in `browser.storage.sync` for settings. Word marks use `p:<pack>` next to it. */
export const SYNC_SETTINGS_KEY = 'settings';

/**
 * The same numbers as `browser.storage.sync.QUOTA_BYTES_PER_ITEM` and `QUOTA_BYTES`.
 * One item may be 8 KB. The whole sync area may be 100 KB.
 */
export const SYNC_QUOTA_BYTES_PER_ITEM = 8192;
export const SYNC_QUOTA_BYTES = 102400;

/** English words are short. A longer string in a remote copy is ignored. */
export const SYNC_MAX_WORD_LENGTH = 64;
const SYNC_MAX_CHUNKS = 32;

const DENSITIES: readonly Density[] = ['low', 'medium', 'high'];
const MAX_SITES = 2000;
const textEncoder = new TextEncoder();

/** Settings that can move between browsers. The sync switch itself is not one of them. */
export interface SyncableSettings {
  enabled: boolean;
  disabledSites: string[];
  density: Density;
  pack: PackId;
  levels: Partial<Record<PackId, Level>>;
  /** Spain or Latin America, the older single choice. Also sent so a browser on an older version still finds it. */
  variant?: Variant;
  /** The regional choice of each language. Absent when none was chosen. */
  variants?: SavedVariants;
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

/** True when this one item fits the per-item limit and, on its own, the total. */
export function withinSyncQuota(
  key: string,
  value: unknown,
  limits: { perItem: number; total: number } = { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: SYNC_QUOTA_BYTES },
): boolean {
  const bytes = syncItemBytes(key, value);
  return bytes <= limits.perItem && bytes <= limits.total;
}

/** True when every item fits 8 KB and the whole map fits 100 KB. */
export function fitsSyncArea(
  items: Record<string, unknown>,
  limits: { perItem: number; total: number } = { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: SYNC_QUOTA_BYTES },
): boolean {
  let total = 0;
  for (const [key, value] of Object.entries(items)) {
    const bytes = syncItemBytes(key, value);
    if (bytes > limits.perItem) return false;
    total += bytes;
    if (total > limits.total) return false;
  }
  return true;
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
  const variants = readVariants(rest.variants, rest.variant);
  if (Object.keys(variants).length) settings.variants = variants;
  if (variants['en-es']) settings.variant = variants['en-es'];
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

  const variants = readVariants(value.variants, value.variant);
  return {
    enabled: value.enabled,
    disabledSites,
    density,
    pack,
    levels,
    furigana: value.furigana === true,
    ...(Object.keys(variants).length ? { variants } : {}),
    ...(variants['en-es'] ? { variant: variants['en-es'] } : {}),
  };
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

/** A mark, or a tombstone for a mark that was taken back. */
export type MarkState = WordState | 'cleared';

export interface MarkRecord {
  word: string;
  state: MarkState;
  at: number;
  /** Where a "still learning" word is in its review schedule. Only a learning word has one. */
  review?: Schedule;
}

export const progressLocalKey = (pack: PackId) => `progress:${pack}`;
export const reviewLocalKey = (pack: PackId) => `review:${pack}`;
export const progressMetaKey = (pack: PackId) => `progressMeta:${pack}`;
export const progressIndexKey = (pack: PackId) => `p:${pack}`;
export const progressChunkKey = (pack: PackId, index: number) => `p:${pack}:${index}`;

export function isProgressSyncKey(key: string): boolean {
  return PACK_IDS.some((id) => key === progressIndexKey(id) || key.startsWith(`${progressIndexKey(id)}:`));
}

export function isPackSyncKey(pack: PackId, key: string): boolean {
  const index = progressIndexKey(pack);
  return key === index || key.startsWith(`${index}:`);
}

function stateCode(state: MarkState): 0 | 1 | 2 {
  switch (state) {
    case 'learning':
      return 0;
    case 'known':
      return 1;
    case 'cleared':
      return 2;
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

function readState(code: unknown): MarkState | null {
  if (code === 0) return 'learning';
  if (code === 1) return 'known';
  if (code === 2) return 'cleared';
  return null;
}

/**
 * Which of two records for the same word to keep. The later stamp wins. Equal stamps keep
 * "still learning" if either side is still learning (with its review schedule, if only one side has one), otherwise a tombstone, otherwise the second.
 */
export function preferMark(first: MarkRecord, second: MarkRecord): MarkRecord {
  if (first.at !== second.at) return first.at > second.at ? first : second;
  if (first.state === second.state) return second.review || !first.review ? second : first;
  if (first.state === 'learning' || second.state === 'learning') {
    const review = first.state === 'learning' ? first.review : second.review;
    return { word: first.word, state: 'learning', at: first.at, ...(review ? { review } : {}) };
  }
  if (second.state === 'cleared') return second;
  if (first.state === 'cleared') return first;
  return second;
}

/** Merge two copies of a language's marks. Records older than `resetAt` are dropped. */
export function mergeMarks(local: MarkRecord[], remote: MarkRecord[], resetAt: number): MarkRecord[] {
  const byWord = new Map<string, MarkRecord>();
  for (const rec of [...remote, ...local]) {
    if (rec.at < resetAt) continue;
    const prev = byWord.get(rec.word);
    byWord.set(rec.word, prev ? preferMark(prev, rec) : rec);
  }
  return [...byWord.values()].sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
}

/** Marks a page can use: known and still learning, not tombstones. */
export function visibleProgress(records: MarkRecord[]): Progress {
  const progress: Record<string, WordState> = {};
  for (const rec of records) {
    if (rec.state === 'cleared') continue;
    progress[rec.word] = rec.state;
  }
  return progress;
}

/** The review schedules of the words a page still shows as learning. */
export function visibleReview(records: MarkRecord[]): ReviewMap {
  const review: Record<string, Schedule> = {};
  for (const rec of records) if (rec.state === 'learning' && rec.review) review[rec.word] = rec.review;
  return review;
}

const HOUR = 60 * 60 * 1000;

type Row = [string, 0 | 1 | 2, number] | [string, 0, number, number, number];

/** A schedule is two more numbers on the row: the box, and the due time in hours after the chunk's base stamp. */
function encodeRow(rec: MarkRecord, b: number): Row {
  const row: [string, 0 | 1 | 2, number] = [rec.word, stateCode(rec.state), rec.at - b];
  if (rec.state !== 'learning' || !rec.review) return row;
  return [rec.word, 0, rec.at - b, rec.review.box, Math.round((rec.review.due - b) / HOUR)];
}

function encodeChunk(records: MarkRecord[]): { b: number; e: Row[] } {
  const b = records.reduce((min, rec) => Math.min(min, rec.at), records[0]?.at ?? 0);
  return { b, e: records.map((rec) => encodeRow(rec, b)) };
}

function decodeChunk(value: unknown): MarkRecord[] | null {
  if (!isRecord(value) || typeof value.b !== 'number' || !Number.isFinite(value.b) || !Array.isArray(value.e)) return null;
  const records: MarkRecord[] = [];
  for (const item of value.e) {
    if (!Array.isArray(item) || item.length < 3) continue;
    const [word, code, delta, box, dueHours] = item;
    if (typeof word !== 'string' || word.length === 0 || word.length > SYNC_MAX_WORD_LENGTH) continue;
    const state = readState(code);
    if (state === null || typeof delta !== 'number' || !Number.isFinite(delta)) continue;
    const review = state === 'learning' && item.length >= 5 ? readSchedule({ box, due: value.b + Number(dueHours) * HOUR }) : null;
    records.push({ word, state, at: value.b + delta, ...(review ? { review } : {}) });
  }
  return records;
}

function readIndex(value: unknown): { n: number; r: number } | null {
  if (!isRecord(value)) return null;
  if (typeof value.n !== 'number' || !Number.isInteger(value.n) || value.n < 0 || value.n > SYNC_MAX_CHUNKS) return null;
  const r = typeof value.r === 'number' && Number.isFinite(value.r) ? value.r : 0;
  return { n: value.n, r };
}

/**
 * Remote marks for one language. Missing keys mean there is nothing yet. A broken index or a
 * missing chunk returns null, so that copy is left alone.
 */
export function readRemotePack(area: Record<string, unknown>, pack: PackId): { records: MarkRecord[]; resetAt: number } | null {
  const raw = area[progressIndexKey(pack)];
  if (raw === undefined) return { records: [], resetAt: 0 };
  const index = readIndex(raw);
  if (!index) return null;
  const records: MarkRecord[] = [];
  for (let i = 0; i < index.n; i++) {
    const chunk = decodeChunk(area[progressChunkKey(pack, i)]);
    if (!chunk) return null;
    records.push(...chunk);
  }
  return { records, resetAt: index.r };
}

/**
 * Packs marks into `p:<pack>` plus `p:<pack>:0`, `p:<pack>:1`, … each under 8 KB. Compact form:
 * a base stamp and `[word, state, delta]` rows. Returns null when even that does not fit.
 */
export function chunkRecords(
  pack: PackId,
  records: MarkRecord[],
  resetAt: number,
  limits: { perItem: number; total: number } = { perItem: SYNC_QUOTA_BYTES_PER_ITEM, total: SYNC_QUOTA_BYTES },
): Record<string, unknown> | null {
  const sorted = [...records].sort((a, b) => (a.word < b.word ? -1 : a.word > b.word ? 1 : 0));
  const chunks: Array<ReturnType<typeof encodeChunk>> = [];
  let current: MarkRecord[] = [];

  const fits = (entries: MarkRecord[], index: number) =>
    syncItemBytes(progressChunkKey(pack, index), encodeChunk(entries)) <= limits.perItem;

  for (const rec of sorted) {
    const trial = [...current, rec];
    if (current.length > 0 && !fits(trial, chunks.length)) {
      chunks.push(encodeChunk(current));
      current = fits([rec], chunks.length) ? [rec] : [];
    } else if (current.length === 0 && !fits(trial, chunks.length)) {
      current = [];
    } else {
      current = trial;
    }
  }
  if (current.length) chunks.push(encodeChunk(current));
  if (chunks.length > SYNC_MAX_CHUNKS) return null;

  const items: Record<string, unknown> = { [progressIndexKey(pack)]: { n: chunks.length, r: resetAt } };
  chunks.forEach((chunk, index) => {
    items[progressChunkKey(pack, index)] = chunk;
  });
  if (!fitsSyncArea(items, limits)) return null;
  return items;
}
