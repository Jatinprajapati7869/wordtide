import { browser } from 'wxt/browser';
import { getActivity, summarizeActivity } from '@/lib/activity';
import { applyDocumentI18n, packLabel, t } from '@/lib/i18n';
import { hasReadings, PACKS, type Level, type PackId } from '@/lib/pack';
import { PACK_IDS } from '@/lib/pack-ids';
import { isSiteDisabled, siteToDisable, sitesWith, sitesWithout } from '@/lib/sites';
import { reviewCards } from '@/entrypoints/review/cards';
import { getProgress, getReview, getSettings, setSettings, updateSettings } from '@/lib/store';
import type { Density } from '@/lib/swap';
import { pickedVariant, showVariantPicker } from '@/lib/variant-picker';

applyDocumentI18n();

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const pack = $<HTMLSelectElement>('pack');
const variantRow = $<HTMLLabelElement>('variantRow');
const variant = $<HTMLSelectElement>('variant');
const enabled = $<HTMLInputElement>('enabled');
const siteOff = $<HTMLInputElement>('siteOff');
const level = $<HTMLSelectElement>('level');
const density = $<HTMLSelectElement>('density');
const furigana = $<HTMLInputElement>('furigana');
const furiganaRow = $<HTMLLabelElement>('furigana-row');
const reviewButton = $<HTMLButtonElement>('review');

const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
const host = tab?.url?.startsWith('http') ? new URL(tab.url).hostname : null;

async function show() {
  const settings = await getSettings();
  const [marks, activity, review] = await Promise.all([getProgress(settings.pack), getActivity(settings.pack), getReview(settings.pack)]);
  const progress = Object.values(marks);
  const summary = summarizeActivity(activity);
  pack.value = settings.pack;
  showVariantPicker(variantRow, variant, settings.pack, settings.variant);
  $('site').textContent = host ? siteToDisable(host) : t('thisPage');
  enabled.checked = settings.enabled;
  siteOff.disabled = host === null;
  siteOff.checked = host !== null && isSiteDisabled(settings.disabledSites, host);
  level.value = String(settings.level);
  density.value = settings.density;
  furigana.checked = settings.furigana;
  furiganaRow.hidden = !hasReadings(PACKS[settings.pack]);
  const due = reviewCards(PACKS[settings.pack], marks, review, settings.variant, Date.now()).length;
  reviewButton.disabled = due === 0;
  reviewButton.textContent = due === 0 ? t('popupReviewNone') : t('popupReviewDue', String(due));
  $('known').textContent = String(progress.filter((s) => s === 'known').length);
  $('learning').textContent = String(progress.filter((s) => s === 'learning').length);
  $('today-seen').textContent = String(summary.todaySeen);
  $('today-known').textContent = String(summary.todayKnown);
  $('week-seen').textContent = String(summary.weekSeen);
  $('week-known').textContent = String(summary.weekKnown);
}

pack.replaceChildren(
  ...PACK_IDS.map((id) => Object.assign(document.createElement('option'), { value: id, textContent: packLabel(id) })),
);
pack.onchange = async () => {
  await setSettings({ pack: pack.value as PackId });
  await show();
};
variant.onchange = () => setSettings({ variant: pickedVariant(variant) });
enabled.onchange = () => setSettings({ enabled: enabled.checked });
level.onchange = () => setSettings({ level: Number(level.value) as Level });
density.onchange = () => setSettings({ density: density.value as Density });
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
