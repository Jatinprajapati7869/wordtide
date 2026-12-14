import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-it'];
/** One lowercase Italian word with its accents: no article, space, hyphen or apostrophe. */
const ITALIAN_WORD = /^[a-zàèéìíîòóùú]{2,}$/;
const swap = (text: string) =>
  createPlanner(pack, {
    level: 1,
    progress: { cell: 'learning', stage: 'learning', trial: 'learning', facility: 'learning', belief: 'learning' },
    density: 'high',
  })(text).map((s) => s.shown);

describe('en-it word list', () => {
  it('has a unique, lowercase source word and a single Italian word for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).toMatch(ITALIAN_WORD);
      expect(entry.target).not.toBe(entry.source);
      expect(entry.reading).toBeUndefined();
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('leaves out words that would show the wrong Italian word, even for a learner who asked for them', () => {
    // "cell", "stage" and "trial" have several common senses. "facility" and "belief" have false friends
    // (facilità is "ease", credenza is a sideboard).
    expect(swap('A cell, a stage, a trial, a facility and a belief.')).toEqual([]);
  });

  it('leaves out names, slurs and adult words that subtitle frequency lists contain', () => {
    for (const word of ['henry', 'charlotte', 'porn', 'cocaine', 'cunt', 'nigger', 'penis', 'orgasm']) {
      expect(pack.entries.has(word)).toBe(false);
    }
  });

  it.each([
    ['house', 'casa'],
    ['people', 'gente'],
    ['door', 'porta'],
    ['dad', 'papà'],
    ['accident', 'incidente'],
    ['bread', 'pane'],
    ['library', 'biblioteca'],
    ['world', 'mondo'],
    ['friend', 'amico'],
    ['news', 'notizie'],
  ])('gives the common sense of "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('tags house as a noun and small as an adjective', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('small')?.partOfSpeech).toBe('adjective');
  });

  it('keeps a usable size at every level', () => {
    expect(pack.entries.size).toBeGreaterThanOrEqual(1500);
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });
});

describe('swapping into Italian', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>The house is quiet.</p>';
  });

  it('shows the bare Italian word, marked as Italian, with no reading', () => {
    const plan = createPlanner(pack, { level: pack.entries.get('house')!.level, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('casa');
    expect(el.lang).toBe('it');
    expect(el.dataset.reading).toBeUndefined();
    expect(el.title).toBe('house');
  });
});
