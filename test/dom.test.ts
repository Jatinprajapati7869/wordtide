// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, focusAdjacentSwap, hasSwappedWords, readableTextNodes, restore, restoreIfNeeded, SWAP_CLASS, swapReadable, swapTarget } from '../src/lib/dom';
import { PACKS } from '../src/lib/pack';
import { styleShadowRoot, WORD_CSS } from '../src/entrypoints/content/word-css';
import { DENSITY, createPlanner, type Swap } from '../src/lib/swap';

function swapPage() {
  const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
  swapReadable(document.body, plan, { swapped: 0, cap: DENSITY.high.max });
}
const shown = () => [...document.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent);

beforeEach(() => {
  document.documentElement.removeAttribute('lang');
  document.body.innerHTML = '';
});

describe('swapping a page', () => {
  it('swaps words in prose and keeps the original for hover', () => {
    document.body.innerHTML = '<p>The <b>house</b> was quiet.</p>';
    swapPage();
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('casa');
    expect(el.title).toBe('house');
    expect(el.tabIndex).toBe(-1);
    expect(el.getAttribute('role')).toBe('button');
    expect(el.getAttribute('aria-haspopup')).toBe('dialog');
    el.focus();
    expect(document.activeElement).toBe(el);
    expect(document.body.textContent).toBe('The casa was quiet.');
  });

  it('leaves code, form fields, editors, scripts and styles untouched', () => {
    document.body.innerHTML = `
      <code>house</code><pre>house</pre><textarea>house</textarea>
      <div contenteditable="true">house</div><div contenteditable><span>house</span></div>
      <script>var house = 1</script><style>.house{}</style><button>house</button>
      <span aria-hidden="true">house</span><span translate="no">house</span>
      <div hidden>house</div>`;
    const before = document.body.innerHTML;
    swapPage();
    expect(document.body.innerHTML).toBe(before);
  });

  it('skips hidden elements and nested subtrees without spending the page cap', () => {
    document.body.innerHTML = `
      <div hidden>The house</div>
      <div hidden="until-found"><section><p><span>The father</span></p></section></div>
      <p id="visible">The dog</p>`;
    const hiddenLeaf = document.querySelector('span')!.firstChild as Text;
    // Direct text-node check exercises isSkipped() independently of the tree walker's isBlockedElement().
    expect(readableTextNodes(hiddenLeaf)).toEqual([]);
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const budget = { swapped: 0, cap: 1 };
    const count = swapReadable(document.body, plan, budget);
    expect(count).toBe(1);
    expect(budget.swapped).toBe(1);
    expect(document.querySelector('[hidden]')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.querySelector('[hidden="until-found"]')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.getElementById('visible')!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
  });

  it('skips hidden content inside an open shadow root and under a hidden shadow host', () => {
    document.body.innerHTML = '<div id="hidden-host" hidden></div><div id="open-host"></div>';
    const hiddenHostShadow = document.getElementById('hidden-host')!.attachShadow({ mode: 'open' });
    hiddenHostShadow.innerHTML = '<p>The house</p>';
    const openHostShadow = document.getElementById('open-host')!.attachShadow({ mode: 'open' });
    openHostShadow.innerHTML = '<div hidden><p>The father</p></div><p id="shown">The dog</p>';
    swapPage();
    expect(hiddenHostShadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(hiddenHostShadow.textContent).toBe('The house');
    expect(openHostShadow.querySelector('[hidden]')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(openHostShadow.getElementById('shown')!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
  });

  it('skips inert elements, nested subtrees, and embedded trees without spending the page cap', () => {
    document.body.innerHTML = `
      <div id="inert-bg" inert><section><p><span>The house</span></p></section></div>
      <div id="inert-host" inert></div>
      <div id="open-host-inert"></div>
      <p id="dialog-text">The dog</p>`;
    const inertLeaf = document.querySelector('#inert-bg span')!.firstChild as Text;
    // Direct text-node check exercises isSkipped() independently of isBlockedElement().
    expect(readableTextNodes(inertLeaf)).toEqual([]);
    const inertHostShadow = document.getElementById('inert-host')!.attachShadow({ mode: 'open' });
    inertHostShadow.innerHTML = '<p>The father</p>';
    const openHostShadow = document.getElementById('open-host-inert')!.attachShadow({ mode: 'open' });
    openHostShadow.innerHTML = '<div inert><p>The father</p></div><p id="shadow-visible">The house</p>';
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const budget = { swapped: 0, cap: 2 };
    const count = swapReadable(document.body, plan, budget);
    expect(count).toBe(1);
    expect(budget.swapped).toBe(1);
    expect(document.getElementById('inert-bg')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(inertHostShadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(openHostShadow.querySelector('[inert]')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(openHostShadow.getElementById('shadow-visible')!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
    expect(document.getElementById('dialog-text')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('skips an inert subtree that has a visible sibling word with enough spacing', () => {
    document.body.innerHTML = `
      <div inert><p>The house was quiet and calm for a long while today.</p></div>
      <p id="dialog-text">The dog ran far away down the quiet road this morning.</p>`;
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const budget = { swapped: 0, cap: 1 };
    const count = swapReadable(document.body, plan, budget);
    expect(count).toBe(1);
    expect(budget.swapped).toBe(1);
    expect(document.querySelector('[inert]')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.getElementById('dialog-text')!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
  });

  it('does not swap a capitalised name alone in an inline element mid-sentence', () => {
    document.body.innerHTML = '<p>My sister <b>Grace</b> called me.</p>' +
      '<p>Read more about <a href="/faith">Faith</a> in the series.</p>' +
      '<p>A note by <span>Rose</span> about the trip.</p>';
    swapPage();
    expect(shown()).toEqual([]);
  });

  it('still swaps the first word of a paragraph, heading and list item', () => {
    const check = (html: string) => {
      document.body.innerHTML = html;
      swapPage();
      return shown();
    };
    expect(check('<h2>Houses for sale</h2>')).toEqual(['Casas']);
    expect(check('<p>Houses are cheap.</p>')).toEqual(['Casas']);
    expect(check('<ul><li>Houses here</li></ul>')).toEqual(['Casas']);
  });

  it('treats text in a styled block as the start of a block', () => {
    document.body.innerHTML = '<span style="display:block">Houses</span><span> are</span>';
    swapPage();
    expect(shown()).toEqual(['Casas']);
  });

  it('starts a sentence inside a shadow root on its own', () => {
    document.body.innerHTML = '<p>My sister <b>Grace</b> <span id="host"></span></p>';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>Houses for sale</p>';
    swapPage();
    expect([...shadow.querySelectorAll(`.${SWAP_CLASS}`)].map((el) => el.textContent)).toEqual(['Casas']);
  });

  it('does not swap English text inside a word that is already swapped', () => {
    document.body.innerHTML = `<p><span class="${SWAP_CLASS}">The house</span> and the dog</p>`;
    swapPage();
    swapPage();
    const words = [...document.querySelectorAll(`.${SWAP_CLASS}`)];
    expect(words.map((el) => el.textContent)).toEqual(['The house', 'perro']);
    expect(words[0]!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('swaps prose next to inline code, but not inside it', () => {
    for (const tag of ['code', 'kbd', 'samp', 'var']) {
      document.body.innerHTML = `<p>The <${tag}>house</${tag}> and the dog</p>`;
      swapPage();
      expect(document.querySelector(tag)!.textContent).toBe('house');
      expect(document.querySelector(tag)!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(shown()).toEqual(['perro']);
    }
  });

  it('swaps prose next to a pre block, but not inside it', () => {
    document.body.innerHTML = '<pre>house</pre><p>The dog</p>';
    swapPage();
    expect(document.querySelector('pre')!.textContent).toBe('house');
    expect(document.querySelector('pre')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(shown()).toEqual(['perro']);
  });

  it('leaves input values, textarea content and select options alone', () => {
    document.body.innerHTML = `
      <input value="house">
      <textarea>house</textarea>
      <select><option>The house</option></select>
      <p>The dog</p>`;
    swapPage();
    expect(document.querySelector('input')!.value).toBe('house');
    expect(document.querySelector('textarea')!.value).toBe('house');
    expect(document.querySelector('textarea')!.textContent).toBe('house');
    expect(document.querySelector('option')!.textContent).toBe('The house');
    expect(document.querySelector('option')!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(document.querySelectorAll(`.${SWAP_CLASS}`)).toHaveLength(1);
    expect(shown()).toEqual(['perro']);
  });

  it('skips editors, including plaintext-only, and still swaps contenteditable="false"', () => {
    document.body.innerHTML = `
      <div id="on" contenteditable="true">house</div>
      <div id="plain" contenteditable="plaintext-only">house</div>
      <div id="off" contenteditable="false">The dog</div>`;
    swapPage();
    const editable = document.getElementById('on')!;
    const plaintext = document.getElementById('plain')!;
    const locked = document.getElementById('off')!;
    expect(editable.textContent).toBe('house');
    expect(editable.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(plaintext.textContent).toBe('house');
    expect(plaintext.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(locked.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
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

  it('puts leftover swapped words back on a first visit after an extension update', () => {
    document.body.innerHTML = `<p>The <span class="${SWAP_CLASS}" data-original="house">casa</span> was quiet.</p>`;
    expect(hasSwappedWords(document.body)).toBe(true);
    restoreIfNeeded(false, document.body);
    expect(hasSwappedWords(document.body)).toBe(false);
    expect(document.body.textContent).toBe('The house was quiet.');
  });

  it('does not restore on a first visit when the page has no leftover swaps', () => {
    const html = '<p>The house was quiet.</p>';
    document.body.innerHTML = html;
    restoreIfNeeded(false, document.body);
    expect(hasSwappedWords(document.body)).toBe(false);
    expect(document.body.innerHTML).toBe(html);
  });

  it('shows furigana as ruby text, and restores the original with it on or off', () => {
    const html = '<p>The family sat.</p>';
    const swap: Swap = {
      start: 4, end: 10, original: 'family', shown: '家族', learning: false, lang: 'ja',
      entry: { source: 'family', target: '家族', level: 1, partOfSpeech: 'noun', reading: 'かぞく' },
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
      entry: { source: 'team', target: 'チーム', level: 1, partOfSpeech: 'noun' },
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

  it('stops walking a long page once the cap is filled', () => {
    const para = '<p>The house was quiet and the family sat by the river.</p>';
    document.body.innerHTML = `${para.repeat(30)}<p id="late">The father waited by the water.</p>${para.repeat(200)}`;
    const late = document.getElementById('late')!.firstChild as Text;
    let reads = 0;
    const watch = (target: Text, prop: 'data' | 'nodeValue') => {
      const desc =
        Object.getOwnPropertyDescriptor(CharacterData.prototype, prop) ??
        Object.getOwnPropertyDescriptor(Node.prototype, prop);
      if (!desc?.get) return;
      Object.defineProperty(target, prop, {
        configurable: true,
        get() {
          reads++;
          return desc.get!.call(this);
        },
      });
    };
    watch(late, 'data');
    watch(late, 'nodeValue');
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    swapReadable(document.body, plan, { swapped: 0, cap: 2 });
    expect(document.querySelectorAll(`.${SWAP_CLASS}`)).toHaveLength(2);
    expect(reads).toBe(0);
  });
});

describe('declared text language', () => {
  it.each(['de', 'fr-CA', 'ja'])('leaves a page marked %s unchanged', (lang) => {
    document.documentElement.lang = lang;
    document.body.innerHTML = '<p>The house.</p>';
    swapPage();
    expect(shown()).toEqual([]);
  });

  it.each([null, 'en', 'en-GB', 'EN-us', '', 'und', 'not_a_tag'])(
    'continues to swap when the language is %s', (lang) => {
      if (lang !== null) document.documentElement.lang = lang;
      document.body.innerHTML = '<p>The house.</p>';
      swapPage();
      expect(shown()).toEqual(['casa']);
    },
  );

  it('uses the nearest declaration and still obeys other skip rules', () => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = `
      <p>The house.</p>
      <span lang="fr">foreign <b>quote</b>
        <span lang="en-GB">English again</span>
        <span lang="">unknown here</span>
        <span lang="und">unspecified here</span>
        <code lang="en">code</code>
      </span>`;
    expect(readableTextNodes(document.body).map((text) => text.data.trim())).toEqual([
      'The house.', 'English again', 'unknown here', 'unspecified here',
    ]);
  });

  it('uses the host language in open shadow roots unless a nearer tag overrides it', () => {
    document.body.innerHTML = '<div id="host" lang="fr"></div>';
    const root = document.getElementById('host')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<p>foreign prose</p><p lang="en">English prose</p>';
    expect(readableTextNodes(document.body).map((text) => text.data)).toEqual(['English prose']);
  });

  it('uses the same-origin frame language independently of the outer document', () => {
    document.documentElement.lang = 'de';
    document.body.innerHTML = '<p>outer prose</p><iframe></iframe>';
    const doc = document.querySelector('iframe')!.contentDocument!;
    doc.documentElement.lang = 'en';
    doc.body.innerHTML = '<p>English frame</p><p lang="ja">foreign quote</p>';
    expect(readableTextNodes(document.body).map((text) => text.data)).toEqual(['English frame']);
    document.documentElement.lang = 'en';
    doc.documentElement.lang = 'ja';
    expect(readableTextNodes(document.body).map((text) => text.data)).toEqual(['outer prose']);
  });
});

describe('shadow roots and frames', () => {
  const textOf = (root: ParentNode) => readableTextNodes(root).map((node) => node.data);

  it('reads an open shadow root in page order and swaps inside it', () => {
    document.body.innerHTML = '<p>one house</p><div id="host"></div><p>two dog</p>';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>three father</p>';
    expect(textOf(document.body)).toEqual(['one house', 'three father', 'two dog']);
    swapPage();
    // "house" swaps, so "father" in the shadow root is still inside the gap. Spacing does not restart there.
    expect(document.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
    expect(shadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    document.body.innerHTML = '<div id="only"></div>';
    const only = document.getElementById('only')!.attachShadow({ mode: 'open' });
    only.innerHTML = '<p>The father</p>';
    swapPage();
    expect(only.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('padre');
  });

  it('draws furigana inside an open shadow root', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>family</p>';
    const plan = createPlanner(PACKS['en-ja'], { level: 1, progress: { family: 'learning' }, density: 'high' });
    swapReadable(document.body, plan, { swapped: 0, cap: DENSITY.high.max }, { furigana: true });
    const el = shadow.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.dataset.target).toBe('家族');
    expect(el.querySelector('rt')?.textContent).toBe('かぞく');
    expect(el.querySelector('ruby')?.firstChild?.textContent).toBe('家族');
  });

  it('leaves a closed shadow root untouched', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const closed = host.attachShadow({ mode: 'closed' });
    closed.innerHTML = '<p>The house</p>';
    const before = closed.innerHTML;
    expect(() => swapPage()).not.toThrow();
    expect(closed.innerHTML).toBe(before);
    expect(closed.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(host.shadowRoot).toBeNull();
  });

  it('reads a same-origin frame in page order and swaps inside it', () => {
    document.body.innerHTML = '<p>one house</p>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>two father</p>';
    document.body.insertAdjacentHTML('beforeend', '<p>three dog</p>');
    expect(textOf(document.body)).toEqual(['one house', 'two father', 'three dog']);
    swapPage();
    // The frame continues the page's spacing, so "father" does not swap again on its own.
    expect(document.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('swaps text in a frame inside an open shadow root', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const frame = document.createElement('iframe');
    shadow.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The house</p>';
    expect(textOf(document.body)).toEqual(['The house']);
    swapPage();
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
  });

  it('leaves a cross-origin frame alone and still swaps the rest of the page', () => {
    document.body.innerHTML = '<p>The house</p>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const inner = frame.contentDocument!;
    inner.body.innerHTML = '<p>The father</p>';
    const before = inner.body.innerHTML;
    Object.defineProperty(frame, 'contentDocument', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
    expect(() => swapPage()).not.toThrow();
    expect(document.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
    expect(inner.body.innerHTML).toBe(before);
  });

  it('ignores code, fields and editable text inside a shadow root and a frame', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<code>house</code><pre>house</pre><input value="house and garden"><div contenteditable="true">house</div>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<code>house</code><input value="house and garden"><div contenteditable="true">house</div><p>The dog</p>';
    const shadowBefore = shadow.innerHTML;
    const frameBefore = frame.contentDocument!.body.innerHTML;
    swapPage();
    expect(shadow.innerHTML).toBe(shadowBefore);
    expect(shadow.querySelector('input')!.value).toBe('house and garden');
    expect(frame.contentDocument!.querySelector('code')!.textContent).toBe('house');
    expect(frame.contentDocument!.querySelector('input')!.value).toBe('house and garden');
    expect(frame.contentDocument!.querySelector('[contenteditable]')!.textContent).toBe('house');
    expect(frame.contentDocument!.body.innerHTML).not.toBe(frameBefore);
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
  });

  it('skips a shadow root whose host sits in code, an editor, or translate="no"', () => {
    document.body.innerHTML = '<div id="no" translate="no"></div><div id="edit" contenteditable="true"></div><pre id="code"></pre>';
    for (const id of ['no', 'edit', 'code']) {
      const host = document.createElement('span');
      document.getElementById(id)!.append(host);
      host.attachShadow({ mode: 'open' }).innerHTML = '<p>The house</p>';
    }
    swapPage();
    for (const id of ['no', 'edit', 'code']) {
      const shadow = document.getElementById(id)!.querySelector('span')!.shadowRoot!;
      expect(shadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(shadow.textContent).toBe('The house');
    }
  });

  it('skips hidden, aria-hidden, and translate="no" iframes while swapping normal sibling iframes', () => {
    const blockedAttrs: [string, string][] = [
      ['hidden', ''],
      ['aria-hidden', 'true'],
      ['translate', 'no'],
    ];
    const blockedFrames = blockedAttrs.map(([name, value]) => {
      const frame = document.createElement('iframe');
      frame.setAttribute(name, value);
      document.body.append(frame);
      frame.contentDocument!.body.innerHTML = '<p>The house</p>';
      return frame;
    });
    const normal = document.createElement('iframe');
    document.body.append(normal);
    normal.contentDocument!.body.innerHTML = '<p>The dog</p>';

    expect(textOf(document.body)).toEqual(['The dog']);
    for (const frame of blockedFrames) {
      expect(textOf(frame as unknown as ParentNode)).toEqual([]);
    }

    swapPage();
    for (const frame of blockedFrames) {
      expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(frame.contentDocument!.body.textContent).toBe('The house');
    }
    expect(normal.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
  });

  it('skips an iframe nested inside a blocked ancestor', () => {
    document.body.innerHTML = '<div id="h" hidden></div><div id="a" aria-hidden="true"></div><div id="t" translate="no"></div>';
    for (const id of ['h', 'a', 't']) {
      const frame = document.createElement('iframe');
      document.getElementById(id)!.append(frame);
      frame.contentDocument!.body.innerHTML = '<p>The house</p>';
    }
    expect(textOf(document.body)).toEqual([]);
    swapPage();
    for (const id of ['h', 'a', 't']) {
      const frame = document.getElementById(id)!.querySelector('iframe')!;
      expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(frame.contentDocument!.body.textContent).toBe('The house');
    }
  });

  it('does not restart spacing in each frame, and stops at one page cap', () => {
    for (const word of ['house', 'father', 'mother', 'book', 'water']) {
      const frame = document.createElement('iframe');
      document.body.append(frame);
      frame.contentDocument!.body.textContent = word;
    }
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const budget = { swapped: 0, cap: DENSITY.high.max };
    swapReadable(document.body, plan, budget);
    const swapped = [...document.querySelectorAll('iframe')].filter((frame) => frame.contentDocument!.querySelector(`.${SWAP_CLASS}`));
    expect(swapped).toHaveLength(1);
    expect(budget.swapped).toBe(1);

    document.body.innerHTML = '';
    const chunk = 'The house stood by the river while a friend told a story about the family dog and the car. ';
    for (let i = 0; i < 5; i++) {
      const frame = document.createElement('iframe');
      document.body.append(frame);
      frame.contentDocument!.body.innerHTML = `<p>${chunk.repeat(40)}</p>`;
    }
    const shared = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    const page = { swapped: 0, cap: DENSITY.high.max };
    swapReadable(document.body, shared, page);
    const total = [...document.querySelectorAll('iframe')].reduce(
      (sum, frame) => sum + frame.contentDocument!.querySelectorAll(`.${SWAP_CLASS}`).length,
      0,
    );
    expect(page.swapped).toBe(DENSITY.high.max);
    expect(total).toBe(DENSITY.high.max);
  });

  it('restores swaps inside a shadow root and a frame', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>The house</p>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameText = 'one two three four five six seven eight nine ten The dog';
    frame.contentDocument!.body.innerHTML = `<p>${frameText}</p>`;
    swapPage();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('casa');
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)?.textContent).toBe('perro');
    restore(document.body);
    expect(shadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(shadow.textContent).toBe('The house');
    expect(frame.contentDocument!.querySelector(`.${SWAP_CLASS}`)).toBeNull();
    expect(frame.contentDocument!.body.textContent).toBe(frameText);
  });

  it('detects and restores leftover swapped words inside an open shadow root', () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `<p>The <span class="${SWAP_CLASS}" data-original="house">casa</span> was quiet.</p>`;
      expect(hasSwappedWords(document.body)).toBe(true);
      restoreIfNeeded(false, document.body);
      expect(hasSwappedWords(document.body)).toBe(false);
      expect(shadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(shadow.textContent).toBe('The house was quiet.');
    } finally {
      host.remove();
    }
  });

  it('detects and restores leftover swapped words inside a same-origin frame', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      doc.body.innerHTML = `<p>The <span class="${SWAP_CLASS}" data-original="dog">perro</span> barked.</p>`;
      expect(hasSwappedWords(document.body)).toBe(true);
      restoreIfNeeded(false, document.body);
      expect(hasSwappedWords(document.body)).toBe(false);
      expect(doc.querySelector(`.${SWAP_CLASS}`)).toBeNull();
      expect(doc.body.textContent).toBe('The dog barked.');
    } finally {
      frame.remove();
    }
  });

  it('finds a clicked word inside an open shadow root', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>The house</p>';
    swapPage();
    const word = shadow.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    let found: HTMLElement | null = null;
    document.addEventListener('click', (event) => {
      found = swapTarget(event);
    });
    word.click();
    expect(found).toBe(word);
  });

  it('does not swap the card or text inside its shadow root', () => {
    const card = document.createElement('wordtide-card');
    document.body.append(card);
    const shadow = card.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<p>The house</p>';
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentDocument!.body.innerHTML = '<p>The dog</p>';
    swapPage();
    expect(shadow.querySelector(`.${SWAP_CLASS}`)).toBeNull();
  });

  it('keeps the shadow-root stylesheet equal to the page stylesheet', () => {
    const pageCss = readFileSync('src/entrypoints/content/style.css', 'utf8') as string;
    const normalize = (css: string) =>
      css
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .trim();
    expect(normalize(WORD_CSS)).toBe(normalize(pageCss));
    expect(WORD_CSS).toContain('.wordtide-word ruby');
    expect(WORD_CSS).toContain('.wordtide-word rt');
  });

  it('puts the furigana rules into an open shadow root', () => {
    document.body.innerHTML = '<div id="host"></div>';
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    styleShadowRoot(shadow);
    const sheet = shadow.adoptedStyleSheets?.[0];
    const css = sheet
      ? [...sheet.cssRules].map((rule) => rule.cssText).join('\n')
      : (shadow.querySelector('style')?.textContent ?? '');
    expect(css).toContain('.wordtide-word ruby');
    expect(css).toContain('.wordtide-word rt');
  });
});

describe('keyboard navigation between swapped words', () => {
  it('moves forward and backward across swapped words and wraps at both ends', () => {
    const pad = ' and so on'.repeat(4);
    document.body.innerHTML = `<p>My house${pad} my car${pad} my dog.</p>`;
    swapPage();
    const words = [...document.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}`)];
    expect(words).toHaveLength(3);

    expect(focusAdjacentSwap(document.body, 'next')).toBe(words[0]);
    expect(document.activeElement).toBe(words[0]);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(words[1]);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(words[2]);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(words[0]);

    expect(focusAdjacentSwap(document.body, 'prev')).toBe(words[2]);
    expect(document.activeElement).toBe(words[2]);
    expect(focusAdjacentSwap(document.body, 'prev')).toBe(words[1]);
  });

  it('starts at the last word when navigating backward with no word focused', () => {
    const pad = ' and so on'.repeat(4);
    document.body.innerHTML = `<p>My house${pad} my car.</p>`;
    swapPage();
    const words = [...document.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}`)];
    expect(focusAdjacentSwap(document.body, 'prev')).toBe(words[words.length - 1]);
  });

  it('navigates into open shadow roots and same-origin iframes in document order', () => {
    const pad = ' and so on'.repeat(4);
    document.body.innerHTML = `<p>My house${pad}</p><div id="host"></div><iframe></iframe><p>${pad} my dog.</p>`;
    const shadow = document.getElementById('host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<p>My car${pad}</p>`;
    const frame = document.querySelector('iframe')!;
    frame.contentDocument!.body.innerHTML = `<p>My father${pad}</p>`;

    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) {
      applySwaps(node, plan(node.data));
    }

    const first = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    const inShadow = shadow.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    const inFrame = frame.contentDocument!.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    const last = [...document.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}`)].pop()!;

    expect(focusAdjacentSwap(document.body, 'next')).toBe(first);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(inShadow);
    expect(shadow.activeElement).toBe(inShadow);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(inFrame);
    expect(frame.contentDocument!.activeElement).toBe(inFrame);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(last);
    expect(document.activeElement).toBe(last);
  });

  it('discovers dynamically inserted words and skips hidden or disconnected ones', () => {
    document.body.innerHTML = '<p>The house</p><p hidden>The car</p><p aria-hidden="true">The book</p><p id="css-hidden" style="display: none">The water</p>';
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    for (const text of [
      document.querySelector('p')!.firstChild as Text,
      document.querySelector('[hidden]')!.firstChild as Text,
      document.querySelector('[aria-hidden="true"]')!.firstChild as Text,
      document.getElementById('css-hidden')!.firstChild as Text,
    ]) {
      applySwaps(text, [{ start: 4, end: text.data.length, original: 'x', shown: 'y', entry: { source: 'x', target: 'y', level: 1, partOfSpeech: 'noun' }, learning: false, lang: 'es' }]);
    }

    const dynamic = document.createElement('p');
    dynamic.textContent = 'The dog';
    document.body.append(dynamic);
    applySwaps(dynamic.firstChild as Text, plan(dynamic.textContent));

    const first = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    const second = dynamic.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;

    expect(focusAdjacentSwap(document.body, 'next')).toBe(first);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(second);
    expect(focusAdjacentSwap(document.body, 'next')).toBe(first);
  });

  it('does not interrupt typing in inputs, textareas, contenteditable, or an open card', () => {
    document.body.innerHTML = '<p>The house</p><input id="in" /><textarea id="ta"></textarea><div id="ed" contenteditable="true">edit</div><wordtide-card></wordtide-card>';
    swapPage();

    for (const id of ['in', 'ta', 'ed']) {
      const el = document.getElementById(id)!;
      el.focus();
      expect(focusAdjacentSwap(document.body, 'next')).toBeNull();
      expect(document.activeElement).toBe(el);
    }

    const cardHost = document.querySelector('wordtide-card')!;
    const cardRoot = cardHost.attachShadow({ mode: 'open' });
    const btn = document.createElement('button');
    cardRoot.append(btn);
    btn.focus();
    expect(focusAdjacentSwap(document.body, 'next')).toBeNull();
    expect(cardRoot.activeElement).toBe(btn);
  });
});