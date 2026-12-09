import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewCard } from '../src/entrypoints/review/cards';
import { startReview } from '../src/entrypoints/review/view';

const cards: ReviewCard[] = [
  { word: 'book', target: '本', lang: 'ja', reading: 'ほん' },
  { word: 'house', target: 'casa', lang: 'es' },
];

let root: HTMLElement;
const button = (name: string) => [...root.querySelectorAll('button')].find((b) => b.textContent === name && !b.hidden)!;
const visible = (selector: string) => root.querySelector<HTMLElement>(`${selector}:not([hidden])`);

beforeEach(() => {
  document.body.innerHTML = '<section id="review"></section>';
  root = document.getElementById('review')!;
});

describe('the review screen', () => {
  it('shows the word first with its reading, and hides the English until asked', () => {
    startReview(root, cards, 0, { onAnswer: async () => false, onMore: () => {} });
    expect(root.querySelector('.target')?.getAttribute('lang')).toBe('ja');
    expect(root.querySelector('.target ruby')?.textContent).toBe('本ほん');
    expect(root.querySelector('.target rt')?.textContent).toBe('ほん');
    expect(root.querySelector('[role="status"]')?.textContent).toBe('1 of 2');
    expect(visible('.answer')).toBeNull();
    expect(document.activeElement).toBe(button('Show answer'));
  });

  it('reveals the English, moves focus to "Got it", and reports the answer', async () => {
    const answers: Array<[string, boolean]> = [];
    startReview(root, cards, 0, { onAnswer: async (word, gotIt) => (answers.push([word, gotIt]), false), onMore: () => {} });
    button('Show answer').click();
    expect(visible('.answer')?.textContent).toBe('book');
    expect(document.activeElement).toBe(button('Got it'));
    button('Got it').click();
    await vi.waitFor(() => expect(root.querySelector('[role="status"]')?.textContent).toBe('2 of 2'));
    expect(answers).toEqual([['book', true]]);
    expect(root.querySelector('.target')?.textContent).toBe('casa');
    expect(root.querySelector('.target ruby')).toBeNull();
    expect(visible('.answer')).toBeNull();
  });

  it('ends with a summary, counting graduated words, and offers more when words are still due', async () => {
    const onMore = vi.fn();
    startReview(root, cards, 5, { onAnswer: async (word) => word === 'book', onMore });
    button('Show answer').click();
    button('Got it').click();
    await vi.waitFor(() => expect(root.querySelector('[role="status"]')?.textContent).toBe('2 of 2'));
    button('Show answer').click();
    button('Again').click();
    await vi.waitFor(() => expect(root.querySelector('.summary')?.textContent).toBe('Done. Words reviewed: 2'));
    expect(root.textContent).toContain('Now marked as known: 1');
    expect(document.activeElement).toBe(root.querySelector('.summary'));
    button('Review more (5 still due)').click();
    expect(onMore).toHaveBeenCalled();
  });

  it('says so when nothing is due', () => {
    startReview(root, [], 0, { onAnswer: async () => false, onMore: () => {} });
    expect(root.querySelector('.summary')?.textContent).toContain('Nothing is due');
    expect(root.querySelector('button')).toBeNull();
  });
});
