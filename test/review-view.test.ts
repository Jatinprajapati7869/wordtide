import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewCard } from '../src/entrypoints/review/cards';
import { startReview } from '../src/entrypoints/review/view';

const cards: ReviewCard[] = [
  { word: 'book', target: '本', lang: 'ja', reading: 'ほん', box: 0 },
  { word: 'house', target: 'casa', lang: 'es', box: 3 },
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

  it('shows how far each word has come, in five stages that a screen reader can name', () => {
    startReview(root, cards, 0, { onAnswer: async () => false, onMore: () => {} });
    expect(root.querySelector('.stage')?.getAttribute('aria-label')).toBe('New word, not reviewed yet');
    expect(root.querySelectorAll('.stage i.on')).toHaveLength(0);
    button('Show answer').click();
    button('Got it').click();
    return vi.waitFor(() => {
      expect(root.querySelector('.stage')?.getAttribute('aria-label')).toBe('Review stage 3 of 5');
      expect(root.querySelectorAll('.stage i')).toHaveLength(5);
      expect(root.querySelectorAll('.stage i.on')).toHaveLength(3);
    });
  });

  it('keeps room for the answer so the word does not move when it appears', () => {
    startReview(root, cards, 0, { onAnswer: async () => false, onMore: () => {} });
    const slot = root.querySelector('.slot')!;
    expect(slot.contains(root.querySelector('.answer'))).toBe(true);
    expect(root.querySelector('.answer')).toHaveProperty('hidden', true);
    button('Show answer').click();
    expect(slot.querySelector('.answer')).toHaveProperty('hidden', false);
  });

  it('answers with 1 and 2 once the answer is showing, and not before or with a modifier', async () => {
    const answers: Array<[string, boolean]> = [];
    startReview(root, cards, 0, { onAnswer: async (word, gotIt) => (answers.push([word, gotIt]), false), onMore: () => {} });
    const press = (key: string, init: KeyboardEventInit = {}) =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    press('2');
    expect(answers).toEqual([]);
    button('Show answer').click();
    press('2', { ctrlKey: true });
    expect(answers).toEqual([]);
    expect(button('Got it').getAttribute('aria-keyshortcuts')).toBe('2');
    press('2');
    await vi.waitFor(() => expect(root.querySelector('[role="status"]')?.textContent).toBe('2 of 2'));
    expect(answers).toEqual([['book', true]]);
    press('1');
    expect(answers).toEqual([['book', true]]);
    button('Show answer').click();
    press('1');
    await vi.waitFor(() => expect(root.querySelector('.summary')).not.toBeNull());
    expect(answers).toEqual([['book', true], ['house', false]]);
  });

  it('leaves the keys alone while typing in a field', () => {
    const answers: string[] = [];
    startReview(root, cards, 0, { onAnswer: async (word) => (answers.push(word), false), onMore: () => {} });
    button('Show answer').click();
    const field = document.body.appendChild(document.createElement('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }));
    expect(answers).toEqual([]);
  });

  it('names the stages reached and marks the current one', () => {
    startReview(root, [cards[1]!], 0, { onAnswer: async () => false, onMore: () => {} });
    const chips = [...root.querySelectorAll('.stage i')];
    expect(chips.map((chip) => chip.textContent)).toEqual(['Stage 1', 'Stage 2', 'Stage 3', '4', '5']);
    expect(chips.map((chip) => chip.classList.contains('now'))).toEqual([false, false, true, false, false]);
  });

  it('marks this sitting\'s progress: done cards, the current card, and the rest', async () => {
    startReview(root, cards, 0, { onAnswer: async () => false, onMore: () => {} });
    const segments = () => [...root.querySelectorAll('.segments i')].map((i) => i.className);
    expect(segments()).toEqual(['now', '']);
    button('Show answer').click();
    button('Got it').click();
    await vi.waitFor(() => expect(segments()).toEqual(['done', 'now']));
  });

  it('asks the reader to say the word before the answer, then shows the English in the same slot', () => {
    startReview(root, cards, 0, { onAnswer: async () => false, onMore: () => {} });
    expect(visible('.slot-hint')?.textContent).toBe('Say the English word to yourself, then check.');
    button('Show answer').click();
    expect(visible('.slot-hint')).toBeNull();
    expect(visible('.ask')?.textContent).toBe('Did you know it?');
  });

  describe('the speaker button', () => {
    afterEach(() => {
      delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    });

    it('stays hidden when the browser has no voice for the language', () => {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [{ lang: 'fr-FR' }], speak: () => {}, cancel: () => {} } });
      startReview(root, [cards[1]!], 0, { onAnswer: async () => false, onMore: () => {} });
      expect(root.querySelector<HTMLButtonElement>('.speak')!.hidden).toBe(true);
    });

    it('shows with a voice for the language, and says the word', () => {
      const said: string[] = [];
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [{ lang: 'es-ES' }], speak: (u: { text: string }) => said.push(u.text), cancel: () => {} } });
      (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance ??= class { lang = ''; voice: unknown = null; constructor(public text: string) {} };
      startReview(root, [cards[1]!], 0, { onAnswer: async () => false, onMore: () => {} });
      const speaker = root.querySelector<HTMLButtonElement>('.speak')!;
      expect(speaker.hidden).toBe(false);
      expect(speaker.getAttribute('aria-label')).toBe('Pronounce casa');
      speaker.click();
      expect(said).toEqual(['casa']);
    });
  });
});
