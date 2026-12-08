// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { actionButton } from '../src/entrypoints/options/words';

const popupHtml = readFileSync('src/entrypoints/popup/index.html', 'utf8');
const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8');

describe('popup markup', () => {
  it('names the on switch and announces known and learning counts', () => {
    const doc = new DOMParser().parseFromString(popupHtml, 'text/html');
    expect(doc.getElementById('enabled')?.getAttribute('aria-label')).toBe('wordtide is on');
    expect(doc.querySelector('.stats')?.getAttribute('role')).toBe('status');
  });
});

describe('settings markup', () => {
  it('describes the site field with the existing hint', () => {
    const doc = new DOMParser().parseFromString(optionsHtml, 'text/html');
    expect(doc.getElementById('site-input')?.getAttribute('aria-describedby')).toBe('sites-hint');
    expect(doc.getElementById('sites-hint')).toBeTruthy();
  });
});

describe('settings chips', () => {
  it('keeps the visible name as the word or site and puts the action in the accessible name', () => {
    const word = actionButton('house', 'Take back the mark on “house”');
    expect(word.textContent).toBe('house');
    expect(word.getAttribute('aria-label')).toBe('Take back the mark on “house”');
    expect(word.title).toBe('Take back the mark on “house”');

    const site = actionButton('example.com', 'Turn wordtide back on at example.com');
    expect(site.textContent).toBe('example.com');
    expect(site.getAttribute('aria-label')).toBe('Turn wordtide back on at example.com');
  });
});
