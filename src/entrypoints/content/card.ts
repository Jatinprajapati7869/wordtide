import { swapTarget } from '@/lib/dom';
import { languageName, t } from '@/lib/i18n';
import { withArticle, type Article } from '@/lib/pack';
import TOKENS from '@/lib/tokens.css?raw';
import { canSpeak, onVoicesChanged, speak, stopSpeech, type Spoken } from '@/lib/speech';
import type { WordState } from '@/lib/swap';

const CARD_CSS = `
  :host { all: initial; }
  .card { position: absolute; z-index: 2147483647; box-sizing: border-box; width: 300px; max-width: calc(100vw - 16px);
    font: var(--text-sm)/1.4 var(--font-ui); color: var(--text); background: var(--panel); border: 1px solid var(--line-strong);
    border-radius: var(--radius); box-shadow: 0 14px 34px rgba(16, 38, 43, .22), 0 2px 6px rgba(16, 38, 43, .1);
    animation: wordtide-in var(--fade) ease-out; }
  @keyframes wordtide-in { from { opacity: 0; } }
  .card[hidden] { display: none; }
  .card::before { content: ''; position: absolute; left: var(--arrow, 30px); top: -7px; width: 12px; height: 12px; margin-left: -6px;
    background: var(--accent); transform: rotate(45deg); }
  .card.above::before { top: auto; bottom: -7px; background: var(--panel); border: solid var(--line-strong); border-width: 0 1px 1px 0; }
  .hd { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px 7px 14px;
    border-radius: calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0 0; background: var(--accent); color: var(--accent-text); }
  .lang { font: 700 10.5px/1 var(--font-ui); letter-spacing: .09em; text-transform: uppercase; }
  .brand { font: 600 11px/1 var(--font-ui); opacity: .9; }
  .entry { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 12px; padding: 14px 16px 12px; }
  .target { margin: 0; font: 700 34px/1.05 var(--font-word); letter-spacing: -.01em; overflow-wrap: anywhere; }
  .reading { grid-column: 1; color: var(--accent); font-size: var(--text-md); }
  .reading[hidden] { display: none; }
  .mean { display: flex; align-items: baseline; gap: 10px; margin: 0 16px; padding: 10px 0 14px; border-top: 1px dashed var(--line-strong); }
  .mean .lang { font-size: 10px; color: var(--muted); }
  .original { font: 600 19px/1.2 var(--font-ui); overflow-wrap: anywhere; }
  button { font: inherit; color: inherit; cursor: pointer; background: transparent; border: 0; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 12px 12px; }
  .acts button { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 8px; border-radius: 10px;
    font-weight: 700; font-size: var(--text-sm); border: 1.5px solid transparent; }
  .acts svg { width: 15px; height: 15px; flex: none; }
  button.known { background: var(--accent); color: var(--accent-text); }
  button.known:hover { background: var(--accent-deep); color: var(--knob); }
  button.learning { background: var(--learn-soft); color: var(--learn); }
  button.learning:hover, button.learning[aria-pressed='true'] { border-color: var(--learn); }
  button.speak { grid-column: 2; grid-row: 1 / span 2; display: grid; place-items: center; width: 40px; height: 40px; flex: none; padding: 0;
    border-radius: 50%; background: var(--sun); color: var(--on-sun); }
  button.speak[hidden] { display: none; }
  button.speak:hover { box-shadow: 0 0 0 4px var(--learn-soft); }
  button.speak svg { width: 20px; height: 20px; display: block; }
  .report-swap { display: block; width: fit-content; margin: 0 12px 12px; color: var(--muted);
    font-size: var(--text-sm); text-decoration: underline; text-underline-offset: 2px; }
  .report-swap[hidden] { display: none; }
  button:focus-visible, .report-swap:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  @media (forced-colors: active) {
    .card { border-color: CanvasText; box-shadow: none; }
    .card::before { background: Canvas; border: 1px solid CanvasText; }
    .card.above::before { background: Canvas; border-width: 0 1px 1px 0; }
    .hd { background: Highlight; color: HighlightText; }
    .acts button { background: Canvas; color: CanvasText; border-color: ButtonBorder; }
    button.known:hover, button.learning:hover { background: Highlight; color: HighlightText; }
    button.learning[aria-pressed='true'] { background: Highlight; color: HighlightText; border-color: Highlight; }
    button.speak { background: Canvas; color: CanvasText; border: 1px solid ButtonBorder; }
    button.speak:hover { box-shadow: none; border-color: Highlight; }
    .report-swap { color: LinkText; }
    button:focus-visible, .report-swap:focus-visible { outline-color: Highlight; }
  }
`;
const CSS = `${TOKENS}${CARD_CSS}`;

function speakerIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const horn = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  horn.setAttribute('fill', 'currentColor');
  horn.setAttribute('d', 'M2.5 6h2.3L8 3.4v9.2L4.8 10H2.5V6z');
  const wave = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  wave.setAttribute('fill', 'currentColor');
  wave.setAttribute('d', 'M9.7 5.2a3 3 0 010 5.6l-.7-1a1.8 1.8 0 000-3.6zm1.8-2a5.2 5.2 0 010 9.6l-.7-1.1a4 4 0 000-7.4z');
  svg.append(horn, wave);
  return svg;
}

function icon(doc: Document, ...paths: string[]): SVGSVGElement {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths) {
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** The small card under a swapped word: what it means, and buttons to mark it. One card per document, so a frame can position it. */
export function createCard(onMark: (el: HTMLElement, state: WordState) => Promise<void>, doc: Document = document) {
  const win = doc.defaultView ?? window;
  const host = doc.createElement('wordtide-card');
  const root = host.attachShadow({ mode: 'open' });
  const el = (tag: string, className: string, text = '') =>
    Object.assign(doc.createElement(tag), { className, textContent: text });
  const style = doc.createElement('style');
  style.textContent = CSS;
  const card = el('div', 'card');
  const header = el('div', 'hd');
  const lang = el('span', 'lang');
  header.append(lang, el('span', 'brand', t('extName')));
  const entry = el('div', 'entry');
  const target = el('h2', 'target');
  const speakBtn = Object.assign(doc.createElement('button'), { className: 'speak', type: 'button' });
  speakBtn.hidden = true;
  speakBtn.append(speakerIcon(doc));
  const reading = el('div', 'reading');
  reading.id = 'wordtide-reading';
  const mean = el('div', 'mean');
  const original = el('span', 'original');
  original.lang = 'en';
  mean.append(el('span', 'lang', languageName('en')), original);
  const acts = el('div', 'acts');
  const buttons = { known: el('button', 'known', t('cardKnown')), learning: el('button', 'learning', t('cardLearning')) };
  buttons.known.setAttribute('type', 'button');
  buttons.learning.setAttribute('type', 'button');
  buttons.known.prepend(icon(doc, 'M3 8.5l3 3 7-7'));
  buttons.learning.prepend(icon(doc, 'M13 8a5 5 0 11-1.6-3.7', 'M13 2.5v3h-3'));
  entry.append(target, speakBtn, reading);
  acts.append(buttons.known, buttons.learning);
  const report = doc.createElement('a');
  report.className = 'report-swap';
  report.textContent = t('cardWrongSwap');
  report.target = '_blank';
  report.rel = 'noopener noreferrer';
  report.hidden = true;
  card.append(header, entry, mean, acts, report);
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', t('cardAria'));
  root.append(style, card);
  let current: HTMLElement | null = null;

  /** Pronounce (when shown), I know it, Still learning, then Wrong swap. Hidden controls are skipped. */
  function focusables(): HTMLElement[] {
    return [speakBtn, buttons.known, buttons.learning, report].filter((node) => !node.hidden);
  }

  function trapTab(event: KeyboardEvent) {
    const items = focusables();
    if (items.length === 0) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = root.activeElement;
    const inside = active !== null && items.includes(active as HTMLElement);
    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault();
        event.stopPropagation();
        last.focus();
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      event.stopPropagation();
      first.focus();
    }
  }

  const spoken = (word: HTMLElement): Spoken => ({
    text: withArticle(word.dataset.target ?? '', word.dataset.article as Article | undefined),
    lang: word.lang,
    reading: word.dataset.reading,
  });

  function syncSpeakButton() {
    const target = current
      ? withArticle(current.dataset.target ?? '', current.dataset.article as Article | undefined)
      : '';
    speakBtn.setAttribute('aria-label', target ? t('cardPronounce', target) : t('cardPronounceBare'));
    speakBtn.hidden = !current || !canSpeak(win, spoken(current));
  }

  onVoicesChanged(win, syncSpeakButton);

  for (const state of ['known', 'learning'] as const) {
    buttons[state].addEventListener('click', async () => {
      if (!current) return;
      const word = current;
      hide(true);
      await onMark(word, state);
    });
  }

  speakBtn.addEventListener('click', () => {
    if (current) speak(win, spoken(current));
  });

  doc.addEventListener('keydown', (event) => {
    if (card.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      hide(true);
      return;
    }
    if (event.key === 'Tab') trapTab(event);
  }, true);

  /** Under the word, or above it when the bottom edge is too close; kept inside the viewport sideways. The arrow points at the word. */
  function place(box: DOMRect) {
    const gap = 10;
    const edge = 8;
    const { width, height } = card.getBoundingClientRect();
    const left = Math.max(edge, Math.min(box.left - 18, win.innerWidth - width - edge));
    const below = box.bottom + gap;
    const above = box.top - gap - height;
    const flip = below + height > win.innerHeight - edge && above >= edge;
    const arrow = Math.max(18, Math.min(box.left + box.width / 2 - left, width - 18));
    card.classList.toggle('above', flip);
    card.style.setProperty('--arrow', `${arrow}px`);
    card.style.left = `${left + win.scrollX}px`;
    card.style.top = `${(flip ? above : below) + win.scrollY}px`;
  }


  // The card sits in document coordinates. Dismiss it before its arrow can
  // point at a different word when the page or a nested panel scrolls.
  const scrollRoots: EventTarget[] = [];

  function closeOnMove(event: Event) {
    if (event.composedPath().includes(host)) return; // Scroll inside the card.
    const word = current;
    const restoreFocus = root.activeElement !== null;
    hide();
    // Returning focus must not undo the scroll that dismissed the card.
    if (restoreFocus && word?.isConnected) word.focus({ preventScroll: true });
  }

  function watchMovement(word: HTMLElement) {
    scrollRoots.push(win);
    // Scroll does not bubble, and a non-composed scroll within a shadow root
    // does not reach the window. Walk through slots and hosts to find those roots.
    for (let node: Node | null = word; node;) {
      if (node.nodeType === 11 && 'host' in node) {
        scrollRoots.push(node);
        node = (node as ShadowRoot).host;
      } else {
        node = (node as Element).assignedSlot ?? node.parentNode;
      }
    }
    for (const scope of scrollRoots) scope.addEventListener('scroll', closeOnMove, true);
    win.addEventListener('resize', closeOnMove);
  }

  function unwatchMovement() {
    for (const scope of scrollRoots) scope.removeEventListener('scroll', closeOnMove, true);
    scrollRoots.length = 0;
    win.removeEventListener('resize', closeOnMove);
  }

  function release(word: HTMLElement | null) {
    word?.removeAttribute('aria-expanded');
  }

  function show(word: HTMLElement) {
    unwatchMovement();
    stopSpeech(win);
    if (!host.isConnected) doc.documentElement.append(host);
    if (current !== word) release(current);
    current = word;
    word.setAttribute('aria-expanded', 'true');
    lang.textContent = languageName(word.lang);
    const displayTarget = withArticle(word.dataset.target ?? '', word.dataset.article as Article | undefined);
    target.textContent = displayTarget;
    target.lang = word.lang;
    reading.textContent = word.dataset.reading ?? '';
    reading.hidden = !word.dataset.reading;
    reading.lang = word.lang;
    const { original: english, target: shown } = word.dataset;
    original.textContent = english ?? '';
    report.hidden = !english || !shown;
    if (english && shown) {
      // Only include the word pair and its language, never the surrounding sentence or page URL.
      const params = new URLSearchParams({ template: 'wrong_translation.yml', word: english, shown, language: word.lang });
      report.href = `https://github.com/Jatinprajapati7869/wordtide/issues/new?${params}`;
    } else {
      report.removeAttribute('href');
    }
    syncSpeakButton();
    const name = [displayTarget, word.dataset.original].filter(Boolean).join(' = ');
    card.setAttribute('aria-label', name ? t('cardAriaNamed', name) : t('cardAria'));
    if (reading.hidden) card.removeAttribute('aria-describedby');
    else card.setAttribute('aria-describedby', reading.id);
    buttons.learning.setAttribute('aria-pressed', String(word.dataset.state === 'learning'));
    card.hidden = false;
    place(word.getBoundingClientRect());
    buttons.known.focus({ preventScroll: true });
    watchMovement(word);
  }

  function hide(restoreFocus = false) {
    unwatchMovement();
    stopSpeech(win);
    const word = current;
    card.hidden = true;
    report.removeAttribute('href');
    current = null;
    release(word);
    if (restoreFocus && word?.isConnected) word.focus();
  }

  return {
    show,
    hide,
    // A node from another frame fails `instanceof Node`, so check the shape instead.
    contains: (node: EventTarget | null) => {
      if (typeof node !== 'object' || node === null || !('nodeType' in node)) return false;
      const target = node as Node;
      return target === host || host.contains(target) || root.contains(target);
    },
  };
}

export type WordCard = ReturnType<typeof createCard>;

function isActivateKey(event: KeyboardEvent): boolean {
  return (event.key === 'Enter' || event.key === ' ')
    && !event.defaultPrevented
    && !event.repeat
    && !event.altKey && !event.ctrlKey && !event.metaKey;
}

/**
 * Opens the card from a click or from Enter/Space on a focused swapped word.
 * `cards` is the live set for this tab, so opening one closes the others.
 */
export function bindCard(doc: Document, card: WordCard, cards?: Map<Document, WordCard>) {
  const open = (word: HTMLElement, event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    if (cards) for (const other of cards.values()) if (other !== card) other.hide();
    card.show(word);
  };

  doc.addEventListener('click', (event) => {
    const word = swapTarget(event);
    if (word) open(word, event);
    else if (!card.contains(event.target)) card.hide();
  }, true);

  doc.addEventListener('keydown', (event) => {
    if (!isActivateKey(event)) return;
    const word = swapTarget(event);
    if (!word) return;
    open(word, event);
  }, true);
}
