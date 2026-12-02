import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, restore, SWAP_CLASS } from '../src/lib/dom';
import { PACKS } from '../src/lib/pack';
import { createPlanner, type Swap } from '../src/lib/swap';

function swapPage() {
  const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
  for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
}
const shown = () => [...document.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('swapping a page', () => {
  it('swaps words in prose and keeps the original for hover', () => {
    document.body.innerHTML = '<p>The <b>house</b> was quiet.</p>';
    swapPage();
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('casa');
    expect(el.title).toBe('house');
    expect(document.body.textContent).toBe('The casa was quiet.');
  });

  it('leaves code, form fields, editors, scripts and styles untouched', () => {
    document.body.innerHTML = `
      <code>house</code><pre>house</pre><textarea>house</textarea>
      <div contenteditable="true">house</div><div contenteditable><span>house</span></div>
      <script>var house = 1</script><style>.house{}</style><button>house</button>
      <span aria-hidden="true">house</span><span translate="no">house</span>`;
    const before = document.body.innerHTML;
    swapPage();
    expect(document.body.innerHTML).toBe(before);
  });

  it('does not swap inside words it already swapped', () => {
    document.body.innerHTML = '<p>house</p>';
    swapPage();
    swapPage();
    expect(shown()).toEqual(['casa']);
  });

  it('restores the page exactly, for one word or all of them', () => {
    const pad = ' and so on'.repeat(4);
    const html = `<p>My house${pad} my car${pad} my dog.</p>`;
    document.body.innerHTML = html;
    swapPage();
    expect(shown()).toEqual(['casa', 'coche', 'perro']);
    restore(document.body, 'car');
    expect(shown()).toEqual(['casa', 'perro']);
    restore(document.body);
    expect(document.body.innerHTML).toBe(html);
    expect(document.querySelector('p')!.childNodes).toHaveLength(1);
  });

  it('shows furigana as ruby text, and restores the original with it on or off', () => {
    const html = '<p>The family sat.</p>';
    const swap: Swap = {
      start: 4, end: 10, original: 'family', shown: '家族', learning: false, lang: 'ja',
      entry: { source: 'family', target: '家族', level: 1, reading: 'かぞく' },
    };
    for (const furigana of [false, true]) {
      document.body.innerHTML = html;
      applySwaps(document.querySelector('p')!.firstChild as Text, [swap], { furigana });
      const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
      expect(el.dataset.target).toBe('家族');
      expect(el.dataset.reading).toBe('かぞく');
      const rt = el.querySelector('rt');
      if (furigana) {
        expect(rt!.textContent).toBe('かぞく');
        expect(el.querySelector('ruby')!.firstChild!.textContent).toBe('家族');
        expect(document.body.textContent).toBe('The 家族かぞく sat.');
      } else {
        expect(rt).toBeNull();
        expect(el.textContent).toBe('家族');
        expect(document.body.textContent).toBe('The 家族 sat.');
      }
      restore(document.body);
      expect(document.body.innerHTML).toBe(html);
      expect(document.querySelector('p')!.childNodes).toHaveLength(1);
    }
  });

  it('skips furigana for a word that has no reading', () => {
    document.body.innerHTML = '<p>team</p>';
    const swap: Swap = {
      start: 0, end: 4, original: 'team', shown: 'チーム', learning: false, lang: 'ja',
      entry: { source: 'team', target: 'チーム', level: 1 },
    };
    applySwaps(document.querySelector('p')!.firstChild as Text, [swap], { furigana: true });
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.querySelector('ruby')).toBeNull();
    expect(el.textContent).toBe('チーム');
    expect(el.dataset.target).toBe('チーム');
    expect(el.dataset.reading).toBeUndefined();
  });

  it('finds a text node given on its own, but not one in code', () => {
    document.body.innerHTML = '<p>The house</p><code>the house</code>';
    const [prose, code] = [document.querySelector('p')!.firstChild!, document.querySelector('code')!.firstChild!];
    expect(readableTextNodes(prose)).toEqual([prose]);
    expect(readableTextNodes(code)).toEqual([]);
  });
});
