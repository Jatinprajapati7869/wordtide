/** Levels are frequency bands: 1 holds the most common words, 6 the rarest. */
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Ids of the bundled languages. This file stays free of the word lists so the background page can
 * read a synced language without loading them. Add an id here when you add it to `PACKS`.
 */
export const PACK_IDS = ['en-es', 'en-fr', 'en-ja', 'en-de', 'en-it', 'en-pt'] as const;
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

/** The saved regional choice of each language, keyed by language id. */
export type SavedVariants = Partial<Record<PackId, Variant>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The saved choices per language, from a stored `variants` map. Before that map existed there was one
 * `variant` for every language. An old Spanish choice (`es`, `latam`) is read as Spanish, and an old
 * Portuguese one (`br`, `pt`) as Portuguese.
 * A choice that the language does not offer is left out.
 */
export function readVariants(variants: unknown, legacy: unknown): SavedVariants {
  const found: SavedVariants = {};
  if (isRecord(variants)) {
    for (const id of PACK_IDS) {
      const value = variants[id];
      if (isVariant(value) && variantsFor(id).includes(value)) found[id] = value;
    }
  }
  if (isVariant(legacy)) {
    const owner = PACK_IDS.find((id) => variantsFor(id).includes(legacy));
    if (owner && found[owner] === undefined) found[owner] = legacy;
  }
  return found;
}

/** The same choices with one language's choice set, or removed when `variant` is undefined or not one it offers. */
export function withVariant(saved: SavedVariants, pack: PackId, variant: Variant | undefined): SavedVariants {
  const next = { ...saved };
  if (variant !== undefined && variantsFor(pack).includes(variant)) next[pack] = variant;
  else delete next[pack];
  return next;
}
