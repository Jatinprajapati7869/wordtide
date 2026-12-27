import { browser } from 'wxt/browser';
import { activityLocalKey, clearActivity, forgetKnown, getActivity, recordKnown, recordReview, sameActivity, type Activity } from './activity';
import { createBackup, mergeActivity, mergeProgress, type Backup } from './backup';
import { PACKS, type PackId } from './pack';
import { packKeysStorageKey } from './pack-keys';
import {
  catchUpProgressSync,
  getSyncMarksEnabled,
  mergeAllPackMarks,
  pushProgressIfEnabled,
  rememberPackMarks,
  replaceAllPackMarks,
  setSyncMarksEnabled,
  watchProgressSync,
} from './progress-sync';
import { copySettingsToSync, getSettings as readSettings, getStored, getSyncEnabled, inOrder, setSyncEnabled as writeSyncEnabled, withDefaults, writeSettings, type Settings, type Stored } from './settings-sync';
import { grade, pruneReview, readReviewDirection, readSchedule, sameReview, type Outcome, type ReviewDirection, type ReviewMap, type Schedule } from './review';
import { progressLocalKey, reviewLocalKey, toSyncable } from './sync';
import { nextLevel, type Progress, type WordState } from './swap';

export type { ReviewDirection } from './review';
export type { Settings, Stored } from './settings-sync';
export {
  catchUpSettingsSync,
  getSyncEnabled,
  setSettings,
  toggleEnabled,
  updateSettings,
  watchSettingsSync,
  whenStored,
} from './settings-sync';
export { catchUpProgressSync, getSyncMarksEnabled, setSyncMarksEnabled, watchProgressSync };

const progressKey = progressLocalKey;

function packKeysStamp(list: string[]): string {
  let hash = 0x811c9dc5;
  for (const word of list) {
    for (let i = 0; i < word.length; i++) {
      hash = Math.imul(hash ^ word.charCodeAt(i), 0x01000193);
    }
    // Feed a NUL separator so word boundary shifts change the hash.
    hash = Math.imul(hash, 0x01000193);
  }
  return `${list.length}:${(hash >>> 0).toString(36)}`;
}

/**
 * Writes this pack's English sources so the toolbar badge can skip words that left the list, without
 * loading PACKS in the background. No-op when storage already has the same stamp. The stamp hashes
 * the pack's own list (not keys read back from storage), so storage key order cannot loop the write.
 * Its `count:hash` shape never matches the older `count:first:last` stamp, so old stamps rewrite once.
 */
async function cachePackKeys(pack: PackId): Promise<void> {
  const key = packKeysStorageKey(pack);
  const stampKey = `${key}#`;
  const list = [...PACKS[pack].entries.keys()];
  const stamp = packKeysStamp(list);
  const stored = await browser.storage.local.get(stampKey);
  if (stored[stampKey] === stamp) return;
  const keys: Record<string, 1> = {};
  for (const word of list) keys[word] = 1;
  await browser.storage.local.set({ [key]: keys, [stampKey]: stamp });
}

/** Settings plus a copy of the current pack's English sources for the toolbar badge. */
export async function getSettings(): Promise<Settings> {
  const settings = await readSettings();
  await cachePackKeys(settings.pack);
  return settings;
}

export function setSyncEnabled(on: boolean, now = Date.now()): Promise<{ on: boolean; synced: boolean }> {
  return writeSyncEnabled(on, now).then(async (result) => {
    if (result.on) await pushProgressIfEnabled(now);
    return result;
  });
}

export async function getProgress(pack: PackId): Promise<Progress> {
  const key = progressKey(pack);
  const stored = await browser.storage.local.get(key);
  return (stored[key] as Progress | undefined) ?? {};
}

/** Local-only: which side of a review card is shown first. Not synced and not in backups, so the settings page can stay as it is. */
const REVIEW_DIRECTION_KEY = 'reviewDirection';

export async function getReviewDirection(): Promise<ReviewDirection> {
  const stored = await browser.storage.local.get(REVIEW_DIRECTION_KEY);
  return readReviewDirection(stored[REVIEW_DIRECTION_KEY]);
}

