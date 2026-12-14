import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { hasReadings, LEVELS, PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const pack = PACKS['en-ja'];
const hasJapanese = /[\u3040-\u30ff\u4e00-\u9fff]/;
const kana = /^[\u3040-\u309f\u30a0-\u30ffー]+$/;

describe('en-ja word list', () => {
  it('has Japanese targets, and a kana reading wherever the target uses kanji', () => {
    for (const entry of pack.entries.values()) {
      expect(entry.target).toMatch(hasJapanese);
      expect(LEVELS).toContain(entry.level);
      if (entry.reading) expect(entry.reading).toMatch(kana);
      else expect(entry.target).toMatch(kana);
    }
  });

  it('is big enough to read with at every level', () => {
    expect(pack.entries.size).toBeGreaterThan(1500);
    for (const level of LEVELS) {
      expect([...pack.entries.values()].filter((e) => e.level === level).length).toBeGreaterThan(100);
    }
  });

  it.each([
    ['dog', '犬', 'いぬ'],
    ['house', '家', 'いえ'],
    ['big', '大きい', 'おおきい'],
    ['friend', '友達', 'ともだち'],
    ['world', '世界', 'せかい'],
  ])('uses the everyday word for "%s"', (word, target, reading) => {
    expect(pack.entries.get(word)).toMatchObject({ target, reading });
  });

  it('tags house as a noun and big as an adjective, matching Spanish', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('big')?.partOfSpeech).toBe('adjective');
    const spanish = PACKS['en-es'];
    for (const entry of pack.entries.values()) {
      expect(entry.partOfSpeech, entry.source).toBe(spanish.entries.get(entry.source)?.partOfSpeech);
    }
  });

  it('is the bundled pack that has readings, which is what shows the furigana switch', () => {
    expect(hasReadings(pack)).toBe(true);
    expect(hasReadings(PACKS['en-es'])).toBe(false);
  });

  it('leaves out words that need a different word in context and adult words', () => {
    for (const word of ['business', 'station', 'sex', 'ejaculation', 'condom', 'urine']) {
      expect(pack.entries.has(word)).toBe(false);
    }
  });

  it('uses the reviewed word where levels 4 to 6 had a different sense', () => {
    expect(pack.entries.get('tool')).toMatchObject({ target: '道具', reading: 'どうぐ' });
    expect(pack.entries.get('distinction')).toMatchObject({ target: '区別', reading: 'くべつ' });
    expect(pack.entries.get('physiology')).toMatchObject({ target: '生理学', reading: 'せいりがく' });
    expect(pack.entries.get('execution')).toMatchObject({ target: '実行', reading: 'じっこう' });
    expect(pack.entries.get('password')!.target).toBe('パスワード');
    expect(pack.entries.get('injury')!.target).toBe('けが');
    expect(pack.entries.get('loudspeaker')!.target).toBe('スピーカー');
  });

  it('drops level 4 to 6 matches that are the wrong sense or adult', () => {
    for (const word of ['kindness', 'erection', 'feces', 'yearly', 'fidelity', 'offensive']) {
      expect(pack.entries.has(word)).toBe(false);
    }
  });
});

describe('swapping into Japanese', () => {
  beforeEach(() => {
    document.body.innerHTML = '<p>The dog barked.</p>';
  });

  it('shows the Japanese word marked as Japanese, with its reading kept for the card', () => {
    const plan = createPlanner(pack, { level: pack.entries.get('dog')!.level, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('犬');
    expect(el.lang).toBe('ja');
    expect(el.dataset.reading).toBe('いぬ');
    expect(el.title).toBe('dog');
  });
});
