import { describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-nl'];
const DUTCH_WORD = /^[a-záàäâçéèëêíìïîóòöôúùüûÿ]{2,}$/;

describe('English to Dutch', () => {
  it('supplies a substantial list for all six levels with bare Dutch words', () => {
    const entries = [...pack.entries.values()];
    for (const level of LEVELS) {
      expect(entries.filter(entry => entry.level === level).length).toBeGreaterThanOrEqual(300);
    }
    for (const entry of entries) {
      expect(entry.target).toMatch(DUTCH_WORD);
      expect(entry.target).not.toBe(entry.source);
      expect(['noun', 'adjective']).toContain(entry.partOfSpeech);
    }
  });

  it.each([
    ['people', 'mensen'],
    ['house', 'huis'],
    ['bread', 'brood'],
    ['door', 'deur'],
    ['society', 'samenleving'],
    ['sick', 'ziek'],
    ['package', 'pak'],
    ['pity', 'medelijden'],
    ['party', 'feest'],
    ['button', 'knop'],
    ['sister', 'zus'],
    ['campaign', 'campagne'],
    ['bone', 'bot'],
    ['critical', 'kritisch'],
  ])('translates %s as %s', (source, target) => {
    expect(pack.entries.get(source)?.target).toBe(target);
  });

  it('excludes names, sensitive entries, and known false friends', () => {
    for (const word of ['john', 'cocaine', 'orgasm', 'asshole', 'minutes', 'nigger', 'poker', 'frightened', 'mine', 'means', 'camera', 'rest', 'honey', 'engaged', 'stock', 'ace', 'chick', 'trusty', 'willy', 'erotic', 'vaginal', 'lunatic', 'dime']) {
      expect(pack.entries.has(word)).toBe(false);
    }
  });

  it('marks a real Dutch swap with the correct language', () => {
    document.body.innerHTML = '<p>The house.</p>';
    const plan = createPlanner(pack, { level: 1, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const swap = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`);
    expect(swap?.textContent).toBe('huis');
    expect(swap?.lang).toBe('nl');
  });
});
