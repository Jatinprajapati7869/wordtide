// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const getAll = vi.fn();
vi.mock('wxt/browser', () => ({
  browser: {
    commands: { getAll },
    storage: {
      local: { get: async () => ({}), set: async () => {}, remove: async () => {} },
      onChanged: { addListener: () => {} },
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }) },
  },
}));

const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8') as string;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const hint = () => document.getElementById('toggle-shortcut') as HTMLElement;

async function openSettings() {
  vi.resetModules();
  document.body.innerHTML = new DOMParser()
    .parseFromString(optionsHtml, 'text/html')
    .body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/options/main');
  await tick();
}

describe('settings page toggle shortcut hint (#302)', () => {
  it('starts hidden right under the enabled switch label', () => {
    const doc = new DOMParser().parseFromString(optionsHtml, 'text/html');
    const el = doc.getElementById('toggle-shortcut')!;
    expect(el.tagName).toBe('SMALL');
    expect(el.hasAttribute('hidden')).toBe(true);
    expect(el.closest('label')?.querySelector('#enabled')).not.toBeNull();
  });

  it('shows the shortcut returned by browser.commands.getAll() for toggle', async () => {
    getAll.mockResolvedValueOnce([
      { name: 'other', shortcut: 'Ctrl+K' },
      { name: 'toggle', shortcut: 'Alt+Shift+W' },
    ]);
    await openSettings();
    expect(hint().hidden).toBe(false);
    expect(hint().textContent).toContain('Alt+Shift+W');

    getAll.mockResolvedValueOnce([{ name: 'toggle', shortcut: 'Ctrl+Shift+Y' }]);
    await openSettings();
    expect(hint().hidden).toBe(false);
    expect(hint().textContent).toContain('Ctrl+Shift+Y');
  });

  it('stays hidden when toggle is unassigned, missing, or getAll rejects', async () => {
    for (const impl of [
      () => Promise.resolve([{ name: 'toggle', shortcut: '' }]),
      () => Promise.resolve([{ name: 'other', shortcut: 'Ctrl+K' }]),
      () => Promise.reject(new Error('unavailable')),
    ]) {
      getAll.mockImplementationOnce(impl);
      await openSettings();
      expect(hint().hidden).toBe(true);
      expect(hint().textContent).toBe('');
    }
  });
});
