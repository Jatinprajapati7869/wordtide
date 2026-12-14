import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { pluralizeFrench } from '../src/lib/plurals';
import { LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-fr'];
const swap = (text: string) =>
  createPlanner(pack, {
    level: 1,
    progress: { staff: 'learning', feel: 'learning', nut: 'learning', course: 'learning', film: 'learning' },
    density: 'high',
  })(text).map((s) => s.shown);

describe('en-fr word list', () => {
  it('has a unique, lowercase source word and a distinct single French word for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).toBe(entry.target.toLowerCase());
      expect(entry.target).not.toBe(entry.source);
      expect(entry.target).not.toMatch(/[\s'-]/);
      expect(entry.reading).toBeUndefined();
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('leaves out words whose meaning depends on the sentence, even for a learner who asked for them', () => {
    // "staff", "feel" and "nut" have no single right answer. "course" and "film" would show the wrong French word.
    expect(swap('The staff will feel it. A nut fell. Of course the film was good.')).toEqual([]);
  });

  it('leaves out names and adult words that subtitle frequency lists contain', () => {
    for (const word of ['martin', 'dean', 'porn', 'cocaine', 'cunt']) expect(pack.entries.has(word)).toBe(false);
  });

  it.each([
    ['house', 'maison'],
    ['people', 'gens'],
    ['time', 'temps'],
    ['car', 'voiture'],
    ['bread', 'pain'],
    ['library', 'bibliothèque'],
    ['pain', 'douleur'],
    ['office', 'bureau'],
    ['bishop', 'évêque'],
    ['cup', 'tasse'],
    ['weather', 'temps'],
    ['chair', 'chaise'],
  ])('gives the common sense of "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('tags house as a noun and big as an adjective', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('big')?.partOfSpeech).toBe('adjective');
  });

  it('keeps a usable size at every level', () => {
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });
});

describe('swapping into French', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>The house is quiet.</p>';
  });

  it('shows the bare French word, marked as French, with no reading', () => {
    const plan = createPlanner(pack, { level: 1, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('maison');
    expect(el.lang).toBe('fr');
    expect(el.dataset.reading).toBeUndefined();
    expect(el.title).toBe('house');
  });
});

describe('French noun plurals', () => {
  const plan = (word: string, level: 1 | 2 = 1) =>
    createPlanner(pack, { level, progress: {}, density: 'high' })(word);

  it('uses the singular entry and keeps invariant nouns unchanged', () => {
    expect(plan('houses').map((item) => [item.shown, item.entry.source])).toEqual([['maisons', 'house']]);
    expect(plan('noses').map((item) => item.shown)).toEqual(['nez']);
    expect(plan('months').map((item) => item.shown)).toEqual(['mois']);
    expect(pluralizeFrench('prix')).toBe('prix');
  });

  it('renders the plural on the page and keeps the singular learning key', () => {
    document.body.innerHTML = '<p>These houses are quiet.</p>';
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('maisons');
    expect(el.lang).toBe('fr');
    expect(el.title).toBe('houses');
  });

  it('does not guess at exceptional endings or irregular stems', () => {
    expect(plan('castles', 2)).toEqual([]);
    expect(plan('skies')).toEqual([]);
    for (const word of ['journal', 'travail', 'tuyau', 'jeu', 'bijou', 'monsieur', 'œil']) {
      expect(pluralizeFrench(word)).toBeNull();
    }
  });
});
