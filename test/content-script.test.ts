import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWAP_CLASS } from '../src/lib/dom';
import { HREF_POLL } from '../src/lib/live';

const data = new Map<string, unknown>();
const gate = { hold: null as Promise<void> | null, holdSettingsOnce: false, held: 0 };
const listeners: Array<(changes: Record<string, { newValue?: unknown }>, area: string) => void> = [];
const messageListeners: Array<(message: unknown) => void> = [];
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => {
          if (key === 'settings' && gate.holdSettingsOnce && gate.hold) {
            gate.holdSettingsOnce = false;
            gate.held++;
            await gate.hold;
          }
          return data.has(key) ? { [key]: data.get(key) } : {};
        },
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
      sync: { get: async () => ({}), set: async () => undefined, remove: async () => undefined, getBytesInUse: async () => 0 },
      onChanged: {
        addListener: (fn: (typeof listeners)[number]) => void listeners.push(fn),
        removeListener: (fn: (typeof listeners)[number]) => {
          const at = listeners.indexOf(fn);
          if (at >= 0) listeners.splice(at, 1);
        },
      },
    },
    runtime: {
      getURL: (path: string) => path,
      id: 'test',
      onMessage: {
        addListener: (fn: (typeof messageListeners)[number]) => void messageListeners.push(fn),
        removeListener: (fn: (typeof messageListeners)[number]) => {
          const at = messageListeners.indexOf(fn);
          if (at >= 0) messageListeners.splice(at, 1);
        },
      },
    },
    tabs: { getCurrent: async () => undefined },
  },
}));

const { default: content, stopContentScript } = await import('../src/entrypoints/content/index');
const { getProgress } = await import('../src/lib/store');

// Short sentences at a medium gap so the first words are spread out and the page cap is the only limit.
const PROSE = 'Time is money here. People see the day. Life is new. Money is time. ' + 'People say the day is new. Time is life. Money is here. '.repeat(8);
const tick = () => vi.advanceTimersByTimeAsync(0);
async function settle() {
  // Drain pending storage work without firing the live observer debounce.
  await tick();
}
const swapped = () => [...document.querySelectorAll<HTMLElement>('.' + SWAP_CLASS)];
/** `data-source` is the word list key, so it does not depend on how the page capitalised it. */
const sources = () => swapped().map((el) => el.dataset.source);
const cardRoot = () => document.querySelector('wordtide-card')!.shadowRoot!;

async function open(html: string, settings?: Record<string, unknown>) {
  listeners.length = 0;
  messageListeners.length = 0;
  stopContentScript();
  data.clear();
  if (settings) data.set('settings', settings);
  document.documentElement.removeAttribute('lang');
  document.body.innerHTML = html;
  // The definition's type carries the WXT context; this script reads nothing from it.
  await (content.main as () => Promise<void>)();
  await settle();
}

/** The popup writes settings and the background script fires the change every content script listens to. */
async function saveSettings(patch: Record<string, unknown>) {
  const next = { ...((data.get('settings') as Record<string, unknown>) ?? {}), ...patch };
  data.set('settings', next);
  for (const listen of listeners) listen({ settings: { newValue: next } }, 'local');
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  gate.hold = null;
  gate.holdSettingsOnce = false;
  gate.held = 0;
  document.body.innerHTML = '';
});

afterEach(() => {
  stopContentScript();
  vi.useRealTimers();
  document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
  history.replaceState(null, '', '/');
});

