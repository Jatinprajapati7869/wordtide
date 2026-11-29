import { browser } from 'wxt/browser';
import { PACKS, type Level, type PackId } from './pack';
import { nextLevel, type Density, type Progress, type WordState } from './swap';

/** What the rest of the extension sees. `level` is the level in the current `pack`. */
export interface Settings {
  enabled: boolean;
  /** Hostnames where wordtide stays off. */
  disabledSites: string[];
  level: Level;
  density: Density;
  pack: PackId;
}

/** What is saved. Each pack keeps its own level. `level` is the single level that version 0.1.0 saved for English to Spanish. */
interface Stored extends Omit<Settings, 'level'> {
  levels: Partial<Record<PackId, Level>>;
  level?: Level;
}

const DEFAULTS: Stored = { enabled: true, disabledSites: [], density: 'medium', pack: 'en-es', levels: {} };
const progressKey = (pack: PackId) => `progress:${pack}`;

async function getStored(): Promise<Stored> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULTS, ...(settings as Partial<Stored> | undefined) };
}

export async function getSettings(): Promise<Settings> {
  const { level: legacy, levels, ...rest } = await getStored();
  return { ...rest, level: levels[rest.pack] ?? (rest.pack === 'en-es' ? legacy : undefined) ?? 1 };
}

export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const { level, ...rest } = patch;
  const stored = await getStored();
  const pack = rest.pack ?? stored.pack;
  const next: Stored = { ...stored, ...rest };
  if (level !== undefined) next.levels = { ...stored.levels, [pack]: level };
  await browser.storage.local.set({ settings: next });
  return getSettings();
}

export async function getProgress(pack: PackId): Promise<Progress> {
  const key = progressKey(pack);
  const stored = await browser.storage.local.get(key);
  return (stored[key] as Progress | undefined) ?? {};
}

/** Records a mark and moves the level up when the marks say it is too easy. */
export async function markWord(source: string, state: WordState): Promise<void> {
  const settings = await getSettings();
  const progress = { ...(await getProgress(settings.pack)), [source]: state };
  await browser.storage.local.set({ [progressKey(settings.pack)]: progress });
  const level = nextLevel(settings.level, PACKS[settings.pack], progress);
  if (level !== settings.level) await setSettings({ level });
}
