import { browser } from 'wxt/browser';
import { createCard } from '@/entrypoints/content/card';
import { applySwaps, readableTextNodes, restore } from '@/lib/dom';
import { PACKS, type Level, type PackId, type SpanishVariant } from '@/lib/pack';
import { getSettings, setSettings } from '@/lib/store';
import { createPlanner, type Progress } from '@/lib/swap';
import { DEMO_TEXT } from './demo';

const demo = document.getElementById('demo')!;
const pack = document.getElementById('pack') as HTMLSelectElement;
const choices = () => [...document.querySelectorAll<HTMLInputElement>('input[name="know"]')];
const chosenLevel = () => Number(choices().find((c) => c.checked)?.value ?? 1) as Level;

pack.replaceChildren(...Object.values(PACKS).map((p) => new Option(p.label, p.id)));

/** The demo uses the real planner and DOM code, with the pack and level the person picked. */
let demoMarks: Progress = {}; // marks made on the demo are for the demo only; nothing is saved
let variant: SpanishVariant | undefined; // the saved variety, so the demo matches the pages they will read
function renderDemo() {
  restore(demo);
  demo.textContent = DEMO_TEXT;
  const plan = createPlanner(PACKS[pack.value as PackId], { level: chosenLevel(), progress: demoMarks, density: 'high', variant });
  for (const node of readableTextNodes(demo)) applySwaps(node, plan(node.data));
}

const card = createCard(async (el, state) => {
  demoMarks = { ...demoMarks, [el.dataset.source!]: state };
  renderDemo();
});
document.addEventListener('click', (event) => {
  const el = (event.target as Element).closest<HTMLElement>('.wordtide-word');
  if (el) card.show(el);
  else if (!card.contains(event.target)) card.hide();
});

async function save() {
  demoMarks = {};
  const settings = await setSettings({ pack: pack.value as PackId, level: chosenLevel() });
  variant = settings.variant;
  renderDemo();
}
pack.onchange = save;
for (const c of choices()) c.onchange = save;

document.getElementById('done')!.onclick = async () => {
  const tab = await browser.tabs.getCurrent();
  if (tab?.id !== undefined) await browser.tabs.remove(tab.id);
  else window.close();
};

const settings = await getSettings();
pack.value = settings.pack;
variant = settings.variant;
for (const c of choices()) c.checked = Number(c.value) === (settings.level >= 3 ? 3 : 1);
renderDemo();
