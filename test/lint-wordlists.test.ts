import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/lib/pack';
import { LEVELS } from '../src/lib/pack-ids';
// @ts-expect-error scripts are plain JS; vitest loads them in Node
import { lintRows, MAX_LEVEL, MIN_LEVEL, PARTS_OF_SPEECH } from '../scripts/lint-wordlists.mjs';

const ok = {
  source: 'house',
  target: 'casa',
  level: 1,
  partOfSpeech: 'noun',
};

const codes = (rows: unknown[]) => lintRows(rows).map((finding: { code: string }) => finding.code);

describe('lintRows', () => {
  it('accepts a well-formed row', () => {
    expect(lintRows([ok])).toEqual([]);
  });

  it('reports a repeated English source', () => {
    const findings = lintRows([ok, { ...ok, target: 'hogar' }, { ...ok, source: 'door', target: 'puerta' }]);
    expect(findings).toEqual([
      expect.objectContaining({ severity: 'error', code: 'duplicate-source', source: 'house', index: 1, indexes: [0, 1] }),
    ]);
  });

  it('warns when different sources share a target', () => {
    const findings = lintRows([
      { ...ok, source: 'time', target: 'tiempo' },
      { ...ok, source: 'weather', target: 'tiempo' },
    ]);
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'duplicate-target',
        target: 'tiempo',
        sources: ['time', 'weather'],
        indexes: [0, 1],
      }),
    ]);
  });

  it('reports leading or trailing whitespace on source, target, reading and variants', () => {
    expect(lintRows([{ ...ok, source: ' house' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'whitespace', field: 'source', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, target: 'casa ' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'whitespace', field: 'target', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, reading: ' casa' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'whitespace', field: 'reading', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, variants: { pt: 'casa ' } }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'whitespace', field: 'variants.pt', index: 0 }),
    ]);
  });

  it('reports empty required fields, including a blank reading or variant when present', () => {
    expect(codes([{ ...ok, source: '' }])).toEqual(['empty']);
    expect(codes([{ ...ok, target: '   ' }])).toEqual(['empty']);
    expect(lintRows([{ target: 'casa', level: 1, partOfSpeech: 'noun' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'empty', field: 'source', index: 0 }),
    ]);
    expect(lintRows([{ source: 'house', target: 'casa', level: 1, partOfSpeech: 'noun', reading: '' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'empty', field: 'reading', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, variants: {} }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'empty', field: 'variants', index: 0 }),
    ]);
    expect(lintRows([null])).toEqual([expect.objectContaining({ severity: 'error', code: 'empty', field: 'row', index: 0 })]);
  });

  it('reports a source that is not lowercase', () => {
    expect(lintRows([{ ...ok, source: 'House' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'not-lowercase', field: 'source', source: 'House', index: 0 }),
    ]);
  });

  it('warns when the target is the same as the source', () => {
    expect(lintRows([{ ...ok, source: 'hotel', target: 'hotel' }])).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'same-as-source', source: 'hotel', target: 'hotel', index: 0 }),
    ]);
  });

  it('reports a level outside 1 to 6, including a missing or fractional one', () => {
    expect(lintRows([{ ...ok, level: 0 }])).toEqual([expect.objectContaining({ severity: 'error', code: 'level', value: 0, index: 0 })]);
    expect(lintRows([{ ...ok, level: 7 }])).toEqual([expect.objectContaining({ severity: 'error', code: 'level', value: 7, index: 0 })]);
    expect(lintRows([{ ...ok, level: 1.5 }])).toEqual([expect.objectContaining({ severity: 'error', code: 'level', value: 1.5, index: 0 })]);
    expect(lintRows([{ source: 'house', target: 'casa', partOfSpeech: 'noun' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'level', index: 0 }),
    ]);
  });

  it('reports an unknown part of speech, including a missing one', () => {
    expect(lintRows([{ ...ok, partOfSpeech: 'adverb' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'part-of-speech', value: 'adverb', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, partOfSpeech: 'Noun' }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'part-of-speech', value: 'Noun', index: 0 }),
    ]);
    expect(lintRows([{ source: 'house', target: 'casa', level: 1 }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'part-of-speech', index: 0 }),
    ]);
  });

  it('allows a capitalised target, optional reading and variants, and every listed part of speech', () => {
    expect(lintRows([{ source: 'house', target: 'Haus', level: 2, partOfSpeech: 'noun' }])).toEqual([]);
    expect(lintRows([{ ...ok, reading: 'いえ' }])).toEqual([]);
    expect(lintRows([{ ...ok, variants: { pt: 'casa', br: 'lar' } }])).toEqual([]);
    for (const partOfSpeech of ['noun', 'verb', 'adjective', 'other']) {
      expect(lintRows([{ ...ok, partOfSpeech }])).toEqual([]);
    }
  });

  it('reports a variants key that is not a known regional name', () => {
    expect(lintRows([{ ...ok, variants: { 'pt-br': 'casa' } }])).toEqual([
      expect.objectContaining({ severity: 'error', code: 'variant', field: 'variants.pt-br', value: 'pt-br', index: 0 }),
    ]);
    expect(lintRows([{ ...ok, variants: { es: 'casa', latam: 'casa' } }])).toEqual([]);
  });

  it('keeps duplicate targets as warnings so they do not fail the run', () => {
    const findings = lintRows([
      { ...ok, source: 'time', target: 'tiempo' },
      { ...ok, source: 'weather', target: 'tiempo' },
      { ...ok, source: 'hotel', target: 'hotel' },
    ]);
    expect(findings.every((finding: { severity: string }) => finding.severity === 'warning')).toBe(true);
    expect(findings.map((finding: { code: string }) => finding.code).sort()).toEqual(['duplicate-target', 'same-as-source']);
  });
});

describe('linter constants', () => {
  it('match Entry partOfSpeech and LEVELS, so a drift fails CI', () => {
    const parts = {
      noun: true,
      verb: true,
      adjective: true,
      other: true,
    } satisfies Record<Entry['partOfSpeech'], true>;
    expect([...PARTS_OF_SPEECH].sort()).toEqual(Object.keys(parts).sort());
    expect(MIN_LEVEL).toBe(LEVELS[0]);
    expect(MAX_LEVEL).toBe(LEVELS[LEVELS.length - 1]);
    expect([...LEVELS]).toEqual(Array.from({ length: MAX_LEVEL - MIN_LEVEL + 1 }, (_, i) => MIN_LEVEL + i));
  });
});
