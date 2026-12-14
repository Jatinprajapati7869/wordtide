// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const data = new Map<string, unknown>();
const listeners: ((changes: Record<string, unknown>, area: string) => void)[] = [];
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
      onChanged: { addListener: (fn: (changes: Record<string, unknown>, area: string) => void) => void listeners.push(fn) },
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }) },
  },
}));

const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8') as string;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const row = () => document.getElementById('variantRow') as HTMLLabelElement;
const picker = () => document.getElementById('variant') as HTMLSelectElement;
const choices = () => [...picker().options].map((option) => [option.value, option.textContent]);

async function openSettings(settings: Record<string, unknown>) {
  data.clear();
  listeners.length = 0;
  data.set('settings', settings);
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(optionsHtml, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  const store = await import('../src/lib/store');
  await import('../src/entrypoints/options/main');
  await tick();
  return store;
}

async function changeLanguage(pack: string) {
  const settings = { ...(data.get('settings') as object), pack };
  data.set('settings', settings);
  for (const fn of listeners) fn({ settings: { newValue: settings } }, 'local');
  await tick();
  await tick();
}

describe('settings page variety picker', () => {
  it('offers Brazil and Portugal for Portuguese, and shows Brazil until the reader picks', async () => {
    await openSettings({ pack: 'en-pt' });
    expect(row().hidden).toBe(false);
    expect(row().textContent).toContain('Portuguese from');
    expect(choices()).toEqual([['br', 'Brazil'], ['pt', 'Portugal']]);
    expect(picker().value).toBe('br');
  });

  it('shows and saves the saved Portugal choice, and saves Brazil too', async () => {
    const store = await openSettings({ pack: 'en-pt', variant: 'pt' });
    expect(picker().value).toBe('pt');
    picker().value = 'br';
    picker().dispatchEvent(new Event('change'));
    await tick();
    expect((await store.getSettings()).variant).toBe('br');
  });

  it('keeps "the word list" for Spanish, and shows Spain, Latin America and a saved choice', async () => {
    await openSettings({ pack: 'en-es', variant: 'latam' });
    expect(row().textContent).toContain('Spanish from');
    expect(choices()).toEqual([['', 'the word list'], ['es', 'Spain'], ['latam', 'Latin America']]);
    expect(picker().value).toBe('latam');
  });

  it('is hidden for the other languages, and follows the language when it changes', async () => {
    await openSettings({ pack: 'en-fr' });
    expect(row().hidden).toBe(true);
    await changeLanguage('en-pt');
    expect(row().hidden).toBe(false);
    expect(choices()).toEqual([['br', 'Brazil'], ['pt', 'Portugal']]);
    await changeLanguage('en-es');
    expect(choices()).toEqual([['', 'the word list'], ['es', 'Spain'], ['latam', 'Latin America']]);
    expect(picker().value).toBe('');
    await changeLanguage('en-de');
    expect(row().hidden).toBe(true);
  });

  it('does not show a Spanish choice that was saved for a Portuguese list', async () => {
    await openSettings({ pack: 'en-pt', variant: 'latam' });
    expect(picker().value).toBe('br');
  });
});
