import { browser } from 'wxt/browser';

/** Firefox MV3 withholds content-script `<all_urls>` access at install; Chrome grants it. */
export function isFirefoxRuntime(): boolean {
  try {
    return browser.runtime.getURL('').startsWith('moz-extension://');
  } catch {
    return false;
  }
}

/** True on Firefox when the user has not yet allowed access on all sites. */
export async function needsFirefoxSiteAccess(): Promise<boolean> {
  if (!isFirefoxRuntime()) return false;
  try {
    if (typeof browser.permissions?.contains !== 'function') return false;
    return !(await browser.permissions.contains({ origins: ['<all_urls>'] }));
  } catch {
    return false;
  }
}
