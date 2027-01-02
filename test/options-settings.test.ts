// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../src/lib/i18n';

const state = vi.hoisted(() => ({
  local: new Map<string, unknown>(),
  sync: new Map<string, unknown>(),
  listeners: [] as ((changes: Record<string, unknown>, area: string) => void)[],
  quotas: { QUOTA_BYTES: 102400, QUOTA_BYTES_PER_ITEM: 8192 },
  failSyncSet: false,
  getCommands: vi.fn<() => Promise<{ name: string; shortcut?: string }[]>>(),
}));

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string | string[] | null) => {
          if (key === null) return Object.fromEntries(state.local);
          const keys = Array.isArray(key) ? key : [key];
          return Object.fromEntries(keys.filter((k) => state.local.has(k)).map((k) => [k, structuredClone(state.local.get(k))]));
        },
        set: async (items: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(items)) state.local.set(k, structuredClone(v));
          for (const fn of state.listeners) fn(Object.fromEntries(Object.keys(items).map((k) => [k, {}])), 'local');
        },
        remove: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          for (const k of keys) state.local.delete(k);
          for (const fn of state.listeners) fn(Object.fromEntries(keys.map((k) => [k, {}])), 'local');
        },
      },
      sync: {
        QUOTA_BYTES: state.quotas.QUOTA_BYTES,
        QUOTA_BYTES_PER_ITEM: state.quotas.QUOTA_BYTES_PER_ITEM,
        get: async (key: string | string[] | null) => {
          if (key === null) return Object.fromEntries(state.sync);
          const keys = Array.isArray(key) ? key : [key];
          return Object.fromEntries(keys.filter((k) => state.sync.has(k)).map((k) => [k, structuredClone(state.sync.get(k))]));
        },
        set: async (items: Record<string, unknown>) => {
          if (state.failSyncSet) throw new Error('quota exceeded');
          for (const [k, v] of Object.entries(items)) state.sync.set(k, structuredClone(v));
        },
        remove: async (key: string | string[]) => {
          for (const k of Array.isArray(key) ? key : [key]) state.sync.delete(k);
        },
      },
      onChanged: {
        addListener: (fn: (changes: Record<string, unknown>, area: string) => void) => {
          state.listeners.push(fn);
        },
      },
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }) },
    commands: { getAll: state.getCommands },
  },
}));

const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8') as string;
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

async function openSettings(
  seedLocal: Record<string, unknown> = {},
  getCommands: () => Promise<{ name: string; shortcut?: string }[]> = async () => [],
) {
  state.local.clear();
  state.sync.clear();
  state.listeners.length = 0;
  state.failSyncSet = false;
  state.getCommands.mockReset().mockImplementation(getCommands);
  for (const [k, v] of Object.entries(seedLocal)) state.local.set(k, structuredClone(v));
  vi.resetModules();
  document.body.innerHTML = new DOMParser()
    .parseFromString(optionsHtml, 'text/html')
    .body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  const store = await import('../src/lib/store');
  await import('../src/entrypoints/options/main');
  await tick();
  return store;
}

function chooseFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

afterEach(() => {
  window.onfocus = null;
  vi.restoreAllMocks();
});

