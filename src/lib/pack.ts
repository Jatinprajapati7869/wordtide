import enEs from '../packs/en-es.json';
import enJa from '../packs/en-ja.json';

/** Levels are frequency bands: 1 holds the most common words, 6 the rarest. */
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof LEVELS)[number];

/** Spain (`es`) or Latin America (`latam`). Absent means the pack's default `target`. */
export type SpanishVariant = 'es' | 'latam';

const SPANISH_VARIANTS: readonly SpanishVariant[] = ['es', 'latam'];

export function isSpanishVariant(value: unknown): value is SpanishVariant {
  return SPANISH_VARIANTS.some((variant) => variant === value);
}

export interface Entry {
  /** Lowercase word as it appears on pages in the pack's source language. */
  source: string;
  /** Word shown in its place, in the language being learned. */
  target: string;
  level: Level;
  /** How to read `target` aloud, for scripts that need it (kana for Japanese). Absent when the target is already how it sounds. */
  reading?: string;
  /** Regional Spanish words. `target` stays the default when the reader has not chosen a variety. */
  variants?: Record<SpanishVariant, string>;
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

const ENGLISH_WORD = /[A-Za-z]+(?:'[A-Za-z]+)?/g;

function pack(id: string, label: string, targetLang: string, wordPattern: RegExp, entries: Entry[]): LanguagePack {
  return { id, label, targetLang, wordPattern, entries: new Map(entries.map((e) => [e.source, e])) };
}

/** True when at least one word carries a reading, such as kana for Japanese. */
export function hasReadings(language: LanguagePack): boolean {
  for (const entry of language.entries.values()) if (entry.reading) return true;
  return false;
}

export const PACKS = {
  'en-es': pack('en-es', 'English → Spanish', 'es', ENGLISH_WORD, enEs as Entry[]),
  'en-ja': pack('en-ja', 'English → Japanese', 'ja', ENGLISH_WORD, enJa as Entry[]),
} satisfies Record<string, LanguagePack>;

export type PackId = keyof typeof PACKS;
