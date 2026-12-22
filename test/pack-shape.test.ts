// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PACK_IDS } from '../src/lib/pack-ids';

// Reads the files directly, not through PACKS: a pack loaded into a Map keyed by
// source would hide a repeated word, and a new pack file is checked before it is registered.
const PACKS_DIR = 'src/packs';
const REQUIRED = ['source', 'target', 'level', 'partOfSpeech'];
const OPTIONAL = ['article', 'reading', 'variants'];
const PARTS_OF_SPEECH = ['noun', 'verb', 'adjective', 'other'];

type RawEntry = Record<string, unknown>;

const files: string[] = readdirSync(PACKS_DIR).filter((name: string) => name.endsWith('.json')).sort();

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value === value.trim();

describe('word list files', () => {
  it('finds a word list for every pack registered in PACK_IDS', () => {
    expect(files).toEqual(PACK_IDS.map((id) => `${id}.json`).sort());
  });

  it.each(files)('%s is an array of entries with the pack shape', (file) => {
    const list: unknown = JSON.parse(readFileSync(`${PACKS_DIR}/${file}`, 'utf8'));
    expect(Array.isArray(list), `${file} is a JSON array`).toBe(true);
    for (const entry of list as RawEntry[]) {
      const where = `${file} ${JSON.stringify(entry)}`;
      expect(entry !== null && typeof entry === 'object' && !Array.isArray(entry), where).toBe(true);
      for (const key of REQUIRED) expect(entry, where).toHaveProperty(key);
      for (const key of Object.keys(entry)) {
        expect([...REQUIRED, ...OPTIONAL], `${where}: unknown key "${key}"`).toContain(key);
      }
      expect(isText(entry.source), `${where}: "source" is a non-empty string with no surrounding spaces`).toBe(true);
      expect(entry.source, `${where}: "source" is lowercase`).toBe(String(entry.source).toLowerCase());
      expect(isText(entry.target), `${where}: "target" is a non-empty string with no surrounding spaces`).toBe(true);
      expect(Number.isInteger(entry.level) && Number(entry.level) >= 1 && Number(entry.level) <= 6, `${where}: "level" is a whole number from 1 to 6`).toBe(true);
      expect(PARTS_OF_SPEECH, `${where}: "partOfSpeech"`).toContain(entry.partOfSpeech);
      if ('article' in entry) expect(['der', 'die', 'das'], `${where}: "article" is der, die, or das`).toContain(entry.article);
      if ('reading' in entry) expect(isText(entry.reading), `${where}: "reading" is a non-empty string`).toBe(true);
      if ('variants' in entry) {
        const variants = entry.variants as Record<string, unknown>;
        expect(variants !== null && typeof variants === 'object' && Object.keys(variants).length > 0, `${where}: "variants" is a non-empty object`).toBe(true);
        for (const text of Object.values(variants)) expect(isText(text), `${where}: variant words are non-empty strings`).toBe(true);
      }
    }
  });

  it.each(files)('%s lists each source word once', (file) => {
    const list = JSON.parse(readFileSync(`${PACKS_DIR}/${file}`, 'utf8')) as RawEntry[];
    const seen = new Set<unknown>();
    const repeated = new Set<unknown>();
    for (const entry of list) {
      if (seen.has(entry.source)) repeated.add(entry.source);
      seen.add(entry.source);
    }
    expect([...repeated]).toEqual([]);
  });
});
