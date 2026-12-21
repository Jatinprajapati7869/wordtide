import './style.css';
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { rememberSeen, trackPlannerSources } from '@/lib/activity';
import { focusAdjacentSwap, isShadowRootNode, restore, restoreIfNeeded, swapElements, swapReadable } from '@/lib/dom';
import { createLive } from '@/lib/live';
import { PACKS, type PackId } from '@/lib/pack';
import { isBuiltInSkip, isSiteDisabled } from '@/lib/sites';
import { changesAffectPage, getProgress, getSettings, markWord } from '@/lib/store';
import { DENSITY, createPlanner, type Progress, type Swap, type WordState } from '@/lib/swap';
import { bindCard, createCard, type WordCard } from './card';
import { styleShadowRoot } from './word-css';

/** Stops the script started on this page: the watcher, the card bindings and the storage listener. */
let active: (() => void) | null = null;

/** Stops the current content script. Exported for tests; a page runs one script at a time. */
export function stopContentScript(): void {
  active?.();
  active = null;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  // Frames get the stylesheet. The top frame does the swapping, so cross-origin frames are not edited.
  allFrames: true,
  matchAboutBlank: true,
  runAt: 'document_idle',
  async main() {
    // One planner for the tab. A same-origin frame is walked from here, so five frames share one cap.
    if (!isTopFrame()) return;
    stopContentScript();

    let plan: ((text: string) => Swap[]) | null = null;
    let makePlan: (() => (text: string) => Swap[]) | null = null;
    const budget = { swapped: 0, cap: 0 };
    let pack: PackId = 'en-es'; // the language the page is swapped for now
    let furigana = false;
    let shown: Progress = {}; // the marks the page is swapped from
    let latest = 0; // the newest render, so a slower older one does not paint over it
    const bound = new Set<Document>();
    const cards = new Map<Document, WordCard>();
    let painted = false;

    function swapIn(root: Node): number {
      if (!plan) return 0;
      if (isShadowRootNode(root)) styleShadowRoot(root);
      const sources = new Set<string>();
      const added = swapReadable(root, trackPlannerSources(plan, sources), budget, {
        furigana,
        onShadow: styleShadowRoot,
        onFrame: bindDocument,
      });
      if (added > 0) {
        painted = true;
        void rememberSeen(pack, [...sources]);
      }
      return added;
    }

    function bindDocument(doc: Document) {
      if (bound.has(doc)) return;
      bound.add(doc);
      const card = createCard(onMark, doc);
      cards.set(doc, card);
      bindCard(doc, card, cards);
    }

    const live = createLive({
      root: document.documentElement,
      scan: swapIn,
      href: () => location.href,
      // A single-page app replaced its content: give the new view its own share of swaps.
      onNavigate: () => {
        if (isBuiltInSkip(location.hostname, location.pathname)) {
          restore(document.documentElement);
          plan = null;
          return;
        }
        if (makePlan) plan = makePlan();
        budget.swapped = 0;
      },
      left: () => (plan ? budget.cap - budget.swapped : 0),
      onFrame: bindDocument,
    });

    async function render() {
      const mine = ++latest;
      live.stop();
      // Skip restore on a first visit unless a previous script left swapped words on the page.
      restoreIfNeeded(painted, document.documentElement);
      painted = false;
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
      budget.cap = DENSITY[settings.density].max;
      budget.swapped = 0;
      const page = document.body ?? document.documentElement;
      bindDocument(document);
      if (isBuiltInSkip(location.hostname, location.pathname)) {
        live.start();
        return;
      }
      plan = makePlan();
      swapIn(page);
      live.start();
    }

    async function onMark(el: HTMLElement, state: WordState) {
      const source = el.dataset.source!;
      if (state === 'known') {
        live.stop();
        restore(document.documentElement, source);
        live.start();
      } else for (const same of swapElements(document.documentElement, source)) same.dataset.state = 'learning';
      shown = { ...shown, [source]: state };
      await markWord(source, state);
    }

    const onChanged = (changes: Record<string, { newValue?: unknown } | undefined>, area: string) => {
      if (area === 'local' && changesAffectPage(changes, pack, shown)) void render();
    };
    const onMessage = (message: unknown) => {
      if (typeof message !== 'object' || message === null) return;
      const msg = message as { type?: unknown; direction?: unknown };
      if (msg.type !== 'wordtide:focus-word') return;
      if (msg.direction !== 'next' && msg.direction !== 'prev') return;
      if ([...cards.values()].some((card) => card.isOpen())) return;
      focusAdjacentSwap(document.documentElement, msg.direction);
    };
    browser.storage.onChanged.addListener(onChanged);
    browser.runtime.onMessage.addListener(onMessage);
    active = () => {
      live.stop();
      browser.storage.onChanged.removeListener(onChanged);
      browser.runtime.onMessage.removeListener(onMessage);
      for (const card of cards.values()) card.hide();
    };
    await render();
  },
});

/** The top frame swaps the tab. Every other frame returns, so a cross-origin frame is left as it is. */
function isTopFrame(): boolean {
  try {
    return window.top == null || window.top === window;
  } catch {
    return false;
  }
}
