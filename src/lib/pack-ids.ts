/** Levels are frequency bands: 1 holds the most common words, 6 the rarest. */
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Ids of the bundled languages. This file stays free of the word lists so the background page can
 * read a synced language without loading them. Add an id here when you add it to `PACKS`.
 */
export const PACK_IDS = ['en-es', 'en-fr', 'en-ja', 'en-de', 'en-pt'] as const;
export type PackId = (typeof PACK_IDS)[number];

/**
 * A regional word list: Spain (`es`) or Latin America (`latam`) for Spanish, Brazil (`br`) or
 * Portugal (`pt`) for Portuguese. Absent means the pack's default `target`.
 */
export type Variant = 'es' | 'latam' | 'br' | 'pt';

/** The regional choices each pack offers. A pack that is not listed has none. */
const PACK_VARIANTS: Partial<Record<PackId, readonly Variant[]>> = {
  'en-es': ['es', 'latam'],
  'en-pt': ['br', 'pt'],
};

export function variantsFor(pack: string): readonly Variant[] {
  return PACK_VARIANTS[pack as PackId] ?? [];
}

export function isVariant(value: unknown): value is Variant {
  return Object.values(PACK_VARIANTS).some((variants) => variants.some((variant) => variant === value));
}
