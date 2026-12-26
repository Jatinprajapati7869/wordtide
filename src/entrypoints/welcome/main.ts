import { browser } from 'wxt/browser';
import { bindCard, createCard } from '@/entrypoints/content/card';
import { applySwaps, readableTextNodes, restore, startsBlock, SWAP_CLASS } from '@/lib/dom';
import { applyDocumentI18n, packLabel } from '@/lib/i18n';
import { PACKS, type Level, type PackId, type Variant } from '@/lib/pack';
import { PACK_IDS } from '@/lib/pack-ids';
import { needsFirefoxSiteAccess } from '@/lib/site-access';
import { getSettings, setSettings } from '@/lib/store';
import { createPlanner, type Progress } from '@/lib/swap';
import { DEMO_TEXT } from './demo';

applyDocumentI18n();

const demo = document.getElementById('demo')!;
const pair = document.getElementById('pair') as HTMLParagraphElement;
const pairFrom = document.getElementById('pair-from')!;
const pairTo = document.getElementById('pair-to')!;
const pack = document.getElementById('pack') as HTMLSelectElement;
const choices = () => [...document.querySelectorAll<HTMLInputElement>('input[name="know"]')];
const chosenLevel = () => Number(choices().find((c) => c.checked)?.value ?? 1) as Level;

pack.replaceChildren(...PACK_IDS.map((id) => new Option(packLabel(id), id)));

/** The demo uses the real planner and DOM code, with the pack and level the person picked. */
let demoMarks: Progress = {}; // marks made on the demo are for the demo only; nothing is saved
let variant: Variant | undefined; // the saved variety, so the demo matches the pages they will read

function syncRadios(savedLevel: Level) {
  for (const c of choices()) c.checked = Number(c.value) === (savedLevel >= 3 ? 3 : 1);
}

/** One swapped word as English → the translation, so the demo is readable without a click. */
function showPair(word: HTMLElement | undefined) {
  const from = word?.dataset.original ?? '';
  const to = word?.dataset.target ?? '';
  pair.hidden = !from || !to;
  pairFrom.textContent = from;
  pairTo.textContent = to;
  if (word?.lang) pairTo.lang = word.lang;
  else pairTo.removeAttribute('lang');
}

function renderDemo() {
  restore(demo);
  demo.textContent = DEMO_TEXT;
  const plan = createPlanner(PACKS[pack.value as PackId], { level: chosenLevel(), progress: demoMarks, density: 'high', variant });
  for (const node of readableTextNodes(demo)) applySwaps(node, plan(node.data, { atBlockStart: startsBlock(node) }));
  const first = demo.querySelector<HTMLElement>(`.${SWAP_CLASS}`);
  first?.classList.add('example');
  showPair(first ?? undefined);
}

const card = createCard(async (el, state) => {
  demoMarks = { ...demoMarks, [el.dataset.source!]: state };
  renderDemo();
});
bindCard(document, card);

function applySettings(settings: { level: Level; variant?: Variant }) {
  variant = settings.variant;
  syncRadios(settings.level);
  renderDemo();
}

pack.onchange = async () => {
  demoMarks = {};
  applySettings(await setSettings({ pack: pack.value as PackId }));
};
for (const c of choices()) {
  c.onchange = async () => {
    demoMarks = {};
    applySettings(await setSettings({ pack: pack.value as PackId, level: chosenLevel() }));
  };
}

document.getElementById('done')!.onclick = async () => {
  const tab = await browser.tabs.getCurrent();
  if (tab?.id !== undefined) await browser.tabs.remove(tab.id);
  else window.close();
};

const settings = await getSettings();
pack.value = settings.pack;
applySettings(settings);
document.getElementById('firefox-access-note')!.hidden = !(await needsFirefoxSiteAccess());
