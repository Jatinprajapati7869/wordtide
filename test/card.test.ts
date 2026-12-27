import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindCard, createCard } from '../src/entrypoints/content/card';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { PACKS, type PackId } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

function swapHtml(root: ParentNode & { innerHTML: string }, html: string, packId: PackId = 'en-es'): HTMLElement {
  root.innerHTML = html;
  const plan = createPlanner(PACKS[packId], { level: 1, progress: {}, density: 'high' });
  for (const node of readableTextNodes(root)) applySwaps(node, plan(node.data));
  return root.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
}

function swapSingleWord(packId: PackId, word: string): HTMLElement {
  return swapHtml(document.body, `<p>${word}</p>`, packId);
}

function press(target: EventTarget, key: string, extra: KeyboardEventInit = {}) {
  return target.dispatchEvent(new KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true, composed: true, ...extra,
  }));
}

function cardDialog(scope: Document) {
  return scope.querySelector('wordtide-card')!.shadowRoot!.querySelector<HTMLElement>('.card')!;
}

function cardRoot(scope: Document) {
  return scope.querySelector('wordtide-card')!.shadowRoot!;
}

function frameDoc() {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame.contentDocument!;
}

class FakeUtterance {
  text: string;
  lang = '';
  voice: { lang: string; name: string } | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function mockSpeech(voices: Array<{ lang: string; name: string }>) {
  const speak = vi.fn();
  const cancel = vi.fn();
  const listeners = new Map<string, Array<() => void>>();
  const speech = {
    getVoices: () => voices,
    speak,
    cancel,
    addEventListener: (type: string, fn: () => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: FakeUtterance });
  return { speak, cancel, speech, listeners, voices };
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
});

