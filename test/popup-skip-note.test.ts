// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let tabUrl: string | undefined = 'https://example.com/article';
const data = new Map<string, unknown>();
const listeners: Array<(changes: Record<string, unknown>, area: string) => void> = [];
vi.mock('wxt/browser', () => ({
  browser: {
    tabs: { query: async () => (tabUrl ? [{ url: tabUrl }] : []), create: vi.fn(), update: vi.fn() },
    runtime: { getURL: (path: string) => path, openOptionsPage: vi.fn(), id: 'test' },
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
      sync: { get: async () => ({}), set: async () => undefined, remove: async () => undefined, getBytesInUse: async () => 0 },
      onChanged: { addListener: (fn: (typeof listeners)[number]) => void listeners.push(fn), removeListener: () => undefined },
    },
  },
}));

const html = readFileSync('src/entrypoints/popup/index.html', 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function open(url: string | undefined) {
  tabUrl = url;
  data.clear();
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/popup/main');
  for (let i = 0; i < 10; i++) await tick();
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

describe('popup built-in skip note', () => {
  it('explains the skip on a built-in host and disables the switch', async () => {
    await open('https://mail.google.com/mail/u/0/#inbox');
    expect($('skip-note').hidden).toBe(false);
    expect($('skip-note').textContent).toContain('wordtide skips sign-in, payment and editor pages.');
    expect($<HTMLInputElement>('siteOff').disabled).toBe(true);
    expect($<HTMLInputElement>('siteOff').checked).toBe(true);
  });

  it('explains the skip on a sign-in path of an ordinary host', async () => {
    await open('https://example.com/login?next=/home');
    expect($('skip-note').hidden).toBe(false);
    expect($<HTMLInputElement>('siteOff').disabled).toBe(true);
  });

  it('keeps the note hidden and the switch usable on an ordinary page', async () => {
    await open('https://example.com/article');
    expect($('skip-note').hidden).toBe(true);
    const siteOff = $<HTMLInputElement>('siteOff');
    expect(siteOff.disabled).toBe(false);
    expect(siteOff.checked).toBe(false);
    siteOff.checked = true;
    siteOff.dispatchEvent(new Event('change'));
    await tick();
    expect((data.get('settings') as { disabledSites: string[] }).disabledSites).toEqual(['example.com']);
  });

  it('saves the canonical bracketed IPv6 host when paused from the popup', async () => {
    await open('http://[0:0:0:0:0:0:0:1]:8080/path');
    const siteOff = $<HTMLInputElement>('siteOff');
    expect(siteOff.disabled).toBe(false);
    expect(siteOff.checked).toBe(false);
    siteOff.checked = true;
    siteOff.dispatchEvent(new Event('change'));
    await tick();
    expect((data.get('settings') as { disabledSites: string[] }).disabledSites).toEqual(['[::1]']);
  });

  it('keeps the note and switch hidden for a page without an http host', async () => {
    await open(undefined);
    expect($('skip-note').hidden).toBe(true);
    expect($<HTMLInputElement>('siteOff').disabled).toBe(true);
  });
});
