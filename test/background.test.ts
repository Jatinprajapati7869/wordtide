import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  watchSettingsSync: vi.fn(),
  catchUpSettingsSync: vi.fn(),
  watchProgressSync: vi.fn(),
  catchUpProgressSync: vi.fn(),
  watchBadge: vi.fn(),
  toggleEnabled: vi.fn(),
  createTab: vi.fn(async () => ({})),
}));

const listeners = {
  installed: [] as Array<(details: { reason: string }) => void>,
  command: [] as Array<(command: string) => void>,
};

const mockBrowser = {
  runtime: {
    onInstalled: {
      addListener: (fn: (details: { reason: string }) => void) => listeners.installed.push(fn),
    },
    getURL: (path: string) => `moz-extension://wordtide/${path.replace(/^\//, '')}`,
  },
  tabs: { create: mocks.createTab },
  commands: {
    onCommand: {
      addListener: (fn: (command: string) => void) => listeners.command.push(fn),
    },
  } as { onCommand: { addListener: (fn: (command: string) => void) => void } } | undefined,
};

vi.mock('wxt/browser', () => ({
  browser: mockBrowser,
}));

vi.mock('wxt/utils/define-background', () => ({
  defineBackground: (callback: () => void) => callback,
}));

vi.mock('@/lib/badge', () => ({ watchBadge: mocks.watchBadge }));

vi.mock('@/lib/progress-sync', () => ({
  catchUpProgressSync: mocks.catchUpProgressSync,
  watchProgressSync: mocks.watchProgressSync,
}));

vi.mock('@/lib/settings-sync', () => ({
  catchUpSettingsSync: mocks.catchUpSettingsSync,
  toggleEnabled: mocks.toggleEnabled,
  watchSettingsSync: mocks.watchSettingsSync,
}));

const background = (await import('../src/entrypoints/background')).default as unknown as () => void;

beforeEach(() => {
  listeners.installed.length = 0;
  listeners.command.length = 0;
  Object.values(mocks).forEach((fn) => fn.mockClear());
});

describe('background entrypoint', () => {
  it('starts every watcher and catch-up when the service worker boots', () => {
    background();

    expect(mocks.watchSettingsSync).toHaveBeenCalledTimes(1);
    expect(mocks.watchProgressSync).toHaveBeenCalledTimes(1);
    expect(mocks.catchUpSettingsSync).toHaveBeenCalledTimes(1);
    expect(mocks.catchUpProgressSync).toHaveBeenCalledTimes(1);
    expect(mocks.watchBadge).toHaveBeenCalledTimes(1);
    expect(listeners.installed).toHaveLength(1);
    expect(listeners.command).toHaveLength(1);
  });

  it('opens the welcome page only on a fresh install', async () => {
    background();

    listeners.installed[0]!({ reason: 'install' });
    await Promise.resolve();
    expect(mocks.createTab).toHaveBeenCalledWith({ url: 'moz-extension://wordtide/welcome.html' });

    mocks.createTab.mockClear();
    listeners.installed[0]!({ reason: 'update' });
    listeners.installed[0]!({ reason: 'browser_update' });
    await Promise.resolve();
    expect(mocks.createTab).not.toHaveBeenCalled();
  });

  it('toggles only on the toggle command', async () => {
    background();

    listeners.command[0]!('toggle');
    await Promise.resolve();
    expect(mocks.toggleEnabled).toHaveBeenCalledTimes(1);

    mocks.toggleEnabled.mockClear();
    listeners.command[0]!('next');
    listeners.command[0]!('prev');
    await Promise.resolve();
    expect(mocks.toggleEnabled).not.toHaveBeenCalled();
  });

  it('starts cleanly when browser.commands is missing (Firefox for Android)', () => {
    const saved = mockBrowser.commands;
    mockBrowser.commands = undefined;
    try {
      expect(() => background()).not.toThrow();
      expect(mocks.watchSettingsSync).toHaveBeenCalledTimes(1);
      expect(mocks.watchProgressSync).toHaveBeenCalledTimes(1);
      expect(mocks.watchBadge).toHaveBeenCalledTimes(1);
      expect(listeners.installed).toHaveLength(1);
      expect(listeners.command).toHaveLength(0);
    } finally {
      mockBrowser.commands = saved;
    }
  });
});