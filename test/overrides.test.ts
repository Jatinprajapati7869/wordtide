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

function loadOverrides(lang: (typeof LANGUAGES)[number]): { file: string; data: OverridesFile } {
  const file = `scripts/en-${lang}-overrides.json`;
  return { file, data: JSON.parse(readFileSync(file, 'utf8')) as OverridesFile };
}

function readDrop(data: OverridesFile, file: string): string[] {
  expect(Array.isArray(data.drop), `${file}: drop must be an array`).toBe(true);
  return data.drop as string[];
}

function readFix(data: OverridesFile, file: string): Record<string, unknown> {
  expect(isPlainObject(data.fix), `${file}: fix must be an object`).toBe(true);
  return data.fix as Record<string, unknown>;
}

function loadPackBySource(lang: (typeof LANGUAGES)[number]): Map<string, string> {
  const entries = JSON.parse(readFileSync(`src/packs/en-${lang}.json`, 'utf8')) as PackEntry[];
  return new Map(entries.map((entry) => [entry.source, entry.target]));
}

describe('word list override files', () => {
  it.each(LANGUAGES)('en-%s-overrides.json has valid _comment, unique lowercase drop list, and lowercase fix keys', (lang) => {
    const { file, data } = loadOverrides(lang);

    expect(typeof data._comment === 'string' && data._comment.trim().length > 0, `${file}: _comment must be a non-empty string`).toBe(
      true,
    );

    const drop = readDrop(data, file);
    const badDrops = drop.filter((word) => !isLowerWord(word));
    expect(badDrops, `${file}: drop entries must be non-empty lowercase words`).toEqual([]);

    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const word of drop) {
      if (seen.has(word)) duplicates.push(word);
      seen.add(word);
    }
    expect(duplicates, `${file}: drop must not contain duplicate words`).toEqual([]);

    const fix = readFix(data, file);
    const badFixKeys = Object.keys(fix).filter((key) => !isLowerWord(key));
    expect(badFixKeys, `${file}: fix keys must be non-empty lowercase words`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json has no dropped word in its word list', (lang) => {
    const { file, data } = loadOverrides(lang);
    const drop = readDrop(data, file);
    const bySource = loadPackBySource(lang);
    const stillPresent = drop.filter((word) => bySource.has(word));
    expect(stillPresent, `${file}: dropped words still in src/packs/en-${lang}.json`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json has no word that is both dropped and fixed', (lang) => {
    const { file, data } = loadOverrides(lang);
    const dropSet = new Set(readDrop(data, file));
    const fix = readFix(data, file);
    const overlap = Object.keys(fix).filter((word) => dropSet.has(word));
    expect(overlap, `${file}: words present in both drop and fix`).toEqual([]);
  });

  it.each(LANGUAGES)('en-%s-overrides.json matches every fix entry against its word list', (lang) => {
    const { file, data } = loadOverrides(lang);
    const fix = readFix(data, file);
    const bySource = loadPackBySource(lang);
    const mismatches: string[] = [];

    for (const [source, expectedTarget] of Object.entries(fix)) {
      const actualTarget = bySource.get(source);
      if (actualTarget === undefined) {
        mismatches.push(`${source} (missing from src/packs/en-${lang}.json)`);
      } else if (actualTarget !== expectedTarget) {
        mismatches.push(`${source} (expected "${String(expectedTarget)}", got "${actualTarget}")`);
      }
    }

    expect(mismatches, `${file}: fix mismatches`).toEqual([]);
  });

  it('en-pt-overrides.json matches every add entry against src/packs/en-pt.json', () => {
    const { file, data } = loadOverrides('pt');
    expect(isPlainObject(data.add), `${file}: add must be an object`).toBe(true);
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