describe('the content script', () => {
  it('swaps the page for the saved pack and level', async () => {
    await open(`<p>${PROSE}</p>`);
    expect(sources()).toEqual(expect.arrayContaining(['time', 'people']));
    expect(sources().length).toBeGreaterThan(3);
    const el = swapped()[0]!;
    expect(el.getAttribute('role')).toBe('button');
    expect(el.getAttribute('aria-haspopup')).toBe('dialog');
    expect(el.dataset.target).toBeTruthy();
  });

  it('leaves a page alone when wordtide is off or the site is paused', async () => {
    await open(`<p>${PROSE}</p>`, { enabled: false });
    expect(swapped()).toHaveLength(0);
    await open(`<p>${PROSE}</p>`, { enabled: true, disabledSites: [location.hostname] });
    expect(swapped()).toHaveLength(0);
  });

  it('re-renders on a settings change and restores the page when wordtide is turned off', async () => {
    await open(`<p>${PROSE}</p>`);
    const painted = swapped().length;
    expect(painted).toBeGreaterThan(0);
    await saveSettings({ density: 'low' });
    expect(swapped().length).toBeGreaterThan(0);
    expect(swapped().length).toBeLessThan(painted);
    await saveSettings({ enabled: false });
    expect(swapped()).toHaveLength(0);
    expect(document.body.textContent).toBe(PROSE);
    await saveSettings({ enabled: true });
    expect(swapped().length).toBeGreaterThan(0);
  });

  it('takes a known word out of every copy and keeps the rest', async () => {
    await open(`<p>${PROSE}</p>`, { density: 'high' });
    expect(sources().filter((word) => word === 'time').length).toBeGreaterThan(1);
    swapped().find((node) => node.dataset.source === 'time')!.click();
    cardRoot().querySelector<HTMLButtonElement>('.known')!.click();
    await settle();
    expect(sources()).not.toContain('time');
    expect(sources().length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('Time is money');
    expect(await getProgress('en-es')).toEqual({ time: 'known' });
  });

  it('marks a word as learning without removing it', async () => {
    await open(`<p>${PROSE}</p>`, { density: 'high' });
    const el = swapped().find((node) => node.dataset.source === 'time')!;
    el.click();
    cardRoot().querySelector<HTMLButtonElement>('.learning')!.click();
    await settle();
    expect(sources()).toContain('time');
    expect(swapped().find((node) => node.dataset.source === 'time')!.dataset.state).toBe('learning');
    expect(await getProgress('en-es')).toEqual({ time: 'learning' });
  });

  it('restores the page and stops swapping on a built-in skip path', async () => {
    await open(`<p>${PROSE}</p>`);
    expect(swapped().length).toBeGreaterThan(0);
    // A single-page app replaces its view after changing the address, which wakes the watcher.
    history.pushState(null, '', '/login');
    const view = document.createElement('p');
    view.textContent = 'Sign in to continue.';
    document.body.append(view);
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(swapped()).toHaveLength(0);
    // Every swapped word is back to the page's own text; the new view is still there.
    expect(document.body.textContent).toBe(PROSE + 'Sign in to continue.');
    const added = document.createElement('p');
    added.textContent = 'Time is money.';
    document.body.append(added);
    await vi.advanceTimersByTimeAsync(300);
    await settle();
    expect(swapped()).toHaveLength(0);
  });

  it('tracks live swaps after navigating away from a skip path and restores when disabled', async () => {
    history.replaceState(null, '', '/login');
    await open('<p>Sign in to continue.</p>');
    expect(swapped()).toHaveLength(0);
    history.pushState(null, '', '/');
    const view = document.createElement('p');
    view.textContent = PROSE;
    document.body.append(view);
    await vi.advanceTimersByTimeAsync(HREF_POLL);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(swapped().length).toBeGreaterThan(0);
    await saveSettings({ enabled: false });
    expect(swapped()).toHaveLength(0);
    expect(document.body.textContent).toBe('Sign in to continue.' + PROSE);
  });

  it('lets a newer render win over a slower older one', async () => {
    await open(`<p>${PROSE}</p>`);
    const painted = swapped().length;
    let release!: () => void;
    gate.hold = new Promise<void>((resolve) => { release = resolve; });
    gate.holdSettingsOnce = true;
    // The first render reads the slow settings (low density); the second reads high density and paints.
    data.set('settings', { enabled: true, disabledSites: [], density: 'low', pack: 'en-es', levels: {}, furigana: false });
    for (const listen of listeners) listen({ settings: { newValue: data.get('settings') } }, 'local');
    await tick();
    data.set('settings', { enabled: true, disabledSites: [], density: 'high', pack: 'en-es', levels: {}, furigana: false });
    for (const listen of listeners) listen({ settings: { newValue: data.get('settings') } }, 'local');
    await settle();
    const newer = swapped().length;
    expect(gate.held).toBe(1);
    release();
    await settle();
    // The stale low-density paint must not replace the newer high-density one.
    expect(newer).toBeGreaterThan(painted);
    expect(swapped().length).toBe(newer);
  });

  it('navigates between swapped words via extension command messages unless a card is open', async () => {
    await open(`<p>${PROSE}</p>`);
    const words = swapped();
    expect(words.length).toBeGreaterThan(1);

    for (const fn of messageListeners) fn({ type: 'wordtide:focus-word', direction: 'next' });
    expect(document.activeElement).toBe(words[0]);

    for (const fn of messageListeners) fn({ type: 'wordtide:focus-word', direction: 'next' });
    expect(document.activeElement).toBe(words[1]);

    for (const fn of messageListeners) fn({ type: 'wordtide:focus-word', direction: 'prev' });
    expect(document.activeElement).toBe(words[0]);

    words[0]!.click();
    expect(cardRoot().querySelector<HTMLElement>('.card')!.hidden).toBe(false);
    for (const fn of messageListeners) fn({ type: 'wordtide:focus-word', direction: 'next' });
    expect(document.activeElement).not.toBe(words[1]);
  });
});