export function setReviewDirection(direction: ReviewDirection): Promise<void> {
  return browser.storage.local.set({ [REVIEW_DIRECTION_KEY]: direction });
}

export async function getReview(pack: PackId): Promise<ReviewMap> {
  const key = reviewLocalKey(pack);
  const raw = (await browser.storage.local.get(key))[key];
  if (typeof raw !== 'object' || raw === null) return {};
  const review: Record<string, Schedule> = {};
  for (const [word, value] of Object.entries(raw)) {
    const schedule = readSchedule(value);
    if (schedule) review[word] = schedule;
  }
  return review;
}

/** Writes the mark and moves the level up when the marks say it is too easy. A word that is known has no review schedule. */
async function writeMark(pack: PackId, source: string, state: WordState, now = Date.now()): Promise<void> {
  const progress = { ...(await getProgress(pack)), [source]: state };
  await browser.storage.local.set({ [progressKey(pack)]: progress });
  if (state === 'known') {
    const { [source]: _scheduled, ...review } = await getReview(pack);
    await browser.storage.local.set({ [reviewLocalKey(pack)]: review });
    await recordKnown(pack, source, new Date(now));
  }
  await rememberPackMarks(pack, { kind: 'set', word: source, state }, now);
  const settings = await getSettings();
  // The level in the settings belongs to the language that is on, so a mark in another one waits for its next mark.
  if (settings.pack !== pack) return;
  const level = nextLevel(settings.level, PACKS[pack], progress);
  if (level !== settings.level) await writeSettings({ level });
}

/** Records a mark. Marking a word known ends its review schedule; marking it learning again keeps the schedule. */
export function markWord(source: string, state: WordState): Promise<void> {
  return inOrder(async () => writeMark((await getSettings()).pack, source, state));
}

/**
 * Records one review of a word that is marked as learning. The schedule moves as `grade` says. A word that
 * passes the top box becomes known the way a click on "I know it" does, so the level can go up with it.
 */
export function reviewWord(pack: PackId, source: string, gotIt: boolean, now = Date.now()): Promise<Outcome['kind'] | undefined> {
  return inOrder(async () => {
    if ((await getProgress(pack))[source] !== 'learning') return undefined;
    const review = await getReview(pack);
    const outcome = grade(review[source], gotIt, now);
    if (outcome.kind === 'graduate') {
      await writeMark(pack, source, 'known', now);
      return 'graduate';
    }
    await browser.storage.local.set({ [reviewLocalKey(pack)]: { ...review, [source]: outcome.schedule } });
    await recordReview(pack, new Date(now));
    await rememberPackMarks(pack, { kind: 'set', word: source, state: 'learning' }, now);
    return 'schedule';
  });
}

/** Takes a mark back, so the word can show up again. Does not change your level. */
export function clearWord(pack: PackId, source: string): Promise<void> {
  return inOrder(async () => {
    const { [source]: _removed, ...rest } = await getProgress(pack);
    const { [source]: _scheduled, ...review } = await getReview(pack);
    await browser.storage.local.set({ [progressKey(pack)]: rest, [reviewLocalKey(pack)]: review });
    await forgetKnown(pack, source);
    await rememberPackMarks(pack, { kind: 'clear', word: source });
  });
}

/** Forgets every mark for one language. Settings stay. */
export function resetProgress(pack: PackId): Promise<void> {
  return inOrder(async () => {
    await browser.storage.local.remove(progressKey(pack));
    await browser.storage.local.remove(reviewLocalKey(pack));
    await clearActivity(pack);
    await rememberPackMarks(pack, { kind: 'reset' });
  });
}

/**
 * True when a storage change means a page should swap again: the settings changed, or the marks of `pack`
 * are not the ones the page already shows. A mark made on the page itself is already shown, so it does not count.
 */
