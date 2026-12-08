import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { catchUpProgressSync, watchProgressSync } from '@/lib/progress-sync';
import { catchUpSettingsSync, watchSettingsSync } from '@/lib/settings-sync';

export default defineBackground(() => {
  // One listener for the whole extension. Open pages watch local storage, so a copy from another browser shows up without a reload.
  watchSettingsSync();
  watchProgressSync();
  void catchUpSettingsSync();
  void catchUpProgressSync();

  // Show the welcome page once, on a fresh install. Updates and browser restarts stay quiet.
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
  });
});
