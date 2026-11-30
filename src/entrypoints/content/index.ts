import './style.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { SWAP_CLASS, applySwaps, readableTextNodes, restore } from '@/lib/dom';
import { PACKS } from '@/lib/pack';
import { isSiteDisabled } from '@/lib/sites';
import { changesAffectPage, getProgress, getSettings, markWord } from '@/lib/store';
import type { PackId } from '@/lib/pack';
import { createPlanner, type Progress, type Swap, type WordState } from '@/lib/swap';
import { createCard } from './card';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  async main() {
    let plan: ((text: string) => Swap[]) | null = null;
    let pack: PackId = 'en-es'; // the language the page is swapped for now
    let shown: Progress = {}; // the marks the page is swapped from
    let latest = 0; // the newest render, so a slower older one does not paint over it
    const observer = new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) swapIn(node);
    });

    function swapIn(root: Node) {
      if (!plan) return;
      for (const node of readableTextNodes(root)) applySwaps(node, plan(node.data));
      observer.takeRecords(); // our own edits are not new page content
    }

    async function render() {
      const mine = ++latest;
      observer.disconnect();
      restore(document.body);
      plan = null;
      const settings = await getSettings();
      if (!settings.enabled || isSiteDisabled(settings.disabledSites, location.hostname)) return;
      pack = settings.pack;
      const progress = await getProgress(settings.pack);
      if (mine !== latest) return;
      shown = progress;
      plan = createPlanner(PACKS[settings.pack], { ...settings, progress });
      swapIn(document.body);
      observer.observe(document.body, { childList: true, subtree: true });
    }

    const card = createCard(async (el, state: WordState) => {
      const source = el.dataset.source!;
      if (state === 'known') restore(document.body, source);
      else for (const same of document.querySelectorAll<HTMLElement>(`.${SWAP_CLASS}[data-source="${source}"]`)) same.dataset.state = 'learning';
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
