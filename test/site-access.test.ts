// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let runtimeUrl = 'chrome-extension://abcdefghijklmnop/';
let hasAllUrls = true;
let throwContains = false;
const containsCalls: unknown[] = [];

vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { getURL: (path: string) => `${runtimeUrl}${path}`, openOptionsPage: vi.fn(), id: 'test' },
    permissions: {
      contains: async (query: unknown) => {
        containsCalls.push(query);
        if (throwContains) throw new Error('boom');
        return hasAllUrls;
      },
    },
    tabs: { query: async () => [{ url: 'https://example.com/article' }], create: vi.fn(), update: vi.fn(), getCurrent: async () => undefined },
    storage: {
      local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined },
      sync: { get: async () => ({}), set: async () => undefined, remove: async () => undefined, getBytesInUse: async () => 0 },
      onChanged: { addListener: () => undefined, removeListener: () => undefined },
    },
  },
}));

const { isFirefoxRuntime, needsFirefoxSiteAccess } = await import('../src/lib/site-access');

beforeEach(() => {
  runtimeUrl = 'chrome-extension://abcdefghijklmnop/';
  hasAllUrls = true;
  throwContains = false;
  containsCalls.length = 0;
});

describe('needsFirefoxSiteAccess', () => {
  it('returns false on Chrome without querying permissions', async () => {
    expect(isFirefoxRuntime()).toBe(false);
    expect(await needsFirefoxSiteAccess()).toBe(false);
    expect(containsCalls).toEqual([]);
  });

  it('returns true on Firefox when <all_urls> is not granted yet', async () => {
    runtimeUrl = 'moz-extension://12345678-1234-1234-1234-1234567890ab/';
    hasAllUrls = false;
    expect(isFirefoxRuntime()).toBe(true);
    expect(await needsFirefoxSiteAccess()).toBe(true);
    expect(containsCalls).toEqual([{ origins: ['<all_urls>'] }]);
  });

  it('returns false on Firefox once <all_urls> is granted', async () => {
    runtimeUrl = 'moz-extension://12345678-1234-1234-1234-1234567890ab/';
    hasAllUrls = true;
    expect(await needsFirefoxSiteAccess()).toBe(false);
  });

  it('returns false when permissions.contains throws', async () => {
    runtimeUrl = 'moz-extension://12345678-1234-1234-1234-1234567890ab/';
    throwContains = true;
    expect(await needsFirefoxSiteAccess()).toBe(false);
  });

  it('shows the hint in the popup on Firefox without access and hides it on Chrome', async () => {
    const html = readFileSync('src/entrypoints/popup/index.html', 'utf8');
    const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

    runtimeUrl = 'moz-extension://12345678-1234-1234-1234-1234567890ab/';
    hasAllUrls = false;
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
    await import('../src/entrypoints/popup/main');
    for (let i = 0; i < 10; i++) await tick();
    expect(document.getElementById('firefox-access-note')!.hidden).toBe(false);

    runtimeUrl = 'chrome-extension://abcdefghijklmnop/';
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
    await import('../src/entrypoints/popup/main');
    for (let i = 0; i < 10; i++) await tick();
    expect(document.getElementById('firefox-access-note')!.hidden).toBe(true);
  });
});
