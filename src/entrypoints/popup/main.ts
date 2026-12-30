import { browser } from 'wxt/browser';
import { getActivity, seenByDay, summarizeActivity, summarizeStreak } from '@/lib/activity';
import { applyDocumentI18n, languageName, t, uiLanguage } from '@/lib/i18n';
import { hasReadings, PACKS, type Level, type PackId } from '@/lib/pack';
import { PACK_IDS } from '@/lib/pack-ids';
import { isBuiltInSkip, isSiteDisabled, siteToDisable, sitesWith, sitesWithout } from '@/lib/sites';
import { reviewCards } from '@/entrypoints/review/cards';
import { dismissRatePrompt, rateStoreUrl, SHARE_URL, shouldShowRatePrompt } from '@/lib/rate-prompt';
import { isFirefoxRuntime, needsFirefoxSiteAccess } from '@/lib/site-access';
import { getProgress, getReview, getSettings, setSettings, updateSettings } from '@/lib/store';
import type { Density } from '@/lib/swap';
import { pickedVariant, showVariantPicker } from '@/lib/variant-picker';

applyDocumentI18n();

/** How many due words the review tile names before it says "+N". */
const PEEK = 3;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pack = $<HTMLSelectElement>('pack');
const variantRow = $<HTMLLabelElement>('variantRow');
const variant = $<HTMLSelectElement>('variant');
const enabled = $<HTMLInputElement>('enabled');
const siteOff = $<HTMLInputElement>('siteOff');
const controls = $<HTMLFormElement>('controls');
const level = controls.elements.namedItem('level') as RadioNodeList;
const density = controls.elements.namedItem('density') as RadioNodeList;
const furigana = $<HTMLInputElement>('furigana');
const furiganaRow = $<HTMLLabelElement>('furigana-row');
const reviewButton = $<HTMLButtonElement>('review');
const ratePrompt = $('rate-prompt');
const rateLink = $<HTMLAnchorElement>('rate-link');
const shareLink = $<HTMLAnchorElement>('share-link');
const storeUrl = rateStoreUrl(isFirefoxRuntime(), navigator.userAgent);
let promptDismissed = false;

rateLink.hidden = storeUrl === undefined;
if (storeUrl) rateLink.href = storeUrl;
shareLink.href = SHARE_URL;

async function closeRatePrompt(url?: string) {
  if (promptDismissed) return;
  promptDismissed = true;
  try {
    await dismissRatePrompt();
  } catch (error) {
    promptDismissed = false;
    throw error;
  }
  if (ratePrompt.contains(document.activeElement)) $('settings').focus();
  ratePrompt.hidden = true;
  if (url) {
    await browser.tabs.create({ url });
    window.close();
  }
}

rateLink.onclick = (event) => {
  event.preventDefault();
  if (storeUrl) void closeRatePrompt(storeUrl);
};
shareLink.onclick = (event) => {
  event.preventDefault();
  void closeRatePrompt(SHARE_URL);
};
$('rate-dismiss').onclick = () => void closeRatePrompt();

const targetLang = (id: PackId) => id.split('-')[1] ?? id;
const weekday = new Intl.DateTimeFormat(uiLanguage(), { weekday: 'narrow' });

const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
const host = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : null;
const path = tab?.url?.startsWith('http') ? new URL(tab.url).pathname : '/';
// The content script skips some hosts and paths whatever the saved list says, so the switch would do nothing there.
const skipped = host !== null && isBuiltInSkip(host, path);

function showWeek(days: { day: string; seen: number }[]) {
  const most = Math.max(1, ...days.map((d) => d.seen));
  $('bars').replaceChildren(...days.map(({ day, seen }, index) => {
    const bar = document.createElement('i');
    bar.style.height = `${Math.max(3, Math.round((seen / most) * 24))}px`;
    const letter = document.createElement('em');
    const [year, month, date] = day.split('-').map(Number);
    letter.textContent = weekday.format(new Date(year!, month! - 1, date));
    const column = document.createElement('div');
    if (index === days.length - 1) column.className = 'today';
    column.append(bar, letter);
    return column;
  }));
}

