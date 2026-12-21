import { describe, expect, it, vi } from 'vitest';

vi.mock('wxt/browser', () => ({
  browser: { i18n: { getMessage: () => '', getUILanguage: () => 'en' } },
}));

const { createCard } = await import('../src/entrypoints/content/card');
const { reviewCards } = await import('../src/entrypoints/review/cards');
const { ankiTextFor } = await import('../src/lib/anki');
const { applySwaps, SWAP_CLASS } = await import('../src/lib/dom');
const { loadEntries, PACKS, withArticle } = await import('../src/lib/pack');

describe('German noun articles', () => {
  it('loads valid articles and rejects invalid ones in loadEntries', () => {
    const entries = loadEntries([
      { source: 'house', target: 'Haus', level: 1, partOfSpeech: 'noun', article: 'das' },
      { source: 'bad', target: 'Ding', level: 1, partOfSpeech: 'noun', article: 'the' },
      { source: 'small', target: 'klein', level: 1, partOfSpeech: 'adjective' },
    ]);
    expect(entries.get('house')?.article).toBe('das');
    expect(entries.has('bad')).toBe(false);
    expect(entries.get('small')?.article).toBeUndefined();
    expect(withArticle('Haus', 'das')).toBe('das Haus');
    expect(withArticle('klein')).toBe('klein');
  });

  it('includes articles on bundled German nouns like Haus', () => {
    const house = PACKS['en-de'].entries.get('house');
    expect(house?.target).toBe('Haus');
    expect(house?.article).toBe('das');
  });

  it('shows the article on the word card without changing the swapped text', () => {
    document.body.innerHTML = '<p>A house</p>';
    const text = document.querySelector('p')!.firstChild as Text;
    const entry = PACKS['en-de'].entries.get('house')!;
    applySwaps(text, [{ start: 2, end: 7, original: 'house', shown: 'Haus', entry, learning: false, lang: 'de' }]);
    const swapped = document.querySelector(`.${SWAP_CLASS}`) as HTMLElement;
    expect(swapped.textContent).toBe('Haus');
    expect(swapped.dataset.article).toBe('das');

    const card = createCard(async () => undefined);
    card.show(swapped);
    const shadow = document.querySelector('wordtide-card')!.shadowRoot!;
    expect(shadow.querySelector('.target')!.textContent).toBe('das Haus');
    expect(shadow.querySelector('.card')!.getAttribute('aria-label')).toContain('das Haus = house');
    card.hide(false);
  });

  it('includes the article on review cards and in Anki export', () => {
    const cards = reviewCards(PACKS['en-de'], { house: 'learning', small: 'learning' }, {}, undefined, Date.now());
    expect(cards.find((c) => c.word === 'house')?.target).toBe('das Haus');
    expect(cards.find((c) => c.word === 'small')?.target).toBe('klein');

    const anki = ankiTextFor(PACKS['en-de'], { house: 'learning', small: 'learning' });
    expect(anki).toContain('\tdas Haus\thouse\t');
    expect(anki).toContain('\tklein\tsmall\t');
  });
});
