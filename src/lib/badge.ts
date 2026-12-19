import { browser } from 'wxt/browser';
import { localProgress, localReview } from './progress-sync';
import { getSettings } from './settings-sync';

// Count due words from storage, then keep those still in the pack. Pack keys are a generated
// JSON array (`k/<pack>.json`) fetched at runtime. Do not import PACKS, reviewCards, or i18n:
// those would load the word lists or the whole UI catalog into the service worker. Chrome's
// service worker rejects a runtime module load.

/**
 * Light-scheme learning colours from tokens.css (`--sun` and `--on-sun`). The toolbar badge cannot
 * follow the OS colour scheme, and this pair stays readable on a light or dark toolbar.
 */
export const BADGE_BACKGROUND = '#f5c94d';
export const BADGE_TEXT_COLOR = '#231c04';

/** Chrome and Firefox clip a badge around four characters, so a huge backlog still fits. */
const BADGE_MAX = 999;

const knownByPack = new Map<string, Set<string>>();

/** Tests call this so a fetched key set cannot leak into the next case. */
export function resetPackKeyCache(): void {
  knownByPack.clear();
}

export interface Badge {
  text: string;
  background: string;
  textColor: string;
  title: string;
}

/** What the toolbar badge should show for this due count. Empty when nothing is due or wordtide is off. */
export function badgeFromDue(enabled: boolean, due: number): Badge {
  if (!enabled || due <= 0) {
    return { text: '', background: BADGE_BACKGROUND, textColor: BADGE_TEXT_COLOR, title: '' };
  }
  return {
    text: due > BADGE_MAX ? `${BADGE_MAX}+` : String(due),
    background: BADGE_BACKGROUND,
    textColor: BADGE_TEXT_COLOR,
    title: browser.i18n.getMessage(due === 1 ? 'badgeDueOne' : 'badgeDue', String(due)),
  };
}

async function knownFor(pack: string): Promise<Set<string>> {
  const cached = knownByPack.get(pack);
  if (cached) return cached;
  const res = await fetch(browser.runtime.getURL(`/k/${pack}.json`));
  const known = new Set<string>(await res.json());
  knownByPack.set(pack, known);
  return known;
}

async function badgeNow(now: number): Promise<Badge> {
  const settings = await getSettings();
  if (!settings.enabled) return badgeFromDue(false, 0);
  const pack = settings.pack;
  const [progress, review, known] = await Promise.all([localProgress(pack), localReview(pack), knownFor(pack)]);
  // Same rule as dueCount; inlined so the review helpers are not all pulled into the worker.
  let due = 0;
  for (const word of Object.keys(progress)) {
    if (known.has(word) && progress[word] === 'learning' && (review[word]?.due ?? 0) <= now) due++;
  }
  return badgeFromDue(true, due);
}

async function applyBadge(badge: Badge): Promise<void> {
  await browser.action.setBadgeText({ text: badge.text });
  await browser.action.setBadgeBackgroundColor({ color: badge.background });
  // Older Firefox builds had `action` without text colour; the sun background still reads with the default.
  if (typeof browser.action.setBadgeTextColor === 'function') {
    await browser.action.setBadgeTextColor({ color: badge.textColor });
  }
  await browser.action.setTitle({ title: badge.title });
}

let generation = 0;

/** Paints the toolbar badge from the current language's due list. A newer call drops an older one still in flight. */
export async function refreshBadge(now = Date.now()): Promise<void> {
  const mine = ++generation;
  const badge = await badgeNow(now);
  if (mine !== generation) return;
  await applyBadge(badge);
}

let watching = false;

/**
 * Keeps the badge in step without the `alarms` permission. The worker refreshes when it starts,
 * when local storage changes (marks, reviews, language, on/off), and when the user switches tab
 * or window — which also wakes a sleeping worker, so a word that became due while idle shows up
 * then rather than at the exact due instant.
 */
export function watchBadge(): void {
  if (watching) return;
  watching = true;
  browser.runtime.onStartup.addListener(() => void refreshBadge());
  browser.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') void refreshBadge();
  });
  browser.tabs.onActivated.addListener(() => void refreshBadge());
  browser.windows.onFocusChanged.addListener(() => void refreshBadge());
  void refreshBadge();
}
