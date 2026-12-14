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
const row = () => document.getElementById('furigana-row') as HTMLLabelElement;
const box = () => document.getElementById('furigana') as HTMLInputElement;

/** Loads the settings page markup and runs its script against saved settings. */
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

describe('settings page furigana switch', () => {
  it('is a hidden row by default, with its label tied to the checkbox', () => {
    const doc = new DOMParser().parseFromString(optionsHtml, 'text/html');
    const label = doc.getElementById('furigana-row')!;
    expect(label.tagName).toBe('LABEL');
    expect(label.classList.contains('row')).toBe(true);
    expect(label.hasAttribute('hidden')).toBe(true);
    expect(label.querySelector('#furigana')?.getAttribute('type')).toBe('checkbox');
    expect(label.closest('section')?.getAttribute('aria-labelledby')).toBe('h-reading');
  });

  it('shows the saved value when Japanese is chosen', async () => {
    await openSettings({ pack: 'en-ja', furigana: true });
    expect(row().hidden).toBe(false);
    expect(box().checked).toBe(true);

    await openSettings({ pack: 'en-ja', furigana: false });
    expect(row().hidden).toBe(false);
    expect(box().checked).toBe(false);
  });

  it('is hidden for Spanish, French, German and Italian', async () => {
    for (const pack of ['en-es', 'en-fr', 'en-de', 'en-it']) {
      await openSettings({ pack, furigana: true });
      expect(row().hidden, pack).toBe(true);
    }
  });

  it('appears and disappears when the language changes on the page', async () => {
    await openSettings({ pack: 'en-es', furigana: true });
    expect(row().hidden).toBe(true);
    await changeLanguage('en-ja');
    expect(row().hidden).toBe(false);
    expect(box().checked).toBe(true);
    await changeLanguage('en-de');
    expect(row().hidden).toBe(true);
  });

  it('saves the switch when it is toggled', async () => {
    const store = await openSettings({ pack: 'en-ja', furigana: false });
    box().checked = true;
    box().dispatchEvent(new Event('change'));
    await tick();
    expect((await store.getSettings()).furigana).toBe(true);

    box().checked = false;
    box().dispatchEvent(new Event('change'));
    await tick();
    expect((await store.getSettings()).furigana).toBe(false);
  });
});
