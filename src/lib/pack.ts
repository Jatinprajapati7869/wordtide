import enDe from '../packs/en-de.json';
import enEs from '../packs/en-es.json';
import enFr from '../packs/en-fr.json';
import enIt from '../packs/en-it.json';
import enJa from '../packs/en-ja.json';
import enPt from '../packs/en-pt.json';
import enZh from '../packs/en-zh.json';
import { isVariant, LEVELS, variantsFor, type Level, type PackId, type Variant } from './pack-ids';

export { isVariant, LEVELS, type Level, type PackId, type Variant, variantsFor } from './pack-ids';

export type Article = 'der' | 'die' | 'das';

export interface Entry {
  /** Lowercase word as it appears on pages in the pack's source language. */
  source: string;
  /** Word shown in its place, in the language being learned. */
  target: string;
  level: Level;
  /** Part of speech of the source (English) word, when a feature needs a safe grammatical distinction. */
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'other';
  /** Grammatical article for nouns when known (e.g. `der`, `die`, `das` in German). */
  article?: Article;
  /** How to read `target` aloud, for scripts that need it (kana for Japanese). Absent when the target is already how it sounds. */
  reading?: string;
  /** Regional words, Spain and Latin America for Spanish or Brazil and Portugal for Portuguese. `target` stays the default when the reader has not chosen a variety. */
  variants?: Partial<Record<Variant, string>>;
}

/** Prepends a noun's grammatical article when present (e.g. `das Haus`). */
export function withArticle(target: string, article?: Article): string {
  return article ? `${article} ${target}` : target;
}

export interface LanguagePack {
  id: string;
  label: string;
  /** BCP 47 code of the language shown on the page, so browsers pick the right font. */
  targetLang: string;
  /** Matches one word of the source language. Must use the `g` flag. */
  wordPattern: RegExp;
  entries: ReadonlyMap<string, Entry>;
}

const ENGLISH_WORD = /[A-Za-z]+(?:['\u2019\u02BC][A-Za-z]+)?/g;
const PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'other'] as const;
const ARTICLES: readonly Article[] = ['der', 'die', 'das'];

function isArticle(value: unknown): value is Article {
  return ARTICLES.some((article) => article === value);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value === value.trim();

function isLevel(value: unknown): value is Level {
  return LEVELS.some((level) => level === value);
}

function isPartOfSpeech(value: unknown): value is Entry['partOfSpeech'] {
  return PARTS_OF_SPEECH.some((part) => part === value);
}

function readRegional(raw: unknown, allowed: readonly Variant[]): Entry['variants'] | false {
  if (!isRecord(raw)) return false;
  const variants: Partial<Record<Variant, string>> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isVariant(key) || !allowed.includes(key) || !isText(value)) return false;
    variants[key] = value;
  }
  return Object.keys(variants).length > 0 ? variants : undefined;
}

function readEntry(raw: unknown, readings: boolean, allowed: readonly Variant[]): Entry | undefined {
  if (!isRecord(raw)) return undefined;
  if (!isText(raw.source) || raw.source !== raw.source.toLowerCase()) return undefined;
  if (!isText(raw.target) || !isLevel(raw.level) || !isPartOfSpeech(raw.partOfSpeech)) return undefined;
  const entry: Entry = {
    source: raw.source,
    target: raw.target,
    level: raw.level,
    partOfSpeech: raw.partOfSpeech,
  };
  if (readings && isText(raw.reading)) entry.reading = raw.reading;
  if ('article' in raw) {
    if (!isArticle(raw.article)) return undefined;
    entry.article = raw.article;
  }
  if ('variants' in raw) {
    const variants = readRegional(raw.variants, allowed);
    if (variants === false) return undefined;
    if (variants) entry.variants = variants;
  }
  return entry;
}

/**
 * Turns a JSON word list into entries keyed by the English word. A row that is missing a field,
 * has an empty target, or uses a level outside 1–6 is left out so it cannot take the page down.
 * A repeated source keeps the first row. Readings are kept only when `readings` is set.
 * A regional variety is kept only when it is one the pack offers.
 */
export function loadEntries(
  raw: unknown,
  options: { readings?: boolean; variants?: readonly Variant[] } = {},
): ReadonlyMap<string, Entry> {
  const entries = new Map<string, Entry>();
  if (!Array.isArray(raw)) return entries;
  const readings = options.readings === true;
  const allowed = options.variants ?? [];
  for (const item of raw) {
    const entry = readEntry(item, readings, allowed);
    if (!entry || entries.has(entry.source)) continue;
    entries.set(entry.source, entry);
  }
  return entries;
}

function pack(
  id: string,
  label: string,
  targetLang: string,
  wordPattern: RegExp,
  raw: unknown,
  options?: { readings?: boolean },
): LanguagePack {
  return {
    id,
    label,
    targetLang,
    wordPattern,
    entries: loadEntries(raw, { readings: options?.readings, variants: variantsFor(id) }),
  };
}

/** True when at least one word carries a reading, such as kana for Japanese. */
export function hasReadings(language: LanguagePack): boolean {
  for (const entry of language.entries.values()) if (entry.reading) return true;
  return false;
}

export const PACKS = {
  'en-es': pack('en-es', 'English → Spanish', 'es', ENGLISH_WORD, enEs),
  'en-fr': pack('en-fr', 'English → French', 'fr', ENGLISH_WORD, enFr),
  'en-ja': pack('en-ja', 'English → Japanese', 'ja', ENGLISH_WORD, enJa, { readings: true }),
  'en-de': pack('en-de', 'English → German', 'de', ENGLISH_WORD, enDe),
  'en-it': pack('en-it', 'English → Italian', 'it', ENGLISH_WORD, enIt),
  'en-pt': pack('en-pt', 'English → Portuguese', 'pt-BR', ENGLISH_WORD, enPt),
  'en-zh': pack('en-zh', 'English → Chinese', 'zh-CN', ENGLISH_WORD, enZh, { readings: true }),
} satisfies Record<PackId, LanguagePack>;
