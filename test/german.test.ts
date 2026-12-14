import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-de'];
/** Nouns keep one leading capital; adjectives stay lowercase. No article, space, or hyphen. */
const GERMAN_WORD = /^(?:[A-ZÄÖÜ][a-zäöüß]+|[a-zäöüß]{2,})$/;
const swap = (text: string) =>
  createPlanner(pack, {
    level: 1,
    progress: { staff: 'learning', feel: 'learning', nut: 'learning', spring: 'learning' },
    density: 'high',
  })(text).map((s) => s.shown);

describe('en-de word list', () => {
  it('has a unique, lowercase source word and a single German word for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).toMatch(GERMAN_WORD);
      expect(entry.target).not.toBe(entry.source);
      expect(entry.reading).toBeUndefined();
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('leaves out words whose meaning depends on the sentence, even for a learner who asked for them', () => {
    // "staff" (employees, stick, music), "feel" (verb or noun), "nut" (food, bolt) and "spring" (season, water, coil).
    expect(swap('The staff will feel it. A nut fell in the spring.')).toEqual([]);
  });

  it('leaves out names, slurs and adult words that subtitle frequency lists contain', () => {
    for (const word of ['henry', 'lee', 'john', 'porn', 'cocaine', 'cunt', 'nigger']) {
      expect(pack.entries.has(word)).toBe(false);
    }
  });

  it.each([
    ['house', 'Haus'],
    ['people', 'Leute'],
    ['bread', 'Brot'],
    ['friend', 'Freund'],
    ['book', 'Buch'],
    ['time', 'Zeit'],
    ['big', 'groß'],
    ['glove', 'Handschuh'],
    ['tag', 'Etikett'],
  ])('gives the common sense of "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('tags house as a noun and big as an adjective', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('big')?.partOfSpeech).toBe('adjective');
  });

  it('keeps a usable size at every level', () => {
    expect(pack.entries.size).toBeGreaterThanOrEqual(1500);
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });
});

describe('swapping into German', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>The house is big.</p>';
  });

  it('shows the noun with its capital and no article, marked as German', () => {
    const plan = createPlanner(pack, { level: pack.entries.get('house')!.level, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('Haus');
    expect(el.lang).toBe('de');
    expect(el.dataset.reading).toBeUndefined();
    expect(el.title).toBe('house');
  });
});
