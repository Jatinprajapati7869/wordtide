import enDe from '../packs/en-de.json';
import enEs from '../packs/en-es.json';
import enFr from '../packs/en-fr.json';
import enIt from '../packs/en-it.json';
import enJa from '../packs/en-ja.json';
import enPt from '../packs/en-pt.json';
import { pluralizeFrench, pluralizePortuguese, pluralizeSpanish } from './plurals';
import { type Level, type PackId, type Variant } from './pack-ids';

export { isVariant, LEVELS, type Level, type PackId, type Variant, variantsFor } from './pack-ids';

export interface Entry {
  /** Lowercase word as it appears on pages in the pack's source language. */
  source: string;
  /** Word shown in its place, in the language being learned. */
  target: string;
  level: Level;
  /** Part of speech of the source (English) word, when a feature needs a safe grammatical distinction. */
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'other';
  /** How to read `target` aloud, for scripts that need it (kana for Japanese). Absent when the target is already how it sounds. */
  reading?: string;
  /** Regional words, Spain and Latin America for Spanish or Brazil and Portugal for Portuguese. `target` stays the default when the reader has not chosen a variety. */
  variants?: Partial<Record<Variant, string>>;
}

export interface LanguagePack {
  id: string;
  label: string;
  /** BCP 47 code of the language shown on the page, so browsers pick the right font. */
  targetLang: string;
  /** Matches one word of the source language. Must use the `g` flag. */
  wordPattern: RegExp;
  entries: ReadonlyMap<string, Entry>;
  /** Returns null when a regular plural cannot be safely formed. */
  plural?: (target: string) => string | null;
}

const ENGLISH_WORD = /[A-Za-z]+(?:['\u2019\u02BC][A-Za-z]+)?/g;

function pack(id: string, label: string, targetLang: string, wordPattern: RegExp, entries: Entry[], plural?: LanguagePack['plural']): LanguagePack {
  return { id, label, targetLang, wordPattern, plural, entries: new Map(entries.map((e) => [e.source, e])) };
}

/** True when at least one word carries a reading, such as kana for Japanese. */
export function hasReadings(language: LanguagePack): boolean {
  for (const entry of language.entries.values()) if (entry.reading) return true;
  return false;
}

export const PACKS = {
  'en-es': pack('en-es', 'English → Spanish', 'es', ENGLISH_WORD, enEs as Entry[], pluralizeSpanish),
  'en-fr': pack('en-fr', 'English → French', 'fr', ENGLISH_WORD, enFr as Entry[], pluralizeFrench),
  'en-ja': pack('en-ja', 'English → Japanese', 'ja', ENGLISH_WORD, enJa as Entry[]),
  'en-de': pack('en-de', 'English → German', 'de', ENGLISH_WORD, enDe as Entry[]),
  'en-it': pack('en-it', 'English → Italian', 'it', ENGLISH_WORD, enIt as Entry[]),
  'en-pt': pack('en-pt', 'English → Portuguese', 'pt-BR', ENGLISH_WORD, enPt as Entry[], pluralizePortuguese),
} satisfies Record<PackId, LanguagePack>;