export function changesAffectPage(changes: Record<string, { newValue?: unknown } | undefined>, pack: PackId, shown: Progress): boolean {
  if ('settings' in changes) return true;
  const change = changes[progressKey(pack)];
  if (!change) return false;
  const now = (change.newValue as Progress | undefined) ?? {};
  const words = Object.keys(now);
  return words.length !== Object.keys(shown).length || words.some((word) => shown[word] !== now[word]);
}

export async function exportBackup(): Promise<Backup> {
  const { level: legacy, ...settings } = await getStored();
  // A level saved by version 0.1.0 still counts for English to Spanish, so it goes into the file as that language's level.
  if (legacy !== undefined && settings.levels['en-es'] === undefined) settings.levels = { ...settings.levels, 'en-es': legacy };
  const ids = Object.keys(PACKS) as PackId[];
  const progress = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await getProgress(id)] as const)));
  const review = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, pruneReview(await getReview(id), progress[id] ?? {})] as const)));
  const activity = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await getActivity(id)] as const)));
  return createBackup(settings, progress, new Date(), review, activity);
}

export type BackupImportMode = 'replace' | 'merge';

/**
 * `replace` writes the backup's settings, marks, review schedules and activity of every language. A language the backup does not mention ends up with none of them.
 * `merge` adds the backup's marks to the ones already here (the file wins on a word both marked), combines activity days and streaks, and leaves settings as they are.
 */
export function importBackup(backup: Backup, mode: BackupImportMode = 'replace'): Promise<void> {
  return inOrder(async () => {
    switch (mode) {
      case 'replace': {
        const settings: Stored = withDefaults(backup.settings);
        const writes: Record<string, unknown> = { settings };
        for (const id of Object.keys(PACKS) as PackId[]) {
          writes[progressKey(id)] = backup.progress[id] ?? {};
          writes[reviewLocalKey(id)] = backup.review?.[id] ?? {};
          writes[activityLocalKey(id)] = backup.activity?.[id] ?? { days: {} };
        }
        await browser.storage.local.set(writes);
        if (await getSyncEnabled()) await copySettingsToSync(toSyncable(settings));
        await replaceAllPackMarks(backup.progress);
        return;
      }
      case 'merge': {
        const ids = Object.keys(PACKS) as PackId[];
        const current: Partial<Record<PackId, Progress>> = {};
        const currentReview: Partial<Record<PackId, ReviewMap>> = {};
        const currentActivity: Partial<Record<PackId, Activity>> = {};
        for (const id of ids) {
          current[id] = await getProgress(id);
          currentReview[id] = await getReview(id);
          currentActivity[id] = await getActivity(id);
        }
        const merged = mergeProgress(current, backup.progress);
        const writes: Record<string, unknown> = {};
        const again: Partial<Record<PackId, string[]>> = {};
        for (const id of ids) {
          const next = merged[id] ?? {};
          const prev = current[id] ?? {};
          const words = Object.keys(next);
          if (!(words.length === Object.keys(prev).length && words.every((word) => next[word] === prev[word]))) writes[progressKey(id)] = next;
          // The file wins on a word both have, so its schedule replaces ours, and a word the file made known has none.
          const review = pruneReview({ ...currentReview[id], ...backup.review?.[id] }, next);
          const incomingActivity = backup.activity?.[id];
          if (incomingActivity) {
            const activity = mergeActivity(currentActivity[id] ?? { days: {} }, incomingActivity);
            if (!sameActivity(activity, currentActivity[id] ?? { days: {} })) writes[activityLocalKey(id)] = activity;
          }
          if (!sameReview(review, currentReview[id] ?? {})) {
            writes[reviewLocalKey(id)] = review;
            again[id] = Object.keys(review).filter((word) => review[word]?.due !== currentReview[id]?.[word]?.due || review[word]?.box !== currentReview[id]?.[word]?.box);
          }
        }
        if (!Object.keys(writes).length) return;
        await browser.storage.local.set(writes);
        await mergeAllPackMarks(Date.now(), again);
        return;
      }
      default: {
        const unreachable: never = mode;
        return unreachable;
      }
    }
  });
}
