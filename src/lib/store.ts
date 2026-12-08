import { browser } from 'wxt/browser';
import { clearActivity, recordKnown } from './activity';
import { createBackup, mergeProgress, type Backup } from './backup';
import { PACKS, type PackId } from './pack';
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
import { copySettingsToSync, getSettings, getStored, getSyncEnabled, inOrder, setSyncEnabled as writeSyncEnabled, withDefaults, writeSettings, type Stored } from './settings-sync';
import { progressLocalKey, toSyncable } from './sync';
import { nextLevel, type Progress, type WordState } from './swap';

export type { Settings, Stored } from './settings-sync';
export {
  catchUpSettingsSync,
  getSettings,
  getSyncEnabled,
  setSettings,
  toggleEnabled,
  updateSettings,
  watchSettingsSync,
  whenStored,
} from './settings-sync';
export { catchUpProgressSync, getSyncMarksEnabled, setSyncMarksEnabled, watchProgressSync };

const progressKey = progressLocalKey;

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

/** Records a mark and moves the level up when the marks say it is too easy. */
export function markWord(source: string, state: WordState): Promise<void> {
  return inOrder(async () => {
    const settings = await getSettings();
    const progress = { ...(await getProgress(settings.pack)), [source]: state };
    await browser.storage.local.set({ [progressKey(settings.pack)]: progress });
    if (state === 'known') await recordKnown(settings.pack, source);
    await rememberPackMarks(settings.pack, { kind: 'set', word: source, state });
    const level = nextLevel(settings.level, PACKS[settings.pack], progress);
    if (level !== settings.level) await writeSettings({ level });
  });
}

/** Takes a mark back, so the word can show up again. Does not change your level. */
export function clearWord(pack: PackId, source: string): Promise<void> {
  return inOrder(async () => {
    const { [source]: _removed, ...rest } = await getProgress(pack);
    await browser.storage.local.set({ [progressKey(pack)]: rest });
    await rememberPackMarks(pack, { kind: 'clear', word: source });
  });
}

/** Forgets every mark for one language. Settings stay. */
export function resetProgress(pack: PackId): Promise<void> {
  return inOrder(async () => {
    await browser.storage.local.remove(progressKey(pack));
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
  const progress = Object.fromEntries(await Promise.all((Object.keys(PACKS) as PackId[]).map(async (id) => [id, await getProgress(id)] as const)));
  return createBackup(settings, progress);
}

export type BackupImportMode = 'replace' | 'merge';

/**
 * `replace` writes the backup's settings and the marks of every language. A language the backup does not mention ends up with no marks.
 * `merge` adds the backup's marks to the ones already here (the file wins on a word both marked) and leaves settings as they are.
 */
export function importBackup(backup: Backup, mode: BackupImportMode = 'replace'): Promise<void> {
  return inOrder(async () => {
    switch (mode) {
      case 'replace': {
        const settings: Stored = withDefaults(backup.settings);
        const writes: Record<string, unknown> = { settings };
        for (const id of Object.keys(PACKS) as PackId[]) writes[progressKey(id)] = backup.progress[id] ?? {};
        await browser.storage.local.set(writes);
        if (await getSyncEnabled()) await copySettingsToSync(toSyncable(settings));
        await replaceAllPackMarks(backup.progress);
        return;
      }
      case 'merge': {
        const current: Partial<Record<PackId, Progress>> = {};
        for (const id of Object.keys(PACKS) as PackId[]) current[id] = await getProgress(id);
        const merged = mergeProgress(current, backup.progress);
        const writes: Record<string, Progress> = {};
        for (const id of Object.keys(PACKS) as PackId[]) {
          const next = merged[id] ?? {};
          const prev = current[id] ?? {};
          const words = Object.keys(next);
          if (words.length === Object.keys(prev).length && words.every((word) => next[word] === prev[word])) continue;
          writes[progressKey(id)] = next;
        }
        if (!Object.keys(writes).length) return;
        await browser.storage.local.set(writes);
        await mergeAllPackMarks();
        return;
      }
      default: {
        const unreachable: never = mode;
        return unreachable;
      }
    }
  });
}