describe('settings page toggle shortcut', () => {
  it('starts with the hint hidden before the browser supplies its assigned shortcut', () => {
    const doc = new DOMParser().parseFromString(optionsHtml, 'text/html');
    const hint = doc.getElementById('toggle-shortcut') as HTMLElement;
    const enabled = doc.getElementById('enabled') as HTMLInputElement;
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toBe('');
    expect(enabled.closest('label')?.contains(hint)).toBe(true);
    expect(enabled.getAttribute('aria-labelledby')).toBe('enabled-label');
    expect(enabled.getAttribute('aria-describedby')).toBe('toggle-shortcut');
  });

  it('shows the actual toggle shortcut rather than the manifest default or another command', async () => {
    await openSettings({}, async () => [
      { name: '_execute_action', shortcut: 'Alt+Shift+W' },
      { name: 'toggle', shortcut: 'Ctrl+Shift+Y' },
    ]);
    const hint = document.getElementById('toggle-shortcut') as HTMLElement;
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe('Keyboard shortcut: Ctrl+Shift+Y');
  });

  it.each([
    { commands: [{ name: 'toggle', shortcut: '' }] },
    { commands: [{ name: 'toggle' }] },
    { commands: [{ name: '_execute_action', shortcut: 'Alt+Shift+W' }] },
    { commands: [] },
  ])('hides the hint when toggle has no shortcut (%j)', async ({ commands }) => {
    await openSettings({}, async () => commands);
    const hint = document.getElementById('toggle-shortcut') as HTMLElement;
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toBe('');
  });

  it('keeps other settings usable when shortcut lookup fails', async () => {
    await openSettings({ settings: { enabled: false } }, async () => { throw new Error('unavailable'); });
    expect(document.getElementById('toggle-shortcut')?.hidden).toBe(true);
    expect((document.getElementById('enabled') as HTMLInputElement).checked).toBe(false);
  });

  it('does not replace the latest shortcut with an older, slower lookup', async () => {
    await openSettings();
    let resolveOld!: (commands: { name: string; shortcut?: string }[]) => void;
    state.getCommands.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    window.dispatchEvent(new Event('focus'));
    state.getCommands.mockResolvedValue([{ name: 'toggle', shortcut: 'Ctrl+Shift+Y' }]);
    window.dispatchEvent(new Event('focus'));
    await tick();
    resolveOld([{ name: 'toggle', shortcut: 'Alt+Shift+W' }]);
    await tick();
    expect(document.getElementById('toggle-shortcut')?.textContent).toBe('Keyboard shortcut: Ctrl+Shift+Y');
  });

  it('refreshes the hint on return from browser shortcut settings and clears removed assignments', async () => {
    await openSettings({}, async () => [{ name: 'toggle', shortcut: 'Alt+Shift+W' }]);
    const hint = document.getElementById('toggle-shortcut') as HTMLElement;
    expect(hint.textContent).toBe('Keyboard shortcut: Alt+Shift+W');
    state.getCommands.mockResolvedValue([{ name: 'toggle', shortcut: 'Ctrl+Shift+Y' }]);
    window.dispatchEvent(new Event('focus'));
    await tick();
    expect(hint.textContent).toBe('Keyboard shortcut: Ctrl+Shift+Y');
    state.getCommands.mockResolvedValue([{ name: 'toggle', shortcut: '' }]);
    window.dispatchEvent(new Event('focus'));
    await tick();
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toBe('');
  });
});

