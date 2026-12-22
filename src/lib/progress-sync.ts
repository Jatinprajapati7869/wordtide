import { browser } from 'wxt/browser';
import { PACK_IDS, type PackId } from './pack-ids';
import { getSyncEnabled, inOrder } from './settings-sync';
import {
  chunkRecords,
  fitsSyncArea,
  isPackSyncKey,
  isProgressSyncKey,
  mergeMarks,
  nextTimestamp,
  progressLocalKey,
  progressMetaKey,
  readRemotePack,
  readSyncLimits,
  reviewLocalKey,
  visibleProgress,
  visibleReview,
  type MarkRecord,
  type MarkState,
} from './sync';
import { readSchedule, sameReview, type ReviewMap, type Schedule } from './review';
import type { Progress, WordState } from './swap';

const MARKS_FLAG = 'syncMarksEnabled';

export type MarkChange =
  | { kind: 'set'; word: string; state: WordState }
  | { kind: 'clear'; word: string }
  | { kind: 'reset' };

interface StoredMeta {
  resetAt: number;
  words: Record<string, { state: MarkState; at: number }>;
}

const EMPTY_META: StoredMeta = { resetAt: 0, words: {} };
/** Stamps further ahead than this are treated as a bad clock, not as a later save. */
const STAMP_AHEAD_LIMIT = 24 * 60 * 60 * 1000;

function syncLimits(): { perItem: number; total: number } {
  return readSyncLimits(browser.storage.sync);
}

