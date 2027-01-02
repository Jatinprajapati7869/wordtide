// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const data = new Map<string, unknown>();
const createTab = vi.fn(async (_options: { url: string }) => undefined);
let runtimeUrl = 'moz-extension://test/';
vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { getURL: (path: string) => runtimeUrl + path, openOptionsPage: vi.fn(), id: 'test' },
    tabs: { query: async () => [], create: createTab },
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([key, value]) => data.set(key, value)),
        remove: async (key: string) => void data.delete(key),
      },
      sync: { get: async () => ({}), set: async () => undefined, remove: async () => undefined, getBytesInUse: async () => 0 },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  },
}));

const html = readFileSync('src/entrypoints/popup/index.html', 'utf8');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const marks = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`word-${i}`, 'known']));
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function openPopup() {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/popup/main');
  await tick();
}

beforeEach(() => {
  data.clear();
  createTab.mockClear();
  runtimeUrl = 'moz-extension://test/';
  vi.spyOn(window, 'close').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('rate and share milestone', () => {
  it('counts known marks across languages, not learning marks', async () => {
    data.set('progress:en-es', marks(12));
    data.set('progress:en-ja', { ...marks(12), extra: 'learning' });
    await openPopup();
    expect($('rate-prompt').hidden).toBe(true);
    data.set('progress:en-ja', marks(13));
    await openPopup();
    expect($('rate-prompt').hidden).toBe(false);
  });

  it.each(['rate-dismiss', 'rate-link', 'share-link'])('stays dismissed after %s and reopening the popup', async (id) => {
    data.set('progress:en-fr', marks(25));
    await openPopup();
    expect($('rate-prompt').hidden).toBe(false);
    $(id).click();
    await tick();
    expect(data.get('ratePromptDismissed')).toBe(true);
    expect($('rate-prompt').hidden).toBe(true);
    if (id === 'rate-link') expect(createTab).toHaveBeenCalledWith({ url: 'https://addons.mozilla.org/en-US/firefox/addon/wordtide/' });
    if (id === 'share-link') expect(createTab).toHaveBeenCalledWith({ url: 'https://github.com/Jatinprajapati7869/wordtide' });
    if (id === 'rate-dismiss') expect(createTab).not.toHaveBeenCalled();
    data.set('progress:en-fr', marks(30));
    await openPopup();
    expect($('rate-prompt').hidden).toBe(true);
  });

  it('leaves share and dismiss available without a Chrome store link', async () => {
    runtimeUrl = 'chrome-extension://test/';
    data.set('progress:en-it', marks(25));
    await openPopup();
    expect($('rate-prompt').hidden).toBe(false);
    expect($('rate-link').hidden).toBe(true);
    expect($('share-link').hidden).toBe(false);
    expect($('rate-dismiss').hidden).toBe(false);
  });

  it('selects the official store only for a supported browser', async () => {
    const { rateStoreUrl } = await import('../src/lib/rate-prompt');
    expect(rateStoreUrl(true, '')).toBe('https://addons.mozilla.org/en-US/firefox/addon/wordtide/');
    expect(rateStoreUrl(false, 'Mozilla/5.0 Chrome/130.0 Edg/130.0')).toBe('https://microsoftedge.microsoft.com/addons/detail/mjhndpnahdlgjkpinpminlnlekjeaboh');
    expect(rateStoreUrl(false, 'Mozilla/5.0 Chrome/130.0')).toBeUndefined();
  });
});
