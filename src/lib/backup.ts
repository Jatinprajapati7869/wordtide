import { localDayKey, parseActivity, type Activity, type Streak } from './activity';
import { t } from './i18n';
import { LEVELS, PACKS, type Level, type PackId } from './pack';
import { readVariants } from './pack-ids';
import { pruneReview, readSchedule, type ReviewMap, type Schedule } from './review';
import type { Stored } from './store';
import type { Density, Progress, WordState } from './swap';
import { normalizeHost } from './sites';

/** The file you get from "Export my data" in the options page. */
export interface Backup {
  app: 'wordtide';
  version: 1;
  exportedAt: string;
  settings: Omit<Stored, 'level'>;
  /** Word marks for each language, keyed by the English word. */
  progress: Partial<Record<PackId, Progress>>;
  /** When each "still learning" word is next due for review. Absent in files from before the review list; those words are simply due. */
  review?: Partial<Record<PackId, ReviewMap>>;
  /** Day counts and streak for each language. Absent in files from before activity was backed up. */
  activity?: Partial<Record<PackId, Activity>>;
}

export class BackupError extends Error {}

const MAX_SITES = 2000;
const DENSITIES: readonly Density[] = ['low', 'medium', 'high'];
const STATES: readonly WordState[] = ['known', 'learning'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const packIds = Object.keys(PACKS) as PackId[];

export function createBackup(
  settings: Omit<Stored, 'level'>,
  progress: Partial<Record<PackId, Progress>>,
  now = new Date(),
  review: Partial<Record<PackId, ReviewMap>> = {},
  activity: Partial<Record<PackId, Activity>> = {},
): Backup {
  const scheduled = Object.fromEntries(Object.entries(review).filter(([, map]) => Object.keys(map).length > 0));
  const active = Object.fromEntries(Object.entries(activity).filter(([, a]) => Object.keys(a.days).length > 0 || a.streak !== undefined));
  return { app: 'wordtide', version: 1, exportedAt: now.toISOString(), settings, progress, ...(Object.keys(scheduled).length ? { review: scheduled } : {}), ...(Object.keys(active).length ? { activity: active } : {}) };
}

/** File name for a downloaded backup or Anki export, dated with the local calendar day. */
export function exportFileName(kind: 'backup' | 'anki', now = new Date(), pack?: PackId): string {
  const day = localDayKey(now);
  return kind === 'backup' ? `wordtide-backup-${day}.json` : `wordtide-anki-${pack}-${day}.txt`;
}

/**
 * Combines two sets of marks. A word in both keeps the incoming mark. Languages only in `current` stay.
 * `parseBackup` has already dropped words this version does not know.
 */
export function mergeProgress(
  current: Partial<Record<PackId, Progress>>,
  incoming: Partial<Record<PackId, Progress>>,
): Partial<Record<PackId, Progress>> {
  const merged: Partial<Record<PackId, Progress>> = { ...current };
  for (const id of packIds) {
    const extra = incoming[id];
    if (!extra) continue;
    merged[id] = { ...current[id], ...extra };
  }
  return merged;
}

/**
 * Combines two languages' activity. Days present in both keep the union of their seen and known
 * words. The streak with the later last day wins (the higher current run on a tie), and the best
 * streak is the higher of the two, so merging never loses a record.
 */
export function mergeActivity(current: Activity, incoming: Activity): Activity {
  const days: Activity['days'] = {};
  for (const day of new Set([...Object.keys(current.days), ...Object.keys(incoming.days)])) {
    const a = current.days[day];
    const b = incoming.days[day];
    days[day] = { seen: [...new Set([...(a?.seen ?? []), ...(b?.seen ?? [])])].sort(), known: [...new Set([...(a?.known ?? []), ...(b?.known ?? [])])].sort() };
  }
  const streaks = [current.streak, incoming.streak].filter((s): s is Streak => s !== undefined);
  if (!streaks.length) return { days };
  const chosen = streaks.reduce((a, b) => (b.lastDay > a.lastDay || (b.lastDay === a.lastDay && b.current > a.current) ? b : a));
  return { days, streak: { ...chosen, best: Math.max(...streaks.map((s) => Math.max(s.best, s.current))) } };
}

/**
 * Reads a backup file. Throws a BackupError with a message fit to show a person when the file is not
 * a wordtide backup. Anything it does not recognise inside a real backup (a language this version does
 * not have, a bad site name, a word that is not in the language's list, a mark that is not known or learning) is left out rather than failing the import.
 */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError(t('backupInvalidJson'));
  }
  if (!isRecord(raw) || raw.app !== 'wordtide') throw new BackupError(t('backupNotWordtide'));
  if (raw.version !== 1) throw new BackupError(t('backupWrongVersion'));
  const s = raw.settings;
  if (!isRecord(s)) throw new BackupError(t('backupNoSettings'));

  const pack = packIds.find((id) => id === s.pack);
  if (!pack) throw new BackupError(t('backupUnknownPack'));
  const density = DENSITIES.find((d) => d === s.density) ?? 'medium';
  const sites = Array.isArray(s.disabledSites) ? s.disabledSites.slice(0, MAX_SITES) : [];
  const disabledSites = [...new Set(sites.map((site) => (typeof site === 'string' ? normalizeHost(site) : null)).filter((h): h is string => h !== null))];

  const rawLevels = isRecord(s.levels) ? s.levels : {};
  const levels: Partial<Record<PackId, Level>> = {};
  for (const id of packIds) {
    const level = LEVELS.find((l) => l === rawLevels[id]);
    if (level) levels[id] = level;
  }

  const progress: Partial<Record<PackId, Progress>> = {};
  if (isRecord(raw.progress)) {
    for (const id of packIds) {
      const marks = raw.progress[id];
      if (!isRecord(marks)) continue;
      const clean: Record<string, WordState> = {};
      for (const [word, state] of Object.entries(marks)) {
        const valid = STATES.find((v) => v === state);
        if (!valid || !PACKS[id].entries.has(word)) continue;
        clean[word] = valid;
      }
      progress[id] = clean;
    }
  }

  // A schedule only counts for a word the file marks as learning.
  const review: Partial<Record<PackId, ReviewMap>> = {};
  if (isRecord(raw.review)) {
    for (const id of packIds) {
      const saved = raw.review[id];
      if (!isRecord(saved)) continue;
      const clean: Record<string, Schedule> = {};
      for (const [word, value] of Object.entries(saved)) {
        const schedule = readSchedule(value);
        if (schedule) clean[word] = schedule;
      }
      const kept = pruneReview(clean, progress[id] ?? {});
      if (Object.keys(kept).length) review[id] = kept;
    }
  }

  const activity: Partial<Record<PackId, Activity>> = {};
  if (isRecord(raw.activity)) {
    for (const id of packIds) {
      if (!isRecord(raw.activity[id])) continue;
      const parsed = parseActivity(raw.activity[id]);
      if (Object.keys(parsed.days).length > 0 || parsed.streak !== undefined) activity[id] = parsed;
    }
  }

  const variants = readVariants(s.variants, s.variant);
  return {
    app: 'wordtide',
    version: 1,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    settings: { enabled: s.enabled !== false, disabledSites, density, pack, levels, furigana: s.furigana === true, ...(Object.keys(variants).length ? { variants } : {}), ...(variants['en-es'] ? { variant: variants['en-es'] } : {}) },
    progress,
    ...(Object.keys(review).length ? { review } : {}),
    ...(Object.keys(activity).length ? { activity } : {}),
  };
}
