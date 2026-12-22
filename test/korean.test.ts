import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { hasReadings, LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-ko'];
const hangul = /^[\uac00-\ud7a3]+$/;
const romanized = /^[a-z]+$/;

describe('en-ko word list', () => {
  it('has Hangul targets and Revised Romanization readings at valid levels', () => {
    for (const entry of pack.entries.values()) {
      expect(entry.target, entry.source).toMatch(hangul);
      expect(LEVELS).toContain(entry.level);
      expect(entry.reading, entry.source).toMatch(romanized);
    }
  });

  it('is big enough to read with at every level', () => {
    expect(pack.entries.size).toBeGreaterThan(1500);
    for (const level of LEVELS) {
      expect([...pack.entries.values()].filter((e) => e.level === level).length).toBeGreaterThan(100);
    }
  });

  it.each([
    ['time', '시간', 'sigan'],
    ['people', '사람', 'saram'],
    ['house', '집', 'jip'],
    ['friend', '친구', 'chingu'],
    ['family', '가족', 'gajok'],
  ])('uses the everyday word for "%s"', (word, target, reading) => {
    expect(pack.entries.get(word)).toMatchObject({ target, reading });
  });

  it('matches Spanish partOfSpeech tags', () => {
    const spanish = PACKS['en-es'];
    for (const entry of pack.entries.values()) {
      expect(entry.partOfSpeech, entry.source).toBe(spanish.entries.get(entry.source)?.partOfSpeech);
    }
  });

  it('has readings for the card and reading toggle', () => {
    expect(hasReadings(pack)).toBe(true);
  });

  it('drops overridden words', () => {
    expect(pack.entries.has('lost')).toBe(false);
  });
});

describe('swapping into Korean', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>My friend came home.</p>';
  });

  it('shows the Korean word marked as Korean, with its reading kept for the card', () => {
    const plan = createPlanner(pack, { level: pack.entries.get('friend')!.level, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('친구');
    expect(el.lang).toBe('ko');
    expect(el.dataset.reading).toBe('chingu');
    expect(el.title).toBe('friend');
  });
});
