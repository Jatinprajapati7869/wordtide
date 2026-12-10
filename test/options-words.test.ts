// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { matchingWords, renderMarkedWords } from '../src/entrypoints/options/words';
import type { Progress } from '../src/lib/swap';

const progress: Progress = {
  house: 'known',
  horse: 'known',
  dog: 'learning',
  door: 'learning',
  apple: 'known',
};

const words = (id: string) => [...document.querySelectorAll(`#${id} li strong`)].map((word) => word.textContent);
const count = (id: string) => document.getElementById(`${id}-count`)!.textContent;

describe('which words a search shows', () => {
  it('keeps each list alphabetical and shows everything when the box is empty', () => {
    expect(matchingWords(progress, 'known', '')).toEqual(['apple', 'horse', 'house']);
    expect(matchingWords(progress, 'known', '   ')).toEqual(['apple', 'horse', 'house']);
    expect(matchingWords(progress, 'learning', '')).toEqual(['dog', 'door']);
  });

  it('narrows by the letters typed and ignores capitals', () => {
    expect(matchingWords(progress, 'known', 'Ho')).toEqual(['horse', 'house']);
    expect(matchingWords(progress, 'learning', 'Ho')).toEqual([]);
    expect(matchingWords(progress, 'learning', 'do')).toEqual(['dog', 'door']);
    expect(matchingWords(progress, 'known', 'h.u')).toEqual([]);
  });
});

describe('the word lists on the settings page', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <em id="all-count">0</em><em id="known-count">0</em><em id="learning-count">0</em>
      <ul id="known" class="chips" aria-label="Known words"></ul>
      <ul id="learning" class="chips" aria-label="Words you are still learning"></ul>`;
  });

  it('narrows both lists, updates the counts, and brings everything back when the box is cleared', () => {
    renderMarkedWords(document, progress, 'do', () => {});
    expect(words('known')).toEqual([]);
    expect(words('learning')).toEqual(['dog', 'door']);
    expect(count('known')).toBe('0');
    expect(count('learning')).toBe('2');
    expect(count('all')).toBe('2');

    renderMarkedWords(document, progress, '', () => {});
    expect(words('known')).toEqual(['apple', 'horse', 'house']);
    expect(words('learning')).toEqual(['dog', 'door']);
    expect(count('known')).toBe('3');
    expect(count('learning')).toBe('2');
    expect(count('all')).toBe('5');
  });

  it('leaves a list empty when nothing matches, which is what shows the empty message', () => {
    renderMarkedWords(document, progress, 'zzz', () => {});
    for (const id of ['known', 'learning']) {
      const list = document.getElementById(id)!;
      expect(list.childElementCount).toBe(0);
      expect(list.matches(':empty')).toBe(true);
      expect(list.hasAttribute('data-searching')).toBe(true);
      expect(count(id)).toBe('0');
    }
  });

  it('still takes a mark back from a word the search left on screen', () => {
    const taken: string[] = [];
    renderMarkedWords(document, progress, 'hou', (word) => taken.push(word));
    const row = document.querySelector('#known li')!;
    expect(row.querySelector('strong')!.textContent).toBe('house');
    expect(row.querySelector('.tag')!.textContent).toBe('Known');
    const button = row.querySelector('button')!;
    expect(button.textContent).toBe('Take back');
    expect(button.getAttribute('aria-label')).toBe('Take back the mark on “house”');
    expect(document.querySelector('#learning li')).toBeNull();
    button.click();
    expect(taken).toEqual(['house']);
  });

  it('marks a learning word known and keeps known rows to Take back only', () => {
    const marked: string[] = [];
    renderMarkedWords(document, progress, 'do', () => {}, (word) => marked.push(word));
    const learningRow = document.querySelector('#learning li')!;
    const buttons = [...learningRow.querySelectorAll('button')];
    expect(buttons.map((button) => button.textContent)).toEqual(['I know it', 'Take back']);
    expect(buttons[0]!.getAttribute('aria-label')).toBe('Mark “dog” as known');
    buttons[0]!.click();
    expect(marked).toEqual(['dog']);

    renderMarkedWords(document, progress, 'hou', () => {}, () => {});
    const knownRow = document.querySelector('#known li')!;
    expect([...knownRow.querySelectorAll('button')].map((button) => button.textContent)).toEqual(['Take back']);
  });

  it('tags each word with its list', () => {
    renderMarkedWords(document, progress, 'do', () => {});
    expect([...document.querySelectorAll('#learning .tag')].map((tag) => tag.textContent)).toEqual(['Still learning', 'Still learning']);
  });
});

describe('the empty message in the settings stylesheet', () => {
  const emptyMessage = (id: string) => getComputedStyle(document.getElementById(id)!, '::after').content;

  beforeEach(() => {
    const css = readFileSync('src/entrypoints/options/style.css', 'utf8');
    document.head.innerHTML = `<style>${css}</style>`;
    document.body.classList.add('words');
    document.body.innerHTML = `
      <span id="known-count"></span>
      <ul id="known" class="chips" aria-label="Known words"></ul>
      <span id="learning-count"></span>
      <ul id="learning" class="chips" aria-label="Words you are still learning"></ul>
      <ul id="sites" class="chips" aria-label="Sites where wordtide is off"></ul>`;
  });

  it('says "No matches" on empty word lists while a search is active, and "None yet" on the sites list', () => {
    renderMarkedWords(document, progress, 'zzz', () => {});
    expect(emptyMessage('known')).toBe('"No matches"');
    expect(emptyMessage('learning')).toBe('"No matches"');
    expect(emptyMessage('sites')).toBe('"None yet"');
  });

  it('goes back to "None yet" on empty word lists once the search is cleared', () => {
    renderMarkedWords(document, {}, '', () => {});
    expect(emptyMessage('known')).toBe('"None yet"');
    expect(emptyMessage('learning')).toBe('"None yet"');

    renderMarkedWords(document, {}, 'zzz', () => {});
    expect(emptyMessage('known')).toBe('"No matches"');

    renderMarkedWords(document, {}, '  ', () => {});
    expect(emptyMessage('known')).toBe('"None yet"');
    expect(emptyMessage('learning')).toBe('"None yet"');
  });

  it('adds the × decoration only to Take back actions', () => {
    renderMarkedWords(document, progress, 'do', () => {}, () => {});
    const [markKnown, takeBack] = document.querySelectorAll('#learning button');
    expect(getComputedStyle(markKnown!, '::after').content).not.toBe('" ×"');
    expect(getComputedStyle(takeBack!, '::after').content).toBe('" ×"');
  });
});
