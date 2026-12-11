// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const LANGUAGES = ['es', 'fr', 'ja', 'de', 'it', 'pt'] as const;

type PackEntry = { source: string; target: string };
type OverridesFile = {
  _comment?: unknown;
  drop?: unknown;
  fix?: unknown;
  add?: unknown;
};

const isLowerWord = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value === value.trim() && value === value.toLowerCase();

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function loadOverrides(lang: (typeof LANGUAGES)[number]): OverridesFile {
  return JSON.parse(readFileSync(`scripts/en-${lang}-overrides.json`, 'utf8')) as OverridesFile;
}

function loadPackBySource(lang: (typeof LANGUAGES)[number]): Map<string, string> {
  const entries = JSON.parse(readFileSync(`src/packs/en-${lang}.json`, 'utf8')) as PackEntry[];
  return new Map(entries.map((entry) => [entry.source, entry.target]));
}

describe('word list override files', () => {
  it.each(LANGUAGES)('en-%s-overrides.json has valid _comment, unique lowercase drop list, and lowercase fix keys', (lang) => {
    const file = `scripts/en-${lang}-overrides.json`;
    const data = loadOverrides(lang);

    expect(typeof data._comment === 'string' && data._comment.trim().length > 0, `${file}: _comment must be a non-empty string`).toBe(
      true,
    );

    expect(Array.isArray(data.drop), `${file}: drop must be an array`).toBe(true);
    const drop = data.drop as unknown[];
    const badDrops = drop.filter((word) => !isLowerWord(word));
    expect(badDrops, `${file}: drop entries must be non-empty lowercase words`).toEqual([]);

    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const word of drop as string[]) {
      if (seen.has(word)) duplicates.push(word);
      seen.add(word);
    }
    expect(duplicates, `${file}: drop must not contain duplicate words`).toEqual([]);

    expect(isPlainObject(data.fix), `${file}: fix must be an object`).toBe(true);
    const fix = data.fix as Record<string, unknown>;
    const badFixKeys = Object.keys(fix).filter((key) => !isLowerWord(key));
    expect(badFixKeys, `${file}: fix keys must be non-empty lowercase words`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json has no dropped word in its word list', (lang) => {
    const data = loadOverrides(lang);
    const bySource = loadPackBySource(lang);
    const stillPresent = (data.drop as string[]).filter((word) => bySource.has(word));
    expect(stillPresent, `scripts/en-${lang}-overrides.json: dropped words still in src/packs/en-${lang}.json`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json has no word that is both dropped and fixed', (lang) => {
    const data = loadOverrides(lang);
    const dropSet = new Set(data.drop as string[]);
    const overlap = Object.keys(data.fix as Record<string, unknown>).filter((word) => dropSet.has(word));
    expect(overlap, `scripts/en-${lang}-overrides.json: words present in both drop and fix`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json matches every fix entry against its word list', (lang) => {
    const data = loadOverrides(lang);
    const bySource = loadPackBySource(lang);
    const mismatches: string[] = [];

    for (const [source, expectedTarget] of Object.entries(data.fix as Record<string, unknown>)) {
      const actualTarget = bySource.get(source);
      if (actualTarget === undefined) {
        mismatches.push(`${source} (missing from src/packs/en-${lang}.json)`);
      } else if (actualTarget !== expectedTarget) {
        mismatches.push(`${source} (expected "${String(expectedTarget)}", got "${actualTarget}")`);
      }
    }

    expect(mismatches, `scripts/en-${lang}-overrides.json: fix mismatches`).toEqual([]);
  });

  it('en-pt-overrides.json matches every add entry against src/packs/en-pt.json', () => {
    const data = loadOverrides('pt');
    expect(isPlainObject(data.add), 'scripts/en-pt-overrides.json: add must be an object').toBe(true);
    const bySource = loadPackBySource('pt');
    const mismatches: string[] = [];

    for (const [source, expectedTarget] of Object.entries(data.add as Record<string, unknown>)) {
      expect(isLowerWord(source), `scripts/en-pt-overrides.json: add key "${source}" must be lowercase`).toBe(true);
      const actualTarget = bySource.get(source);
      if (actualTarget === undefined) {
        mismatches.push(`${source} (missing from src/packs/en-pt.json)`);
      } else if (actualTarget !== expectedTarget) {
        mismatches.push(`${source} (expected "${String(expectedTarget)}", got "${actualTarget}")`);
      }
    }

    expect(mismatches, 'scripts/en-pt-overrides.json: add mismatches').toEqual([]);
  });
});