afterEach(() => {
  delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  delete (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
});

describe('word card', () => {
  it('shows target, original, and reading when present, and hides reading when absent', () => {
    const card = createCard(async () => {});

    const jaWord = swapSingleWord('en-ja', 'time');
    card.show(jaWord);

    const host = document.querySelector('wordtide-card')!;
    const root = host.shadowRoot!;
    expect(root.querySelector('.target')!.textContent).toBe(jaWord.textContent);
    expect(root.querySelector('.original')!.textContent).toBe('time');
    expect(root.querySelector('.hd .lang')!.textContent).toBe('Japanese');
    const readingEl = root.querySelector<HTMLElement>('.reading')!;
    expect(readingEl.textContent).toBe('じかん');
    expect(readingEl.hidden).toBe(false);

    const esWord = swapSingleWord('en-es', 'house');
    card.show(esWord);

    expect(root.querySelector('.target')!.textContent).toBe('casa');
    expect(root.querySelector('.original')!.textContent).toBe('house');
    expect(root.querySelector('.hd .lang')!.textContent).toBe('Spanish');
    expect(readingEl.hidden).toBe(true);
    expect(readingEl.textContent).toBe('');
  });

  it.each([
    ['en-es', 'house', 'casa', 'es'],
    ['en-ja', 'time', '時間', 'ja'],
  ] as const)('links to a prefilled wrong-swap report for %s', (packId, english, shown, language) => {
    const card = createCard(async () => {});
    card.show(swapSingleWord(packId, english));

    const root = cardRoot(document);
    const link = root.querySelector<HTMLAnchorElement>('.report-swap')!;
    const url = new URL(link.href);
    expect(link.textContent).toBe('Wrong swap?');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(url.origin + url.pathname).toBe('https://github.com/Jatinprajapati7869/wordtide/issues/new');
    expect(Object.fromEntries(url.searchParams)).toEqual({ template: 'wrong_translation.yml', word: english, shown, language });
  });

  it('encodes the two words without adding query parameters', () => {
    const card = createCard(async () => {});
    const word = swapSingleWord('en-es', 'house');
    word.dataset.original = 'house & garden';
    word.dataset.target = 'hogar&sentence=private';
    card.show(word);
    const link = cardRoot(document).querySelector<HTMLAnchorElement>('.report-swap')!;
    expect(Object.fromEntries(new URL(link.href).searchParams)).toEqual({
      template: 'wrong_translation.yml', word: 'house & garden', shown: 'hogar&sentence=private', language: 'es',
    });
  });

  it('places the wrong-swap link after both mark buttons; Escape still returns focus', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    const word = swapHtml(doc.body, '<p>the house</p>');
    card.show(word);
    const root = cardRoot(doc);
    const link = root.querySelector<HTMLAnchorElement>('.report-swap')!;
    expect(link.previousElementSibling).toBe(root.querySelector('.acts'));
    link.focus();
    expect(root.activeElement).toBe(link);
    expect(press(link, 'Escape')).toBe(false);
    expect(cardDialog(doc).hidden).toBe(true);
    expect(doc.activeElement).toBe(word);
  });

  it('shows the target word when furigana is part of the swapped text', () => {
    document.body.innerHTML = '<p>time</p>';
    const plan = createPlanner(PACKS['en-ja'], { level: 1, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data), { furigana: true });
    const word = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(word.textContent).toBe('時間じかん');
    expect(word.dataset.target).toBe('時間');

    const card = createCard(async () => {});
    card.show(word);
    const root = document.querySelector('wordtide-card')!.shadowRoot!;
    expect(root.querySelector('.target')!.textContent).toBe('時間');
    expect(root.querySelector('.reading')!.textContent).toBe('じかん');
  });

  it('calls onMark with the right state and closes the card for each button', async () => {
    const onMark = vi.fn(async () => {});
    const card = createCard(onMark);
    const wordEl = swapSingleWord('en-es', 'house');

    card.show(wordEl);
    const host = document.querySelector('wordtide-card')!;
    const root = host.shadowRoot!;
    const dialog = root.querySelector<HTMLElement>('.card')!;
    expect(dialog.hidden).toBe(false);

    root.querySelector<HTMLButtonElement>('button.known')!.click();
    await Promise.resolve();
    expect(onMark).toHaveBeenNthCalledWith(1, wordEl, 'known');
    expect(dialog.hidden).toBe(true);

    card.show(wordEl);
    expect(dialog.hidden).toBe(false);
    root.querySelector<HTMLButtonElement>('button.learning')!.click();
    await Promise.resolve();
    expect(onMark).toHaveBeenNthCalledWith(2, wordEl, 'learning');
    expect(dialog.hidden).toBe(true);
  });

  it('places the card in the document it was given', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = '<p>house</p>';
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    for (const node of readableTextNodes(doc.body)) applySwaps(node, plan(node.data));
    const word = doc.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    const card = createCard(async () => {}, doc);
    card.show(word);
    expect(doc.querySelector('wordtide-card')).not.toBeNull();
    expect(document.querySelector('wordtide-card')).toBeNull();
    expect(card.contains(doc.querySelector('wordtide-card'))).toBe(true);
  });

  it('reports contains true only for the card host element', () => {
    const card = createCard(async () => {});
    const wordEl = swapSingleWord('en-es', 'house');
    card.show(wordEl);

    const host = document.querySelector('wordtide-card')!;
    expect(card.contains(host)).toBe(true);
    expect(card.contains(wordEl)).toBe(false);
    expect(card.contains(null)).toBe(false);
  });

  it('hides the pronounce button when speech synthesis is missing or has no matching voice', () => {
    const card = createCard(async () => {});
    card.show(swapSingleWord('en-es', 'house'));
    const root = document.querySelector('wordtide-card')!.shadowRoot!;
    const speak = root.querySelector<HTMLButtonElement>('.speak')!;
    expect(speak.hidden).toBe(true);

    mockSpeech([{ lang: 'ja-JP', name: 'Japanese' }]);
    const other = createCard(async () => {});
    other.show(swapSingleWord('en-es', 'house'));
    expect(document.querySelectorAll('wordtide-card')[1]!.shadowRoot!.querySelector<HTMLButtonElement>('.speak')!.hidden).toBe(true);
  });

  it('shows a real pronounce button and speaks the word in the span language', () => {
    const { speak, cancel } = mockSpeech([{ lang: 'es-ES', name: 'Spanish' }]);
    const card = createCard(async () => {});
    const word = swapSingleWord('en-es', 'house');
    card.show(word);

    const btn = document.querySelector('wordtide-card')!.shadowRoot!.querySelector<HTMLButtonElement>('.speak')!;
    expect(btn.hidden).toBe(false);
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.getAttribute('aria-label')).toBe('Pronounce casa');

    btn.click();
    expect(cancel).toHaveBeenCalled();
    expect(speak).toHaveBeenCalledTimes(1);
    const uttered = speak.mock.calls[0]![0] as FakeUtterance;
    expect(uttered).toBeInstanceOf(FakeUtterance);
    expect(uttered.text).toBe('casa');
    expect(uttered.lang).toBe(word.lang);
    expect(uttered.voice).toEqual({ lang: 'es-ES', name: 'Spanish' });
  });

  it('speaks the Japanese reading and cancels speech when the card closes or the next word is shown', () => {
    const { speak, cancel } = mockSpeech([
      { lang: 'ja-JP', name: 'Japanese' },
      { lang: 'es-ES', name: 'Spanish' },
    ]);
    const card = createCard(async () => {});
    const jaWord = swapSingleWord('en-ja', 'time');
    card.show(jaWord);

    const root = document.querySelector('wordtide-card')!.shadowRoot!;
    const btn = root.querySelector<HTMLButtonElement>('.speak')!;
    expect(btn.getAttribute('aria-label')).toBe('Pronounce 時間');
    btn.click();
    expect((speak.mock.calls[0]![0] as FakeUtterance).text).toBe('じかん');
    expect((speak.mock.calls[0]![0] as FakeUtterance).lang).toBe('ja');

    card.hide();
    expect(cancel).toHaveBeenCalled();

    cancel.mockClear();
    const esWord = swapSingleWord('en-es', 'house');
    card.show(esWord);
    expect(cancel).toHaveBeenCalled();
    expect(btn.getAttribute('aria-label')).toBe('Pronounce casa');
  });

  it('speaks a German noun with its article and includes it in the button label', () => {
    const { speak } = mockSpeech([{ lang: 'de-DE', name: 'German' }]);
    const card = createCard(async () => {});
    const word = swapSingleWord('en-de', 'house');
    card.show(word);

    const btn = document.querySelector('wordtide-card')!.shadowRoot!.querySelector<HTMLButtonElement>('.speak')!;
    expect(btn.getAttribute('aria-label')).toBe('Pronounce das Haus');

    btn.click();
    expect(speak).toHaveBeenCalledTimes(1);
    expect((speak.mock.calls[0]![0] as FakeUtterance).text).toBe('das Haus');
  });

  it('does not throw when speak or cancel fails', () => {
    const { speak, cancel } = mockSpeech([{ lang: 'es-ES', name: 'Spanish' }]);
    speak.mockImplementation(() => {
      throw new Error('no engine');
    });
    cancel.mockImplementation(() => {
      throw new Error('busy');
    });
    const card = createCard(async () => {});
    const word = swapSingleWord('en-es', 'house');
    expect(() => card.show(word)).not.toThrow();
    const btn = document.querySelector('wordtide-card')!.shadowRoot!.querySelector<HTMLButtonElement>('.speak')!;
    expect(btn.hidden).toBe(false);
    expect(() => btn.click()).not.toThrow();
    expect(() => card.hide()).not.toThrow();
  });

  it('shows the button after voiceschanged when getVoices was empty at first', () => {
    const { listeners, voices } = mockSpeech([]);
    const card = createCard(async () => {});
    card.show(swapSingleWord('en-es', 'house'));
    const btn = document.querySelector('wordtide-card')!.shadowRoot!.querySelector<HTMLButtonElement>('.speak')!;
    expect(btn.hidden).toBe(true);

    voices.push({ lang: 'es-ES', name: 'Spanish' });
    for (const fn of listeners.get('voiceschanged') ?? []) fn();
    expect(btn.hidden).toBe(false);
  });

  it('names the dialog and moves focus to the first button, then Escape closes and returns focus', () => {
    const card = createCard(async () => {});
    const wordEl = swapSingleWord('en-es', 'house');
    wordEl.focus();
    card.show(wordEl);

    const root = cardRoot(document);
    const dialog = cardDialog(document);
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Wordtide: casa = house');
    expect(dialog.hasAttribute('aria-describedby')).toBe(false);
    expect(root.querySelector('.target')!.tagName).toBe('H2');
    expect(root.activeElement).toBe(root.querySelector('button.known'));
    expect(root.querySelector('button.known')!.getAttribute('type')).toBe('button');
    expect(root.querySelector('button.learning')!.getAttribute('type')).toBe('button');

    expect(press(root.activeElement!, 'Escape')).toBe(false);
    expect(dialog.hidden).toBe(true);
    expect(document.activeElement).toBe(wordEl);
  });

  it('keeps Tab inside the open card and wraps from the last control to I know it', () => {
    const card = createCard(async () => {});
    const word = swapSingleWord('en-es', 'house');
    word.focus();
    card.show(word);

    const root = cardRoot(document);
    const known = root.querySelector<HTMLButtonElement>('button.known')!;
    const learning = root.querySelector<HTMLButtonElement>('button.learning')!;
    const link = root.querySelector<HTMLAnchorElement>('.report-swap')!;
    expect(root.activeElement).toBe(known);
    expect(press(known, 'Tab')).toBe(true);

    link.focus();
    expect(press(link, 'Tab')).toBe(false);
    expect(root.activeElement).toBe(known);

    expect(press(known, 'Tab', { shiftKey: true })).toBe(false);
    expect(root.activeElement).toBe(link);
    expect(press(learning, 'Tab', { shiftKey: true })).toBe(true);

    expect(press(known, 'Escape')).toBe(false);
    expect(cardDialog(document).hidden).toBe(true);
    expect(document.activeElement).toBe(word);
    expect(press(word, 'Tab')).toBe(true);
  });

  it('wraps Tab onto the pronounce button when a voice is available, and names the Japanese reading', () => {
    mockSpeech([{ lang: 'ja-JP', name: 'Japanese' }]);
    const card = createCard(async () => {});
    card.show(swapSingleWord('en-ja', 'time'));

    const root = cardRoot(document);
    const dialog = cardDialog(document);
    const speak = root.querySelector<HTMLButtonElement>('.speak')!;
    const known = root.querySelector<HTMLButtonElement>('button.known')!;
    const link = root.querySelector<HTMLAnchorElement>('.report-swap')!;
    expect(speak.hidden).toBe(false);
    expect(root.activeElement).toBe(known);
    expect(dialog.getAttribute('aria-describedby')).toBe(root.querySelector('.reading')!.id);
    expect(root.querySelector('.reading')!.textContent).toBe('じかん');

    link.focus();
    expect(press(link, 'Tab')).toBe(false);
    expect(root.activeElement).toBe(speak);

    expect(press(speak, 'Tab', { shiftKey: true })).toBe(false);
    expect(root.activeElement).toBe(link);
    known.focus();
    expect(press(known, 'Tab')).toBe(true);
  });

  it('leaves links to the page and opens the card on nearby prose', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<a href="#home"><b>house</b></a><p>house</p>');
    const link = doc.querySelector('a')!;
    const onClick = vi.fn((event: MouseEvent) => {
      expect(event.defaultPrevented).toBe(false);
      event.preventDefault(); // Simulate a router handling the link without navigating jsdom.
    });
    link.addEventListener('click', onClick);
    expect(link.textContent).toBe('house');
    expect(link.querySelector('[role="button"]')).toBeNull();
    link.querySelector('b')!.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(doc.querySelector('wordtide-card')).toBeNull();
    word.click();
    expect(cardDialog(doc).hidden).toBe(false);
  });

  it('opens from Enter or Space on a focused word outside links', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<p>the house</p>');

    word.focus();
    expect(press(word, 'Enter')).toBe(false);
    expect(cardDialog(doc).hidden).toBe(false);
    expect(cardRoot(doc).activeElement?.className).toBe('known');

    press(cardRoot(doc).activeElement!, 'Escape');
    expect(cardDialog(doc).hidden).toBe(true);
    expect(doc.activeElement).toBe(word);

    expect(press(word, ' ')).toBe(false);
    expect(cardDialog(doc).hidden).toBe(false);
  });

  it('closes on a click elsewhere without moving focus back to the word', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<p>the house</p>');
    word.focus();
    press(word, 'Enter');
    expect(cardDialog(doc).hidden).toBe(false);

    const outside = doc.createElement('button');
    outside.textContent = 'away';
    doc.body.append(outside);
    outside.focus();
    outside.click();
    expect(cardDialog(doc).hidden).toBe(true);
    expect(doc.activeElement).toBe(outside);
  });

  it('opens a word inside an open shadow root from the keyboard', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const word = swapHtml(shadow, '<p>the house</p>');
    const card = createCard(async () => {});
    bindCard(document, card);

    word.focus();
    press(word, 'Enter');
    expect(cardDialog(document).hidden).toBe(false);
    expect(cardRoot(document).activeElement?.className).toBe('known');
    const link = cardRoot(document).querySelector<HTMLAnchorElement>('.report-swap')!;
    expect(new URL(link.href).searchParams.get('word')).toBe('house');
  });

  it('opens a word inside a same-origin frame from the keyboard and Escape returns focus there', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<p>the house</p>');

    word.focus();
    press(word, 'Enter');
    expect(cardDialog(doc).hidden).toBe(false);
    press(cardRoot(doc).activeElement!, 'Escape');
    expect(cardDialog(doc).hidden).toBe(true);
    expect(doc.activeElement).toBe(word);
  });

  it('does not open from a modified Enter, and a mouse click still opens and preventDefault', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<p>the house</p>');
    word.focus();
    press(word, 'Enter', { ctrlKey: true });
    expect(doc.querySelector('wordtide-card')).toBeNull();

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    word.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(cardDialog(doc).hidden).toBe(false);
  });

  describe('placement and state', () => {
    function placeAt(word: HTMLElement, box: Partial<DOMRect>) {
      word.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {}, ...box }) as DOMRect;
      const card = createCard(async () => {});
      const dialog = () => cardDialog(document);
      const proto = HTMLElement.prototype.getBoundingClientRect;
      HTMLElement.prototype.getBoundingClientRect = function () {
        return this.classList?.contains('card')
          ? ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0, toJSON() {} } as DOMRect)
          : proto.call(this);
      };
      try {
        card.show(word);
        return dialog();
      } finally {
        HTMLElement.prototype.getBoundingClientRect = proto;
      }
    }

    it('opens under the word and keeps the card inside the right edge', () => {
      const word = swapSingleWord('en-es', 'house');
      const dialog = placeAt(word, { left: 1000, top: 100, bottom: 120 });
      expect(dialog.style.left).toBe(`${window.innerWidth - 200 - 8}px`);
      expect(dialog.style.top).toBe('130px');
    });

    it('flips above the word when there is no room below', () => {
      const word = swapSingleWord('en-es', 'house');
      const dialog = placeAt(word, { left: 20, top: window.innerHeight - 30, bottom: window.innerHeight - 10 });
      expect(dialog.style.top).toBe(`${window.innerHeight - 30 - 10 - 100}px`);
      expect(dialog.classList.contains('above')).toBe(true);
    });

    it('closes on non-bubbling nested scroll and returns focus without scrolling the word back', () => {
      const doc = frameDoc();
      const word = swapHtml(doc.body, '<div id="panel"><p>the house</p></div>');
      const card = createCard(async () => {}, doc);
      card.show(word);
      const focus = vi.spyOn(word, 'focus');
      doc.getElementById('panel')!.dispatchEvent(new Event('scroll'));
      expect(cardDialog(doc).hidden).toBe(true);
      expect(word.hasAttribute('aria-expanded')).toBe(false);
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      expect(doc.activeElement).toBe(word);
    });

    it('closes on viewport scroll and resize, and can reopen after either', () => {
      const doc = frameDoc();
      const win = doc.defaultView!;
      const word = swapHtml(doc.body, '<header style="position: fixed">the house</header>');
      const card = createCard(async () => {}, doc);
      card.show(word);
      win.dispatchEvent(new Event('scroll'));
      expect(cardDialog(doc).hidden).toBe(true);
      card.show(word);
      expect(cardDialog(doc).hidden).toBe(false);
      win.dispatchEvent(new Event('resize'));
      expect(cardDialog(doc).hidden).toBe(true);
    });

    it('ignores scrolls within the card and does not steal focus on a page scroll', () => {
      const doc = frameDoc();
      const word = swapHtml(doc.body, '<p>the house</p>');
      const card = createCard(async () => {}, doc);
      card.show(word);
      cardDialog(doc).dispatchEvent(new Event('scroll', { composed: true }));
      expect(cardDialog(doc).hidden).toBe(false);
      const outside = doc.createElement('button');
      doc.body.append(outside);
      outside.focus();
      doc.dispatchEvent(new Event('scroll'));
      expect(cardDialog(doc).hidden).toBe(true);
      expect(doc.activeElement).toBe(outside);
    });

    it('listens for non-composed scrolls in the word’s shadow root only while open', () => {
      const doc = frameDoc();
      const win = doc.defaultView!;
      const host = doc.createElement('div');
      doc.body.append(host);
      const shadow = host.attachShadow({ mode: 'open' });
      const word = swapHtml(shadow, '<div id="panel"><p>the house</p></div>');
      const card = createCard(async () => {}, doc);
      const add = vi.spyOn(win, 'addEventListener');
      const remove = vi.spyOn(win, 'removeEventListener');
      const shadowAdd = vi.spyOn(shadow, 'addEventListener');
      const shadowRemove = vi.spyOn(shadow, 'removeEventListener');
      card.show(word);
      expect(add).toHaveBeenCalledWith('scroll', expect.any(Function), true);
      expect(add).toHaveBeenCalledWith('resize', expect.any(Function));
      expect(shadowAdd).toHaveBeenCalledWith('scroll', expect.any(Function), true);
      shadow.getElementById('panel')!.dispatchEvent(new Event('scroll'));
      expect(cardDialog(doc).hidden).toBe(true);
      expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function), true);
      expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
      expect(shadowRemove).toHaveBeenCalledWith('scroll', expect.any(Function), true);

      card.show(word);
      card.hide();
      expect(remove.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2);
      expect(shadowRemove.mock.calls.filter(([type]) => type === 'scroll')).toHaveLength(2);
      add.mockRestore();
      remove.mockRestore();
      shadowAdd.mockRestore();
      shadowRemove.mockRestore();
    });


    it('also watches a scrolling shadow panel containing a slotted word', () => {
      const doc = frameDoc();
      const host = doc.createElement('div');
      doc.body.append(host);
      const word = swapHtml(host, '<p>the house</p>');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<div id="panel"><slot></slot></div>';
      const card = createCard(async () => {}, doc);
      card.show(word);
      shadow.getElementById('panel')!.dispatchEvent(new Event('scroll'));
      expect(cardDialog(doc).hidden).toBe(true);
    });

    it('marks only the open word as expanded, and clears it when the card closes or moves on', () => {
      const first = swapSingleWord('en-es', 'house');
      const card = createCard(async () => {});
      card.show(first);
      expect(first.getAttribute('aria-expanded')).toBe('true');
      const second = swapSingleWord('en-es', 'water');
      card.show(second);
      expect(first.hasAttribute('aria-expanded')).toBe(false);
      expect(second.getAttribute('aria-expanded')).toBe('true');
      card.hide();
      expect(second.hasAttribute('aria-expanded')).toBe(false);
    });

    it('marks the learning button as pressed only for a word that is still being learned', () => {
      const word = swapSingleWord('en-es', 'house');
      const card = createCard(async () => {});
      card.show(word);
      const learning = cardRoot(document).querySelector('button.learning')!;
      expect(learning.getAttribute('aria-pressed')).toBe('false');
      word.dataset.state = 'learning';
      card.show(word);
      expect(learning.getAttribute('aria-pressed')).toBe('true');
    });
  });
});
