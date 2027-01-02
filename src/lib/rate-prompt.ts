import { browser } from 'wxt/browser';
import { PACK_IDS } from './pack-ids';
import { getProgress } from './store';

const DISMISSED_KEY = 'ratePromptDismissed';
const KNOWN_THRESHOLD = 25;

export const SHARE_URL = 'https://github.com/Jatinprajapati7869/wordtide';

/** Chrome has no store listing yet. Do not send its users to another browser's store. */
export function rateStoreUrl(firefox: boolean, userAgent: string): string | undefined {
  if (firefox) return 'https://addons.mozilla.org/en-US/firefox/addon/wordtide/';
  if (/\bEdg\//.test(userAgent)) return 'https://microsoftedge.microsoft.com/addons/detail/mjhndpnahdlgjkpinpminlnlekjeaboh';
  return undefined;
}

/** The milestone and its dismissal are local to this browser, not synced settings. */
export async function shouldShowRatePrompt(): Promise<boolean> {
  if ((await browser.storage.local.get(DISMISSED_KEY))[DISMISSED_KEY] === true) return false;
  const marks = await Promise.all(PACK_IDS.map(getProgress));
  const known = marks.reduce((total, pack) => total + Object.values(pack).filter((mark) => mark === 'known').length, 0);
  return known >= KNOWN_THRESHOLD;
}

export function dismissRatePrompt(): Promise<void> {
  return browser.storage.local.set({ [DISMISSED_KEY]: true });
}
