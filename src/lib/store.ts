import { browser } from 'wxt/browser';
import { isSpanishVariant, PACKS, type Level, type PackId, type SpanishVariant } from './pack';
import { createBackup, type Backup } from './backup';
import { nextLevel, type Density, type Progress, type WordState } from './swap';

/** What the rest of the extension sees. `level` is the level in the current `pack`. */
export interface Settings {
  enabled: boolean;
  /** Hostnames where wordtide stays off. */
  disabledSites: string[];
  level: Level;
  density: Density;
  pack: PackId;
  /** Spain or Latin America. Missing means the word list's own `target`, which is what older saves did. */
  variant?: SpanishVariant;
  /** Show the reading above a swapped word that has one, such as kana over Japanese. */
  furigana: boolean;
}

/** What is saved. Each pack keeps its own level. `level` is the single level that version 0.1.0 saved for English to Spanish. */
export interface Stored extends Omit<Settings, 'level'> {
  levels: Partial<Record<PackId, Level>>;
  level?: Level;
}

const DEFAULTS: Stored = { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {}, furigana: false };
const progressKey = (pack: PackId) => `progress:${pack}`;

async function getStored(): Promise<Stored> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULTS, ...(settings as Partial<Stored> | undefined) };
}

export async function getSettings(): Promise<Settings> {
  const { level: legacy, levels, variant: saved, ...rest } = await getStored();
  const variant = isSpanishVariant(saved) ? saved : undefined;
  return { ...rest, ...(variant ? { variant } : {}), level: levels[rest.pack] ?? (rest.pack === 'en-es' ? legacy : undefined) ?? 1 };
}

/**
 * Every write below reads, changes and writes back, so two at once would lose one of them. They run one
 * after another instead. (This covers one page. The popup, the settings page and a tab each have their own queue.)
 */
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job);
  queue = run.catch(() => undefined);
  return run;
}

async function writeSettings(patch: Partial<Settings>): Promise<Settings> {
  const { level, ...rest } = patch;
  const stored = await getStored();
  const pack = rest.pack ?? stored.pack;
  const next: Stored = { ...stored, ...rest };
  if (level !== undefined) next.levels = { ...stored.levels, [pack]: level };
  // A cleared or unknown variety is left unset, so the word list keeps its current targets.
  if (!isSpanishVariant(next.variant)) delete next.variant;
  await browser.storage.local.set({ settings: next });
  return getSettings();
}

export function setSettings(patch: Partial<Settings>): Promise<Settings> {
  return inOrder(() => writeSettings(patch));
}

/** For a change that depends on what is saved now, such as adding one site to the list. `change` sees the latest settings. */
export function updateSettings(change: (current: Settings) => Partial<Settings>): Promise<Settings> {
  return inOrder(async () => writeSettings(change(await getSettings())));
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
    const level = nextLevel(settings.level, PACKS[settings.pack], progress);
    if (level !== settings.level) await writeSettings({ level });
  });
}

/** Takes a mark back, so the word can show up again. Does not change your level. */
export function clearWord(pack: PackId, source: string): Promise<void> {
  return inOrder(async () => {
    const { [source]: _removed, ...rest } = await getProgress(pack);
    await browser.storage.local.set({ [progressKey(pack)]: rest });
  });
}

/** Forgets every mark for one language. Settings stay. */
export function resetProgress(pack: PackId): Promise<void> {
  return inOrder(() => browser.storage.local.remove(progressKey(pack)));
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

/** Replaces the settings and the marks of every language with what the backup holds. A language the backup does not mention ends up with no marks. */
export function importBackup(backup: Backup): Promise<void> {
  return inOrder(async () => {
    const writes: Record<string, unknown> = { settings: { ...DEFAULTS, ...backup.settings } };
    for (const id of Object.keys(PACKS) as PackId[]) writes[progressKey(id)] = backup.progress[id] ?? {};
    await browser.storage.local.set(writes);
  });
}
