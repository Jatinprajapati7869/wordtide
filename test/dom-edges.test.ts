import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applySwaps,
  readableTextNodes,
  restore,
  SWAP_CLASS,
  swapElements,
  swapReadable,
  swapTarget,
  visitEmbedded,
} from '../src/lib/dom';
import { PACKS } from '../src/lib/pack';
import { DENSITY, createPlanner, type Swap } from '../src/lib/swap';

const shown = () => [...document.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);

beforeEach(() => {
  document.documentElement.removeAttribute('lang');
  document.body.innerHTML = '';
});

afterEach(() => {
  document.body.innerHTML = '';
});

const jaFamily: Swap = {
  start: 3,
  end: 9,
  original: 'family',
  shown: '家族',
  learning: false,
  lang: 'ja',
  entry: { source: 'family', target: '家族', level: 1, partOfSpeech: 'noun', reading: 'かぞく' },
};

describe('empty inputs and already-swapped text', () => {
  it('leaves a node alone when there is nothing to swap', () => {
    document.body.innerHTML = '<p>The house</p>';
    const html = document.body.innerHTML;
    applySwaps(document.querySelector('p')!.firstChild as Text, []);
    expect(document.body.innerHTML).toBe(html);
    expect(swapReadable(document.body, () => [], { swapped: 0, cap: DENSITY.high.max })).toBe(0);
    expect(shown()).toEqual([]);
  });

  it('does not swap when the page cap is already used up', () => {
    document.body.innerHTML = '<p>The house was quiet.</p>';
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    expect(swapReadable(document.body, plan, { swapped: DENSITY.high.max, cap: DENSITY.high.max })).toBe(0);
    expect(shown()).toEqual([]);
  });

  it('returns no swapped words and restores nothing on an empty tree', () => {
    expect(swapElements(document.body)).toEqual([]);
    expect(() => restore(document.body)).not.toThrow();
    expect(document.body.innerHTML).toBe('');
  });
});

describe('unicode, CJK and special source keys', () => {
  it('swaps a Japanese word next to Latin and CJK punctuation, and restores it', () => {
    document.body.innerHTML = '<p>My family。「家族」</p>';
    applySwaps(document.querySelector('p')!.firstChild as Text, [jaFamily], { furigana: true });
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.dataset.target).toBe('家族');
    expect(el.querySelector('rt')!.textContent).toBe('かぞく');
    expect(document.body.textContent).toBe('My 家族かぞく。「家族」');
    restore(document.body);
    expect(document.body.textContent).toBe('My family。「家族」');
  });

  it('marks a learning word, and still finds a source that needs quoting in a selector', () => {
    const swap: Swap = {
      start: 0,
      end: 3,
      original: 'foo',
      shown: 'bar',
      learning: true,
      lang: 'es',
      entry: { source: 'a"b', target: 'bar', level: 1, partOfSpeech: 'noun' },
    };
    document.body.innerHTML = '<p>foo</p>';
    applySwaps(document.querySelector('p')!.firstChild as Text, [swap]);
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.dataset.state).toBe('learning');
    expect(swapElements(document.body, 'a"b')).toEqual([el]);
    expect(swapElements(document.body, 'missing')).toEqual([]);
  });

  it('still finds that quoted source when CSS.escape is missing', () => {
    const swap: Swap = {
      start: 0,
      end: 3,
      original: 'foo',
      shown: 'bar',
      learning: false,
      lang: 'es',
      entry: { source: 'a"b', target: 'bar', level: 1, partOfSpeech: 'noun' },
    };
    document.body.innerHTML = '<p>foo</p>';
    applySwaps(document.querySelector('p')!.firstChild as Text, [swap]);
    const css = globalThis.CSS;
    Object.defineProperty(globalThis, 'CSS', { configurable: true, value: undefined });
    try {
      expect(swapElements(document.body, 'a"b')).toHaveLength(1);
      restore(document.body, 'a"b');
      expect(shown()).toEqual([]);
      expect(document.body.textContent).toBe('foo');
    } finally {
      Object.defineProperty(globalThis, 'CSS', { configurable: true, value: css });
    }
  });
});

describe('what a click and a walk see', () => {
  it('returns null when the click is not on a swapped word', () => {
    document.body.innerHTML = '<p>The house</p>';
    let found: HTMLElement | null = null;
    document.addEventListener('click', (event) => {
      found = swapTarget(event);
    });
    document.querySelector('p')!.click();
    expect(found).toBeNull();
  });

  it('leaves canvas, noscript and template contents alone', () => {
    document.body.innerHTML = `
      <canvas>house</canvas>
      <noscript>house</noscript>
      <template>house</template>
      <p>The dog</p>`;
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    swapReadable(document.body, plan, { swapped: 0, cap: DENSITY.high.max });
    expect(document.querySelector('canvas')!.textContent).toBe('house');
    expect(document.querySelector('noscript')!.textContent).toBe('house');
    expect(document.querySelector('template')!.content.textContent).toBe('house');
    expect(shown()).toEqual(['perro']);
  });

  // SVG and MathML elements keep lowercase tag names (svg, math). The skip list
  // only has the HTML-style uppercase names, so their text is swapped.
  it.fails('leaves SVG and MathML text alone', () => {
    document.body.innerHTML = `
      <svg><text>The house</text></svg>
      <math><mi>house</mi></math>
      <p>The dog</p>`;
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    swapReadable(document.body, plan, { swapped: 0, cap: DENSITY.high.max });
    expect(document.querySelector('svg')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.querySelector('svg')!.textContent).toBe('The house');
    expect(document.querySelector('math')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(shown()).toEqual(['perro']);
  });

  it('visits each open shadow root and same-origin frame once, and skips a text node', () => {
    document.body.innerHTML = '<div id="host"></div><iframe></iframe><p>plain</p>';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>inside</p>';
    const frame = document.querySelector('iframe')!;
    frame.contentDocument!.body.innerHTML = '<p>frame</p>';
    const seen: string[] = [];
    visitEmbedded(document.body, (node) => {
      seen.push(node.nodeType === Node.DOCUMENT_NODE ? 'frame' : 'shadow');
    });
    expect(seen).toEqual(['shadow', 'frame']);
    expect(() => visitEmbedded(document.querySelector('p')!.firstChild!, () => {
      throw new Error('text nodes are not embedded trees');
    })).not.toThrow();
  });

  it('reads a text node that is the only child of a frame document', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!;
    doc.body.remove();
    doc.documentElement.append('The house');
    expect(readableTextNodes(document.body).map((node) => node.data)).toEqual(['The house']);
  });
});
