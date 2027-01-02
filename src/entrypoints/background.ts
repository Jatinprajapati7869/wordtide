import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { watchBadge } from '@/lib/badge';
import { catchUpProgressSync, watchProgressSync } from '@/lib/progress-sync';
import { catchUpSettingsSync, toggleEnabled, watchSettingsSync } from '@/lib/settings-sync';

export default defineBackground(() => {
  // One listener for the whole extension. Open pages watch local storage, so a copy from another browser shows up without a reload.
  watchSettingsSync();
  watchProgressSync();
  void catchUpSettingsSync();
  void catchUpProgressSync();
  // No alarms permission: the due-count badge refreshes on startup, storage changes, and tab/window activity.
  watchBadge();

  // Show the welcome page once, on a fresh install. Updates and browser restarts stay quiet.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
  });

  // The command name is `toggle` in wxt.config.ts. Pages already re-render when `enabled` is saved.
  // Firefox for Android has no commands API, so skip the shortcut listener there.
  browser.commands?.onCommand?.addListener((command) => {
    if (command === 'toggle') void toggleEnabled();
  });
});
