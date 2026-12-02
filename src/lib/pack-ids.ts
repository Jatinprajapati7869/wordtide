/** Levels are frequency bands: 1 holds the most common words, 6 the rarest. */
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type Level = (typeof LEVELS)[number];

/**
 * Ids of the bundled languages. This file stays free of the word lists so the background page can
 * read a synced language without loading them. Add an id here when you add it to `PACKS`.
 */
export const PACK_IDS = ['en-es', 'en-ja'] as const;
export type PackId = (typeof PACK_IDS)[number];
