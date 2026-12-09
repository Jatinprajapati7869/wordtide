/** Levels are frequency bands: 1 holds the most common words, 6 the rarest. */
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Ids of the bundled languages. This file stays free of the word lists so the background page can
 * read a synced language without loading them. Add an id here when you add it to `PACKS`.
 */
export const PACK_IDS = ['en-es', 'en-fr', 'en-ja', 'en-de', 'en-it'] as const;
export type PackId = (typeof PACK_IDS)[number];

/** Spain (`es`) or Latin America (`latam`). Absent means the pack's default `target`. */
export type SpanishVariant = 'es' | 'latam';

const SPANISH_VARIANTS: readonly SpanishVariant[] = ['es', 'latam'];

export function isSpanishVariant(value: unknown): value is SpanishVariant {
  return SPANISH_VARIANTS.some((variant) => variant === value);
}
