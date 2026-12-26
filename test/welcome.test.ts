// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_TEXT } from '../src/entrypoints/welcome/demo';
import { SWAP_CLASS } from '../src/lib/dom';
import { LEVELS, PACKS, type PackId } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const data = new Map<string, unknown>();
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => data.set(k, v)),
        remove: async (key: string) => void data.delete(key),
      },
    },
    tabs: { getCurrent: async () => undefined },
  },
}));

const welcomeHtml = readFileSync('src/entrypoints/welcome/index.html', 'utf8');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const demoWords = () => [...document.querySelectorAll<HTMLElement>(`#demo .${SWAP_CLASS}`)];

async function openWelcome(settings?: Record<string, unknown>) {
  data.clear();
  if (settings) data.set('settings', settings);
  vi.resetModules();
  document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
  document.body.innerHTML = new DOMParser().parseFromString(welcomeHtml, 'text/html').body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/welcome/main');
  await tick();
}

describe('welcome page demo', () => {
  // The two levels the welcome page offers. If a pack change empties the demo, a new user would see a plain paragraph.
  it.each((Object.keys(PACKS) as PackId[]).flatMap((id) => [1, 3].map((level) => [id, level] as const)))(
    'swaps at least three words in %s at level %i',
    (id, level) => {
      expect(LEVELS).toContain(level);
      const swaps = createPlanner(PACKS[id], { level: level as 1 | 3, progress: {}, density: 'high' })(DEMO_TEXT);
      expect(swaps.length).toBeGreaterThanOrEqual(3);
    },
  );
});

describe('welcome markup', () => {
  it('puts language, level and start reading in the hero, next to the live demo', () => {
    const doc = new DOMParser().parseFromString(welcomeHtml, 'text/html');
    const hero = doc.querySelector('.hero')!;
    const pack = hero.querySelector('#pack');
    const level = [...hero.querySelectorAll<HTMLInputElement>('input[name="know"]')];
    const done = hero.querySelector('#done');
    expect(pack).toBeTruthy();
    expect(level.map((input) => input.value)).toEqual(['1', '3']);
    expect(done).toBeTruthy();
    expect(hero.querySelector('#demo')).toBeTruthy();
    expect(hero.querySelector('#pair')).toBeTruthy();
    expect(pack!.compareDocumentPosition(done!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(level[0]!.compareDocumentPosition(done!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('welcome page', () => {
  afterEach(() => {
    document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
    document.body.innerHTML = '';
  });

  it('swaps the demo and shows the first word as original → translation', async () => {
    await openWelcome();
    const word = demoWords()[0];
    expect(word).toBeTruthy();
    expect(word!.classList.contains('example')).toBe(true);
    expect(document.getElementById('pair')?.hidden).toBe(false);
    expect(document.getElementById('pair-from')?.textContent).toBe(word!.dataset.original);
    expect(document.getElementById('pair-to')?.textContent).toBe(word!.dataset.target);
    expect(document.getElementById('pair-to')?.lang).toBe(word!.lang);
  });

  it('updates the demo and the pair when the language changes', async () => {
    await openWelcome();
    const select = document.getElementById('pack') as HTMLSelectElement;
    select.value = 'en-ja';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(demoWords()[0]?.lang).toBe('ja'));
    const word = demoWords()[0]!;
    expect(document.getElementById('pair-from')?.textContent).toBe(word.dataset.original);
    expect(document.getElementById('pair-to')?.textContent).toBe(word.dataset.target);
    expect(document.getElementById('pair-to')?.lang).toBe('ja');
  });

  it('updates the demo when the starting level changes', async () => {
    await openWelcome();
    const before = demoWords().map((el) => el.textContent).join();
    const level3 = document.querySelector<HTMLInputElement>('input[name="know"][value="3"]')!;
    level3.checked = true;
    level3.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(demoWords().map((el) => el.textContent).join()).not.toBe(before);
    });
  });

  it('opens with the saved language and starting level', async () => {
    await openWelcome({ pack: 'en-de', levels: { 'en-de': 3 } });
    expect((document.getElementById('pack') as HTMLSelectElement).value).toBe('en-de');
    expect(document.querySelector<HTMLInputElement>('input[name="know"][value="3"]')?.checked).toBe(true);
    expect(demoWords()[0]?.lang).toBe('de');
    expect(document.getElementById('pair-to')?.lang).toBe('de');
  });

  it('saves the language you pick', async () => {
    await openWelcome();
    const select = document.getElementById('pack') as HTMLSelectElement;
    select.value = 'en-fr';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(demoWords()[0]?.lang).toBe('fr'));
    const store = await import('../src/lib/store');
    expect(await store.getSettings()).toMatchObject({ pack: 'en-fr', level: 1 });
    expect(await store.getProgress('en-fr')).toEqual({});
  });

  it('keeps a language’s saved level when switching languages, and reflects it in the radios and demo', async () => {
    await openWelcome({ pack: 'en-es', levels: { 'en-es': 1, 'en-de': 5 } });
    const select = document.getElementById('pack') as HTMLSelectElement;
    select.value = 'en-de';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(demoWords()[0]?.lang).toBe('de'));

    const store = await import('../src/lib/store');
    expect(await store.getSettings()).toMatchObject({ pack: 'en-de', level: 5 });
    expect(document.querySelector<HTMLInputElement>('input[name="know"][value="3"]')?.checked).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[name="know"][value="1"]')?.checked).toBe(false);

    const expected = createPlanner(PACKS['en-de'], { level: 3, progress: {}, density: 'high' })(DEMO_TEXT)
      .map((s) => s.entry.target);
    expect(demoWords().map((el) => el.textContent)).toEqual(expected);
  });

  it('still saves the level when a level radio is picked', async () => {
    await openWelcome({ pack: 'en-es', levels: { 'en-es': 1, 'en-de': 5 } });
    const select = document.getElementById('pack') as HTMLSelectElement;
    select.value = 'en-de';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(demoWords()[0]?.lang).toBe('de'));

    const level1 = document.querySelector<HTMLInputElement>('input[name="know"][value="1"]')!;
    level1.checked = true;
    level1.dispatchEvent(new Event('change'));
    const store = await import('../src/lib/store');
    await vi.waitFor(async () => expect((await store.getSettings()).level).toBe(1));

    const expected = createPlanner(PACKS['en-de'], { level: 1, progress: {}, density: 'high' })(DEMO_TEXT)
      .map((s) => s.entry.target);
    await vi.waitFor(() => expect(demoWords().map((el) => el.textContent)).toEqual(expected));
  });
});
