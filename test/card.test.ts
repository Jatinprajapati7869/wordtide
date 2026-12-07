import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCard } from '../src/entrypoints/content/card';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { PACKS, type PackId } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

function swapSingleWord(packId: PackId, word: string): HTMLElement {
  document.body.innerHTML = `<p>${word}</p>`;
  const plan = createPlanner(PACKS[packId], { level: 1, progress: {}, density: 'high' });
  for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
  return document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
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
});