function showDue(due: { target: string; lang: string }[]) {
  $('hero').classList.toggle('empty', due.length === 0);
  $('hero-title').textContent = due.length === 0 ? t('popupReviewNone') : t('popupReviewTitle');
  reviewButton.hidden = due.length === 0;
  $('due-count').textContent = String(due.length);
  $('due-label').textContent = due.length === 1 ? t('popupDueOne') : t('popupDueMany');
  const words = due.slice(0, PEEK).map(({ target, lang }) => Object.assign(document.createElement('i'), { textContent: target, lang }));
  if (due.length > PEEK) words.push(Object.assign(document.createElement('i'), { textContent: `+${due.length - PEEK}` }));
  $('peek').replaceChildren(...words);
}

async function show() {
  const settings = await getSettings();
  const [marks, activity, review] = await Promise.all([getProgress(settings.pack), getActivity(settings.pack), getReview(settings.pack)]);
  const progress = Object.values(marks);
  const summary = summarizeActivity(activity);
  const streak = summarizeStreak(activity);
  pack.value = settings.pack;
  $('pack-code').textContent = targetLang(settings.pack).toUpperCase();
  showVariantPicker(variantRow, variant, settings.pack, settings.variant);
  $('site').textContent = host ? siteToDisable(host) : t('thisPage');
  enabled.checked = settings.enabled;
  // Turning the switch on a skipped page would save a site that still swaps nothing. Say why instead.
  siteOff.disabled = host === null || skipped;
  siteOff.checked = host !== null && (skipped || isSiteDisabled(settings.disabledSites, host));
  $('skip-note').hidden = !skipped;
  $('firefox-access-note').hidden = !(await needsFirefoxSiteAccess());
  level.value = String(settings.level);
  density.value = settings.density;
  furigana.checked = settings.furigana;
  furiganaRow.hidden = !hasReadings(PACKS[settings.pack]);
  showDue(reviewCards(PACKS[settings.pack], marks, review, settings.variant, Date.now()));
  $('known').textContent = String(progress.filter((s) => s === 'known').length);
  $('learning').textContent = String(progress.filter((s) => s === 'learning').length);
  $('today-seen').textContent = String(summary.todaySeen);
  $('week-seen').textContent = String(summary.weekSeen);
  $('week-known').textContent = String(summary.weekKnown);
  $('streak').textContent = String(streak.current);
  $('best-streak').textContent = String(streak.best);
  showWeek(seenByDay(activity));
  const showPrompt = await shouldShowRatePrompt();
  ratePrompt.hidden = promptDismissed || !showPrompt;
}

pack.replaceChildren(
  ...PACK_IDS.map((id) => Object.assign(document.createElement('option'), { value: id, textContent: languageName(targetLang(id)) })),
);
pack.onchange = async () => {
  await setSettings({ pack: pack.value as PackId });
  await show();
};
variant.onchange = () => setSettings({ variant: pickedVariant(variant) });
enabled.onchange = () => setSettings({ enabled: enabled.checked });
controls.onsubmit = (event) => event.preventDefault();
for (const radio of level) (radio as HTMLInputElement).onchange = () => setSettings({ level: Number(level.value) as Level });
for (const radio of density) (radio as HTMLInputElement).onchange = () => setSettings({ density: density.value as Density });
furigana.onchange = () => setSettings({ furigana: furigana.checked });
siteOff.onchange = async () => {
  if (!host) return;
  // Turning it back on also removes a parent domain that keeps it off here, such as example.com for www.example.com.
  await updateSettings((now) => ({
    disabledSites: siteOff.checked ? sitesWith(now.disabledSites, host) : sitesWithout(now.disabledSites, host),
  }));
};

browser.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') void show();
});

reviewButton.onclick = async () => {
  await browser.tabs.create({ url: browser.runtime.getURL('/review.html') });
  window.close();
};

$<HTMLAnchorElement>('settings').onclick = async (event) => {
  event.preventDefault();
  await browser.runtime.openOptionsPage();
  window.close();
};

await show();
