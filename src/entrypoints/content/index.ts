import './style.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { SWAP_CLASS, applySwaps, readableTextNodes, restore } from '@/lib/dom';
import { createLive } from '@/lib/live';
import { PACKS, type PackId } from '@/lib/pack';
import { isSiteDisabled } from '@/lib/sites';
import { changesAffectPage, getProgress, getSettings, markWord } from '@/lib/store';
import { DENSITY, createPlanner, type Progress, type Swap, type WordState } from '@/lib/swap';
import { createCard } from './card';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  async main() {
    let plan: ((text: string) => Swap[]) | null = null;
    let makePlan: (() => (text: string) => Swap[]) | null = null;
    let pageCap = 0;
    let swapped = 0;
    let pack: PackId = 'en-es'; // the language the page is swapped for now
    let furigana = false;
    let shown: Progress = {}; // the marks the page is swapped from
    let latest = 0; // the newest render, so a slower older one does not paint over it

    function swapIn(root: Node): number {
      if (!plan) return 0;
      let count = 0;
      for (const node of readableTextNodes(root)) {
        if (swapped + count >= pageCap) break; // no swaps left: reading the rest of a long page would only cost time
        const swaps = plan(node.data);
        applySwaps(node, swaps, { furigana });
        count += swaps.length;
      }
      swapped += count;
      return count;
    }

    const live = createLive({
      root: document.documentElement,
      scan: swapIn,
      href: () => location.href,
      // A single-page app replaced its content: give the new view its own share of swaps.
      onNavigate: () => {
        if (makePlan) plan = makePlan();
        swapped = 0;
      },
      left: () => (plan ? pageCap - swapped : 0),
    });

    async function render() {
      const mine = ++latest;
      live.stop();
      restore(document.documentElement);
      plan = makePlan = null;
      const settings = await getSettings();
      if (!settings.enabled || isSiteDisabled(settings.disabledSites, location.hostname)) return;
      pack = settings.pack;
      const progress = await getProgress(settings.pack);
      if (mine !== latest) return;
      shown = progress;
      furigana = settings.furigana;
      // A new view of a single-page app is planned from the marks as they are now, not as they were when the page loaded.
      makePlan = () => createPlanner(PACKS[settings.pack], { ...settings, progress: shown });
      plan = makePlan();
      pageCap = DENSITY[settings.density].max;
      swapped = 0;
      swapIn(document.body ?? document.documentElement);
      live.start();
    }

    const card = createCard(async (el, state: WordState) => {
      const source = el.dataset.source!;
      if (state === 'known') {
        live.stop();
        restore(document.documentElement, source);
        live.start();
      } else for (const same of document.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}[data-source="${source}"]`)) same.dataset.state = 'learning';
      shown = { ...shown, [source]: state };
      await markWord(source, state);
    });

    document.addEventListener('click', (event) => {
      const el = (event.target as Element | null)?.closest?.(`.${SWAP_CLASS}`);
      if (el instanceof HTMLElement) {
        event.preventDefault();
        event.stopPropagation();
        card.show(el);
      } else if (!card.contains(event.target)) card.hide();
    }, true);

    browser.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changesAffectPage(changes, pack, shown)) void render();
    });
    await render();
  },
});
