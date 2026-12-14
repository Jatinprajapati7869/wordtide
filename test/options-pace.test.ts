// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { t } from '../src/lib/i18n';
import { DENSITY, type Density } from '../src/lib/swap';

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
const hint = () => document.getElementById('density-hint') as HTMLElement;
const chosen = () => (document.querySelector('input[name="density"]:checked') as HTMLInputElement | null)?.value;
const detail = (value: Density) => t('optionsDensityDetail', [String(DENSITY[value].max), String(DENSITY[value].gap)]);

/** Loads the settings page markup and runs its script against saved settings. */
async function openSettings(settings: Record<string, unknown> = {}) {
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

describe('settings page words-per-page control', () => {
  it('labels the radios with the swap planner caps and describes the group', () => {
    const doc = new DOMParser().parseFromString(optionsHtml, 'text/html');
    const group = doc.querySelector('.seg.pace')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(group.getAttribute('aria-labelledby')).toBe('density-label');
    expect(group.getAttribute('aria-describedby')).toBe('density-hint');
    const label = doc.getElementById('density-label')!;
    const hintEl = doc.getElementById('density-hint')!;
    expect(label.textContent?.trim()).toBe('Words per page');
    expect(label.contains(hintEl)).toBe(false);
    expect(hintEl.textContent).toBe(detail('medium'));
    for (const key of Object.keys(DENSITY) as Density[]) {
      const radio = doc.querySelector(`input[name="density"][value="${key}"]`) as HTMLInputElement;
      expect(radio).toBeTruthy();
      expect(doc.getElementById(`density-${key}-n`)?.textContent).toBe(String(DENSITY[key].max));
    }
  });

  it('starts on the medium cap and spells out that choice', async () => {
    await openSettings({});
    expect(chosen()).toBe('medium');
    expect(hint().textContent).toBe(detail('medium'));
    expect(document.getElementById('density-medium-n')!.textContent).toBe(String(DENSITY.medium.max));
  });

  it('shows the saved choice and its spacing', async () => {
    await openSettings({ density: 'low' });
    expect(chosen()).toBe('low');
    expect(hint().textContent).toBe(detail('low'));

    await openSettings({ density: 'high' });
    expect(chosen()).toBe('high');
    expect(hint().textContent).toBe(detail('high'));
  });

  it('saves a new choice and updates the hint', async () => {
    const store = await openSettings({ density: 'medium' });
    const high = document.querySelector('input[name="density"][value="high"]') as HTMLInputElement;
    high.checked = true;
    high.dispatchEvent(new Event('change'));
    await tick();
    expect(hint().textContent).toBe(detail('high'));
    expect((await store.getSettings()).density).toBe('high');
  });
});
