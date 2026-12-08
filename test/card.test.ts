import { beforeEach, describe, expect, it, vi } from 'vitest';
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

beforeEach(() => {
  document.body.innerHTML = '';
  document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
});

describe('word card', () => {
  it('shows target, original, and reading when present, and hides reading when absent', () => {
    const card = createCard(async () => {});

    const jaWord = swapSingleWord('en-ja', 'time');
    card.show(jaWord);

    const host = document.querySelector('wordtide-card')!;
    const root = host.shadowRoot!;
    expect(root.querySelector('.target')!.textContent).toBe(jaWord.textContent);
    expect(root.querySelector('.original')!.textContent).toBe('= time');
    const readingEl = root.querySelector<HTMLElement>('.reading')!;
    expect(readingEl.textContent).toBe('じかん');
    expect(readingEl.hidden).toBe(false);

    const esWord = swapSingleWord('en-es', 'house');
    card.show(esWord);

    expect(root.querySelector('.target')!.textContent).toBe('casa');
    expect(root.querySelector('.original')!.textContent).toBe('= house');
    expect(readingEl.hidden).toBe(true);
    expect(readingEl.textContent).toBe('');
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

  it('names the dialog and moves focus to the first button, then Escape closes and returns focus', () => {
    const card = createCard(async () => {});
    const wordEl = swapSingleWord('en-es', 'house');
    wordEl.focus();
    card.show(wordEl);

    const root = cardRoot(document);
    const dialog = cardDialog(document);
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-label')).toBe('Wordtide: casa = house');
    expect(root.activeElement).toBe(root.querySelector('button.known'));

    expect(press(root.activeElement!, 'Escape')).toBe(false);
    expect(dialog.hidden).toBe(true);
    expect(document.activeElement).toBe(wordEl);
  });

  it('opens from Enter or Space on a focused word inside a link', () => {
    const doc = frameDoc();
    const card = createCard(async () => {}, doc);
    bindCard(doc, card);
    const word = swapHtml(doc.body, '<p><a href="https://example.com/gone">the house</a></p>');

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
});