async function getSyncArea(): Promise<Record<string, unknown>> {
  return (await browser.storage.sync.get(null)) as Record<string, unknown>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readMeta(value: unknown): StoredMeta {
  if (!isRecord(value)) return { ...EMPTY_META, words: {} };
  const resetAt = typeof value.resetAt === 'number' && Number.isFinite(value.resetAt) ? value.resetAt : 0;
  const raw = isRecord(value.words) ? value.words : {};
  const words: StoredMeta['words'] = {};
  for (const [word, rec] of Object.entries(raw)) {
    if (!isRecord(rec) || typeof rec.at !== 'number' || !Number.isFinite(rec.at)) continue;
    if (rec.state === 'learning' || rec.state === 'known' || rec.state === 'cleared') {
      words[word] = { state: rec.state, at: rec.at };
    }
  }
  return { resetAt, words };
}

function metaFromRecords(records: MarkRecord[], resetAt: number): StoredMeta {
  const words: StoredMeta['words'] = {};
  for (const rec of records) words[rec.word] = { state: rec.state, at: rec.at };
  return { resetAt, words };
}

/** True when `at` is a real stamp that is not more than a day ahead of `now`. */
function usableStamp(at: number, now: number): boolean {
  return Number.isFinite(at) && at <= now + STAMP_AHEAD_LIMIT;
}

/**
 * A stamp later than `now` and later than every local or remote mark for this language, ignoring
 * stamps more than a day ahead of `now` so a bad clock cannot push later saves into the far future.
 */
function stampAfterExisting(now: number, meta: StoredMeta, remote: { records: MarkRecord[]; resetAt: number } | null): number {
  let latest = 0;
  const consider = (at: number) => {
    if (usableStamp(at, now)) latest = Math.max(latest, at);
  };
  consider(meta.resetAt);
  consider(remote?.resetAt ?? 0);
  for (const rec of Object.values(meta.words)) consider(rec.at);
  for (const rec of remote?.records ?? []) consider(rec.at);
  return nextTimestamp(now, latest);
}

async function getMeta(pack: PackId): Promise<StoredMeta> {
  const key = progressMetaKey(pack);
  const stored = await browser.storage.local.get(key);
  return readMeta(stored[key]);
}

/** Marks stored for this language in `storage.local`. The background badge reads this so it does not load `store.ts` or the word lists. */
export async function localProgress(pack: PackId): Promise<Progress> {
  const key = progressLocalKey(pack);
  const stored = await browser.storage.local.get(key);
  return (stored[key] as Progress | undefined) ?? {};
}

/** Review schedules stored for this language in `storage.local`. Same reason as `localProgress`. */
export async function localReview(pack: PackId): Promise<ReviewMap> {
  const key = reviewLocalKey(pack);
  const stored = await browser.storage.local.get(key);
  const raw = stored[key];
  if (typeof raw !== 'object' || raw === null) return {};
  const review: Record<string, Schedule> = {};
  for (const [word, value] of Object.entries(raw)) {
    const schedule = readSchedule(value);
    if (schedule) review[word] = schedule;
  }
  return review;
}

function recordsFromLocal(progress: Progress, meta: StoredMeta, review: ReviewMap, now: number): MarkRecord[] {
  const records: MarkRecord[] = [];
  const seen = new Set<string>();
  for (const [word, state] of Object.entries(progress)) {
    seen.add(word);
    const prev = meta.words[word];
    const schedule = state === 'learning' ? review[word] : undefined;
    records.push({ word, state, at: prev && prev.state === state ? prev.at : now, ...(schedule ? { review: schedule } : {}) });
  }
  for (const [word, rec] of Object.entries(meta.words)) {
    if (seen.has(word) || rec.state !== 'cleared') continue;
    records.push({ word, state: 'cleared', at: rec.at });
  }
  return records;
}

function sameProgress(left: Progress, right: Progress): boolean {
  const words = Object.keys(left);
  return words.length === Object.keys(right).length && words.every((word) => left[word] === right[word]);
}

function sameMeta(left: StoredMeta, right: StoredMeta): boolean {
  if (left.resetAt !== right.resetAt) return false;
  const words = Object.keys(left.words);
  if (words.length !== Object.keys(right.words).length) return false;
  return words.every((word) => {
    const a = left.words[word];
    const b = right.words[word];
    return a !== undefined && b !== undefined && a.state === b.state && a.at === b.at;
  });
}

async function marksSyncOn(): Promise<boolean> {
  if (!(await getSyncEnabled())) return false;
  const stored = await browser.storage.local.get(MARKS_FLAG);
  return stored[MARKS_FLAG] === true;
}

async function applyChangeToMeta(
  pack: PackId,
  change: Extract<MarkChange, { kind: 'set' | 'clear' }>,
  at: number,
  existingMeta?: StoredMeta,
): Promise<void> {
  const meta = existingMeta ?? (await getMeta(pack));
  switch (change.kind) {
    case 'set':
      meta.words[change.word] = { state: change.state, at };
      break;
    case 'clear':
      meta.words[change.word] = { state: 'cleared', at };
      break;
    default: {
      const unreachable: never = change;
      return unreachable;
    }
  }
  await browser.storage.local.set({ [progressMetaKey(pack)]: meta });
}

/**
 * `again` names words whose review schedule changed without their mark changing, so they get a new stamp too.
 * When `beatExisting` is set, that stamp is later than any copy already in sync, so a backup import keeps the file.
 */
async function stampLocalMarks(now: number, again: Partial<Record<PackId, string[]>> = {}, beatExisting = false): Promise<void> {
  const area = beatExisting ? await getSyncArea() : null;
  const writes: Record<string, StoredMeta> = {};
  for (const pack of PACK_IDS) {
    const progress = await localProgress(pack);
    const meta = await getMeta(pack);
    const at = beatExisting ? stampAfterExisting(now, meta, readRemotePack(area ?? {}, pack)) : now;
    const words: StoredMeta['words'] = { ...meta.words };
    for (const [word, state] of Object.entries(progress)) {
      const prev = words[word];
      if (!prev || prev.state !== state || again[pack]?.includes(word)) words[word] = { state, at };
    }
    writes[progressMetaKey(pack)] = { resetAt: meta.resetAt, words };
  }
  await browser.storage.local.set(writes);
}

/**
 * Merge this browser's marks with the copy in sync storage, write the result locally, and push it
 * if it fits. Returns false when the copy does not fit; local marks stay.
 */
async function writeAllProgress(now = Date.now()): Promise<boolean> {
  const limits = syncLimits();
  const area = await getSyncArea();
  const planned: Record<string, unknown> = { ...area };
  const localWrites: Record<string, unknown> = {};
  let encodedAny = false;
  let quotaFailed = false;

  for (const pack of PACK_IDS) {
    const remote = readRemotePack(area, pack);
    if (remote === null) continue;
    const progress = await localProgress(pack);
    const meta = await getMeta(pack);
    const review = await localReview(pack);
    // Same clamp as stampAfterExisting: a far-future reset from a bad clock must not drop a newer save.
    const resetAt = Math.max(
      usableStamp(meta.resetAt, now) ? meta.resetAt : 0,
      usableStamp(remote.resetAt, now) ? remote.resetAt : 0,
    );
    const merged = mergeMarks(recordsFromLocal(progress, meta, review, now), remote.records, resetAt);
    const visible = visibleProgress(merged);
    const nextMeta = metaFromRecords(merged, resetAt);
    if (!sameProgress(visible, progress)) localWrites[progressLocalKey(pack)] = visible;
    const nextReview = visibleReview(merged);
    if (!sameReview(nextReview, review)) localWrites[reviewLocalKey(pack)] = nextReview;
    if (!sameMeta(nextMeta, meta)) localWrites[progressMetaKey(pack)] = nextMeta;

    if (merged.length === 0 && resetAt === 0) {
      for (const key of Object.keys(planned)) {
        if (isPackSyncKey(pack, key)) delete planned[key];
      }
      encodedAny = true;
      continue;
    }

    const encoded = chunkRecords(pack, merged, resetAt, limits);
    if (encoded === null) {
      quotaFailed = true;
      continue;
    }
    encodedAny = true;
    for (const key of Object.keys(planned)) {
      if (isPackSyncKey(pack, key)) delete planned[key];
    }
    Object.assign(planned, encoded);
  }

  if (Object.keys(localWrites).length) await browser.storage.local.set(localWrites);
  if (quotaFailed) return false;
  if (!encodedAny) return true;
  if (!fitsSyncArea(planned, limits)) return false;

  const toSet: Record<string, unknown> = {};
  const toRemove: string[] = [];
  for (const key of new Set([...Object.keys(area), ...Object.keys(planned)])) {
    if (!isProgressSyncKey(key)) continue;
    if (!(key in planned)) toRemove.push(key);
    else if (JSON.stringify(planned[key]) !== JSON.stringify(area[key])) toSet[key] = planned[key];
  }

  try {
    if (Object.keys(toSet).length) await browser.storage.sync.set(toSet);
    if (toRemove.length) await browser.storage.sync.remove(toRemove);
  } catch {
    return false;
  }
  return true;
}

/** True when the word-mark switch is on. Marks still only copy while settings sync is on too. */
export async function getSyncMarksEnabled(): Promise<boolean> {
  const stored = await browser.storage.local.get(MARKS_FLAG);
  return stored[MARKS_FLAG] === true;
}

/**
 * Turns word-mark sync on or off. Settings sync must already be on. Turning it on copies the
 * current marks up and merges them with whatever the other browsers already stored. Nothing is
 * written while it is off, and turning it off leaves the copy already there.
 */
export function setSyncMarksEnabled(on: boolean, now = Date.now()): Promise<{ on: boolean; synced: boolean }> {
  return inOrder(async () => {
    if (!on) {
      await browser.storage.local.set({ [MARKS_FLAG]: false });
      return { on: false, synced: false };
    }
    if (!(await getSyncEnabled())) return { on: false, synced: false };
    await stampLocalMarks(now);
    await browser.storage.local.set({ [MARKS_FLAG]: true });
    const synced = await writeAllProgress(now);
    return { on: true, synced };
  });
}

/** Update meta for a local change and push, while mark sync is on. Caller must already be in the write queue. */
export async function rememberPackMarks(pack: PackId, change: MarkChange, now = Date.now()): Promise<boolean> {
  if (!(await marksSyncOn())) return false;
  const meta = await getMeta(pack);
  const remote = readRemotePack(await getSyncArea(), pack);
  const at = stampAfterExisting(now, meta, remote);
  if (change.kind === 'reset') {
    await browser.storage.local.set({ [progressMetaKey(pack)]: { resetAt: at, words: {} } });
    return writeAllProgress(now);
  }
  await applyChangeToMeta(pack, change, at, meta);
  return writeAllProgress(now);
}

/**
 * After a backup import, stamp every language later than any copy already in sync, and forget
 * remote marks the file did not hold. A later stamp on another browser must not replace the file.
 * Caller must already be in the write queue.
 */
export async function replaceAllPackMarks(progress: Partial<Record<PackId, Progress>>, now = Date.now()): Promise<boolean> {
  if (!(await marksSyncOn())) return false;
  const area = await getSyncArea();
  const writes: Record<string, StoredMeta> = {};
  for (const pack of PACK_IDS) {
    const at = stampAfterExisting(now, await getMeta(pack), readRemotePack(area, pack));
    const words: StoredMeta['words'] = {};
    for (const [word, state] of Object.entries(progress[pack] ?? {})) words[word] = { state, at };
    writes[progressMetaKey(pack)] = { resetAt: at, words };
  }
  await browser.storage.local.set(writes);
  return writeAllProgress(now);
}

/**
 * After a merge import, stamp added or changed marks later than any copy already in sync, so the
 * file wins on a word both marked, without dropping marks this browser already had. Local progress
 * is already saved. Caller must already be in the write queue.
 */
export async function mergeAllPackMarks(now = Date.now(), again: Partial<Record<PackId, string[]>> = {}): Promise<boolean> {
  if (!(await marksSyncOn())) return false;
  await stampLocalMarks(now, again, true);
  return writeAllProgress(now);
}

let watching = false;

/** Applies word marks saved on another browser. Call once, from the background page. */
export function watchProgressSync(): void {
  if (watching) return;
  watching = true;
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (!Object.keys(changes).some(isProgressSyncKey)) return;
    void inOrder(async () => {
      if (!(await marksSyncOn())) return;
      await writeAllProgress();
    });
  });
}

/** Pulls marks that arrived while this background page was not running. */
export function catchUpProgressSync(): Promise<void> {
  return inOrder(async () => {
    if (!(await marksSyncOn())) return;
    await writeAllProgress();
  });
}

/** Pushes marks after settings sync is turned on, if mark sync is already on. */
export function pushProgressIfEnabled(now = Date.now()): Promise<boolean> {
  return inOrder(async () => {
    if (!(await marksSyncOn())) return false;
    return writeAllProgress(now);
  });
}
