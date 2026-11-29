import { describe, expect, it } from 'vitest';
import { LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-es'];
const swap = (text: string) =>
  createPlanner(pack, { level: 1, progress: { staff: 'learning', feel: 'learning', nut: 'learning' }, density: 'high' })(text).map((s) => s.shown);

describe('en-es word list', () => {
  it('has a unique, lowercase source word and a distinct target for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).not.toBe(entry.source);
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('leaves out words whose meaning depends on the sentence, even for a learner who asked for them', () => {
    // "staff" (employees, stick, music), "feel" (verb or noun) and "nut" (food, bolt) have no single right answer.
    expect(swap('The staff will feel it. A nut fell.')).toEqual([]);
  });

  it('leaves out names and adult words that subtitle frequency lists contain', () => {
    for (const word of ['martin', 'dean', 'porn', 'cocaine', 'cunt']) expect(pack.entries.has(word)).toBe(false);
  });

  it.each([
    ['leg', 'pierna'],
    ['people', 'gente'],
    ['card', 'tarjeta'],
    ['bishop', 'obispo'],
    ['house', 'casa'],
    ['weather', 'tiempo'],
  ])('gives the common sense of "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('keeps a usable size at every level', () => {
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });
});
