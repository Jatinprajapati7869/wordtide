// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const data = new Map<string, unknown>();
const listeners: ((changes: Record<string, { newValue?: unknown }>, area: string) => void)[] = [];
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => {
          const changes: Record<string, { newValue?: unknown }> = {};
          for (const [k, v] of Object.entries(items)) {
            data.set(k, v);
            changes[k] = { newValue: v };
          }
          for (const fn of listeners) fn(changes, 'local');
        },
        remove: async (key: string) => {
          data.delete(key);
          for (const fn of listeners) fn({ [key]: {} }, 'local');
        },
      },
      sync: {
        get: async () => ({}),
        set: async () => undefined,
        remove: async () => undefined,
        getBytesInUse: async () => 0,
      },
      onChanged: {
        addListener: (fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => {
          listeners.push(fn);
        },
      },
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }) },
  },
}));

const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8') as string;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function flush() {
  for (let i = 0; i < 6; i++) await tick();
}

async function openOptions(settings: Record<string, unknown>, progress: Record<string, string> = {}) {
  data.clear();
  listeners.length = 0;
  data.set('settings', settings);
  data.set('progress:en-es', progress);
  vi.resetModules();
  document.body.innerHTML = new DOMParser()
    .parseFromString(optionsHtml, 'text/html')
    .body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/options/main');
  await flush();
}

const rowLabels = (listId: string) =>
  [...document.querySelectorAll(`#${listId} li`)].map(
    (li) => (li.querySelector('strong') ?? li.querySelector('span'))?.textContent,
  );

const rowButton = (listId: string, index: number) =>
  document.querySelectorAll<HTMLButtonElement>(`#${listId} li button`)[index]!;

const rowAction = (listId: string, row: number, action: number) =>
  document.querySelectorAll(`#${listId} li`)[row]!.querySelectorAll<HTMLButtonElement>('button')[action]!;

describe('settings page focus when removing a site or word mark', () => {
  it('moves focus across #sites rows and to #site-input when the list becomes empty', async () => {
    await openOptions({ pack: 'en-es', disabledSites: ['alpha.com', 'beta.com', 'gamma.com'] });
    expect(rowLabels('sites')).toEqual(['alpha.com', 'beta.com', 'gamma.com']);

    // Remove middle item (beta.com) -> focus moves to next row (gamma.com)
    const middleBtn = rowButton('sites', 1);
    middleBtn.focus();
    middleBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual(['alpha.com', 'gamma.com']);
    expect(document.activeElement).toBe(rowButton('sites', 1));

    // Remove last item (gamma.com) -> focus moves to previous row (alpha.com)
    const lastBtn = rowButton('sites', 1);
    lastBtn.focus();
    lastBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual(['alpha.com']);
    expect(document.activeElement).toBe(rowButton('sites', 0));

    // Remove final item (alpha.com) -> focus moves to #site-input
    const onlyBtn = rowButton('sites', 0);
    onlyBtn.focus();
    onlyBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('site-input'));
  });

  it('moves focus across #known rows and to #word-query when the list becomes empty', async () => {
    await openOptions(
      { pack: 'en-es' },
      { apple: 'known', horse: 'known', house: 'known', dog: 'learning' },
    );
    expect(rowLabels('known')).toEqual(['apple', 'horse', 'house']);

    // Remove middle item (horse) -> focus moves to next row (house)
    const middleBtn = rowButton('known', 1);
    middleBtn.focus();
    middleBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual(['apple', 'house']);
    expect(document.activeElement).toBe(rowButton('known', 1));

    // Remove last item (house) -> focus moves to previous row (apple)
    const lastBtn = rowButton('known', 1);
    lastBtn.focus();
    lastBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual(['apple']);
    expect(document.activeElement).toBe(rowButton('known', 0));

    // Remove final item (apple) -> focus moves to #word-query
    const onlyBtn = rowButton('known', 0);
    onlyBtn.focus();
    onlyBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('word-query'));
  });

  it.each([0, 1])('keeps action %i focused across #learning rows and falls back to #word-query', async (action) => {
    await openOptions(
      { pack: 'en-es' },
      { apple: 'learning', dog: 'learning', house: 'learning' },
    );
    expect(rowLabels('learning')).toEqual(['apple', 'dog', 'house']);

    // Remove the middle row, then the last row, using the same action.
    const middle = rowAction('learning', 1, action);
    middle.focus();
    middle.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['apple', 'house']);
    expect(document.activeElement).toBe(rowAction('learning', 1, action));

    const last = rowAction('learning', 1, action);
    last.focus();
    last.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['apple']);
    expect(document.activeElement).toBe(rowAction('learning', 0, action));

    const onlyBtn = rowAction('learning', 0, action);
    onlyBtn.focus();
    onlyBtn.click();
    await flush();
    expect(rowLabels('learning')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('word-query'));
  });

  it('does not steal focus when a list re-renders while focus is elsewhere', async () => {
    await openOptions({ pack: 'en-es', disabledSites: ['alpha.com'] }, { dog: 'learning' });
    const query = document.getElementById('word-query') as HTMLInputElement;
    query.focus();
    expect(document.activeElement).toBe(query);

    data.set('settings', { pack: 'en-es', disabledSites: [] });
    for (const fn of listeners) fn({ settings: { newValue: data.get('settings') } }, 'local');
    await flush();

    expect(rowLabels('sites')).toEqual([]);
    expect(document.activeElement).toBe(query);
  });
});