describe('settings page sync, site-list, backup, and reset wiring', () => {
  it('toggles sync and sync-marks and rolls back when sync rejects or settings sync is off', async () => {
    await openSettings({ settings: { pack: 'en-es' } });
    const syncBox = document.getElementById('sync') as HTMLInputElement;
    const marksBox = document.getElementById('sync-marks') as HTMLInputElement;
    const status = document.getElementById('sync-status') as HTMLElement;

    // Turning on sync-marks while settings sync is off rolls back.
    marksBox.disabled = false;
    marksBox.checked = true;
    marksBox.dispatchEvent(new Event('change'));
    await tick();
    expect(marksBox.checked).toBe(false);
    expect(status.textContent).toBe(t('syncMarksNeedSettings'));
    expect(status.classList.contains('error')).toBe(true);

    // Enable settings sync successfully.
    syncBox.checked = true;
    syncBox.dispatchEvent(new Event('change'));
    await tick();
    expect(status.textContent).toBe(t('syncOn'));
    expect(marksBox.disabled).toBe(false);

    // Enable sync-marks successfully.
    marksBox.checked = true;
    marksBox.dispatchEvent(new Event('change'));
    await tick();
    expect(status.textContent).toBe(t('syncMarksOn'));

    // Quota / storage failure on disabling sync rolls back checkbox.
    state.failSyncSet = false;
    const store = await import('../src/lib/store');
    vi.spyOn(store, 'setSyncEnabled').mockRejectedValueOnce(new Error('boom'));
    syncBox.checked = false;
    syncBox.dispatchEvent(new Event('change'));
    await tick();
    expect(syncBox.checked).toBe(true);
    expect(status.textContent).toBe(t('syncCouldNot'));
    expect(status.classList.contains('error')).toBe(true);
  });

  it('validates #add-site, detects duplicates, and removes a site from #sites', async () => {
    await openSettings({ settings: { pack: 'en-es', disabledSites: [] } });
    const form = document.getElementById('add-site') as HTMLFormElement;
    const input = document.getElementById('site-input') as HTMLInputElement;
    const status = document.getElementById('site-status') as HTMLElement;

    input.value = 'not a host!!!';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(status.textContent).toBe(t('siteNotName'));
    expect(status.classList.contains('error')).toBe(true);

    input.value = 'example.com';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(status.textContent).toBe(t('siteNowOff', 'example.com'));
    expect(input.value).toBe('');
    expect(document.querySelectorAll('#sites li').length).toBe(1);

    input.value = 'example.com';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(status.textContent).toBe(t('siteAlreadyOff', 'example.com'));

    (document.querySelector('#sites li button') as HTMLButtonElement).click();
    await tick();
    expect(status.textContent).toBe(t('siteBackOn', 'example.com'));
    expect(document.querySelectorAll('#sites li').length).toBe(0);
  });

  it('adds IPv6 sites in settings using the same canonical host as the popup', async () => {
    const store = await openSettings({ settings: { pack: 'en-es', disabledSites: [] } });
    const form = document.getElementById('add-site') as HTMLFormElement;
    const input = document.getElementById('site-input') as HTMLInputElement;
    const status = document.getElementById('site-status') as HTMLElement;
    const submit = async (value: string) => {
      input.value = value;
      form.dispatchEvent(new Event('submit', { cancelable: true }));
      await tick();
    };
    await submit('http://[0:0:0:0:0:0:0:1]:8080/path');
    expect(status.textContent).toBe(t('siteNowOff', '[::1]'));
    expect((await store.getSettings()).disabledSites).toEqual(['[::1]']);
    await submit('[::1]');
    expect(status.textContent).toBe(t('siteAlreadyOff', '[::1]'));
    await submit('[abcd]');
    expect(status.textContent).toBe(t('siteNotName'));
    expect((await store.getSettings()).disabledSites).toEqual(['[::1]']);
    (document.querySelector('#sites li button') as HTMLButtonElement).click();
    await tick();
    expect((await store.getSettings()).disabledSites).toEqual([]);
  });

  it('handles backup export, Anki export, import validation, cancelled confirm, merge, and replace', async () => {
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const confirmSpy = vi.spyOn(globalThis, 'confirm');

    const store = await openSettings({
      settings: { pack: 'en-es' },
      'progress:en-es': { house: 'learning' },
    });
    const status = document.getElementById('data-status') as HTMLElement;

    (document.getElementById('export') as HTMLButtonElement).click();
    await tick();
    expect(status.textContent).toBe(t('backupSaved'));
    expect(createUrl).toHaveBeenCalledTimes(1);

    (document.getElementById('export-anki') as HTMLButtonElement).click();
    await tick();
    expect(status.textContent).toBe(t('ankiExportSaved'));
    expect(createUrl).toHaveBeenCalledTimes(2);

    const fileInput = document.getElementById('import-file') as HTMLInputElement;
    // Reject files larger than 10 MB.
    (document.getElementById('import') as HTMLButtonElement).click();
    const bigFile = { name: 'big.json', size: 10_000_001, text: async () => '' } as unknown as File;
    chooseFile(fileInput, bigFile);
    await tick();
    expect(status.textContent).toBe(t('fileTooBig'));
    expect(status.classList.contains('error')).toBe(true);

    // Reject invalid backup JSON.
    (document.getElementById('import') as HTMLButtonElement).click();
    chooseFile(fileInput, new File(['{bad'], 'bad.json', { type: 'application/json' }));
    await tick();
    expect(status.classList.contains('error')).toBe(true);

    const validJson = JSON.stringify({
      app: 'wordtide',
      version: 1,
      settings: { pack: 'en-es' },
      progress: { 'en-es': { dog: 'known' } },
    });

    // Cancel confirm keeps existing progress.
    confirmSpy.mockReturnValueOnce(false);
    (document.getElementById('import') as HTMLButtonElement).click();
    chooseFile(fileInput, new File([validJson], 'backup.json', { type: 'application/json' }));
    await tick();
    expect(await store.getProgress('en-es')).toEqual({ house: 'learning' });

    // Merge import keeps both words.
    confirmSpy.mockReturnValueOnce(true);
    (document.getElementById('import-merge') as HTMLButtonElement).click();
    chooseFile(fileInput, new File([validJson], 'backup.json', { type: 'application/json' }));
    await tick();
    expect(status.textContent).toBe(t('importMergeDone', '1'));
    expect(await store.getProgress('en-es')).toEqual({ house: 'learning', dog: 'known' });

    // Replace import overwrites progress.
    confirmSpy.mockReturnValueOnce(true);
    (document.getElementById('import') as HTMLButtonElement).click();
    chooseFile(fileInput, new File([validJson], 'backup.json', { type: 'application/json' }));
    await tick();
    expect(status.textContent).toBe(t('imported', '1'));
    expect(await store.getProgress('en-es')).toEqual({ dog: 'known' });
  });

  it('confirms before resetting progress and updates status message', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    const store = await openSettings({
      settings: { pack: 'en-es' },
      'progress:en-es': { house: 'known' },
    });
    const status = document.getElementById('data-status') as HTMLElement;

    confirmSpy.mockReturnValueOnce(false);
    (document.getElementById('reset') as HTMLButtonElement).click();
    await tick();
    expect(await store.getProgress('en-es')).toEqual({ house: 'known' });

    confirmSpy.mockReturnValueOnce(true);
    (document.getElementById('reset') as HTMLButtonElement).click();
    await tick();
    expect(await store.getProgress('en-es')).toEqual({});
    expect(status.textContent).toBe(t('resetDone'));
  });
});
