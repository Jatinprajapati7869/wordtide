import { swapTarget } from '@/lib/dom';
import { t } from '@/lib/i18n';
import TOKENS from '@/lib/tokens.css?raw';
import { pickSpeech } from '@/lib/speech';
import type { WordState } from '@/lib/swap';

const CARD_CSS = `
  :host { all: initial; }
  .card { position: absolute; z-index: 2147483647; box-sizing: border-box; min-width: 232px; max-width: min(320px, calc(100vw - 16px));
    font: var(--text-sm)/1.4 var(--font-ui); color: var(--text); background: var(--panel); border: 1px solid var(--line);
    border-radius: var(--radius); box-shadow: 0 10px 30px rgba(10, 30, 35, .18); overflow: hidden;
    animation: wordtide-in var(--fade) ease-out; }
  @keyframes wordtide-in { from { opacity: 0; } }
  .card[hidden] { display: none; }
  .top { padding: 12px 14px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .target { font: 600 24px/1.15 var(--font-word); }
  .reading { color: var(--accent); margin-top: 2px; }
  .original { font-size: var(--text-md); margin-top: 6px; }
  .row { display: grid; grid-template-columns: 1fr 1fr; border-top: 1px solid var(--line); }
  button { font: inherit; color: inherit; cursor: pointer; background: transparent; border: 0; }
  .row button { display: flex; align-items: center; justify-content: center; gap: 6px; padding: 10px; font-weight: 550; }
  .row button + button { border-left: 1px solid var(--line); }
  .row svg { width: 14px; height: 14px; flex: none; }
  button.known { color: var(--accent); }
  button.known:hover { background: var(--soft); }
  button.learning { color: var(--learn); }
  button.learning:hover, button.learning[aria-pressed='true'] { background: var(--learn-soft); }
  button.speak { display: grid; place-items: center; width: 28px; height: 28px; flex: none; padding: 0; border: 1px solid var(--line); border-radius: 50%; }
  button.speak[hidden] { display: none; }
  button.speak:hover { background: var(--soft); }
  button.speak svg { width: 15px; height: 15px; display: block; }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .row button:focus-visible { outline-offset: -3px; }
`;
const CSS = `${TOKENS}${CARD_CSS}`;

function synthesis(view: Window): SpeechSynthesis | undefined {
  try {
    const speech = view.speechSynthesis;
    if (speech && typeof speech.getVoices === 'function' && typeof speech.speak === 'function') return speech;
  } catch {
    // No engine, or the page blocked it. The button stays hidden.
  }
  return undefined;
}

function voicesOf(speech: SpeechSynthesis): SpeechSynthesisVoice[] {
  try {
    return [...speech.getVoices()];
  } catch {
    return [];
  }
}

function stopSpeech(view: Window) {
  try {
    synthesis(view)?.cancel();
  } catch {
    // Closing the card must not throw if the engine is missing or busy.
  }
}

function speakWord(view: Window, word: HTMLElement) {
  const speech = synthesis(view);
  if (!speech) return;
  const plan = pickSpeech(
    { text: word.dataset.target ?? '', lang: word.lang, reading: word.dataset.reading },
    voicesOf(speech),
  );
  if (!plan) return;
  const Utterance = Reflect.get(view, 'SpeechSynthesisUtterance') as typeof SpeechSynthesisUtterance | undefined;
  if (typeof Utterance !== 'function') return;
  let uttered: SpeechSynthesisUtterance;
  try {
    uttered = new Utterance(plan.text);
  } catch {
    return;
  }
  uttered.lang = plan.lang;
  try {
    uttered.voice = plan.voice;
  } catch {
    // lang still selects a voice when the object is not assignable.
  }
  stopSpeech(view);
  try {
    speech.speak(uttered);
  } catch {
    // Stay quiet: a missing voice or a blocked speak() is not a page error.
  }
}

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
  svg.setAttribute('stroke-width', '1.6');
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
  const top = el('div', 'top');
  const head = el('div', 'head');
  const target = el('div', 'target');
  const speakBtn = Object.assign(doc.createElement('button'), { className: 'speak', type: 'button' });
  speakBtn.hidden = true;
  speakBtn.append(speakerIcon(doc));
  const reading = el('div', 'reading');
  const original = el('div', 'original');
  const row = el('div', 'row');
  const buttons = { known: el('button', 'known', t('cardKnown')), learning: el('button', 'learning', t('cardLearning')) };
  buttons.known.prepend(icon(doc, 'M3 8.5l3.2 3.2L13 4.8'));
  buttons.learning.prepend(icon(doc, 'M13 7a5 5 0 10-1.3 4.6', 'M13 3v4H9'));
  head.append(target, speakBtn);
  top.append(head, reading, original);
  row.append(buttons.known, buttons.learning);
  card.append(top, row);
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', t('cardAria'));
  root.append(style, card);
  let current: HTMLElement | null = null;

  function syncSpeakButton() {
    speakBtn.setAttribute('aria-label', current?.dataset.target ? t('cardPronounce', current.dataset.target) : t('cardPronounceBare'));
    const speech = synthesis(win);
    if (!speech || !current) {
      speakBtn.hidden = true;
      return;
    }
    speakBtn.hidden = pickSpeech(
      { text: current.dataset.target ?? '', lang: current.lang, reading: current.dataset.reading },
      voicesOf(speech),
    ) === null;
  }

  const speech = synthesis(win);
  if (speech) {
    try {
      speech.getVoices();
      if (typeof speech.addEventListener === 'function') speech.addEventListener('voiceschanged', syncSpeakButton);
      else speech.onvoiceschanged = syncSpeakButton;
    } catch {
      // getVoices can throw before the engine is ready; show() tries again.
    }
  }

  for (const state of ['known', 'learning'] as const) {
    buttons[state].addEventListener('click', async () => {
      if (!current) return;
      const word = current;
      hide(true);
      await onMark(word, state);
    });
  }

  speakBtn.addEventListener('click', () => {
    if (current) speakWord(win, current);
  });

  doc.addEventListener('keydown', (event) => {
    if (card.hidden || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    hide(true);
  }, true);

  /** Under the word, or above it when the bottom edge is too close; kept inside the viewport sideways. */
  function place(box: DOMRect) {
    const gap = 6;
    const edge = 8;
    const { width, height } = card.getBoundingClientRect();
    const left = Math.max(edge, Math.min(box.left, win.innerWidth - width - edge));
    const below = box.bottom + gap;
    const above = box.top - gap - height;
    const top = below + height > win.innerHeight - edge && above >= edge ? above : below;
    card.style.left = `${left + win.scrollX}px`;
    card.style.top = `${top + win.scrollY}px`;
  }

  function show(word: HTMLElement) {
    stopSpeech(win);
    if (!host.isConnected) doc.documentElement.append(host);
    current = word;
    target.textContent = word.dataset.target ?? '';
    target.lang = word.lang;
    reading.textContent = word.dataset.reading ?? '';
    reading.hidden = !word.dataset.reading;
    reading.lang = word.lang;
    original.textContent = t('originalEquals', word.dataset.original ?? '');
    syncSpeakButton();
    const name = [word.dataset.target, word.dataset.original].filter(Boolean).join(' = ');
    card.setAttribute('aria-label', name ? t('cardAriaNamed', name) : t('cardAria'));
    buttons.learning.setAttribute('aria-pressed', String(word.dataset.state === 'learning'));
    card.hidden = false;
    place(word.getBoundingClientRect());
    buttons.known.focus();
  }

  function hide(restoreFocus = false) {
    stopSpeech(win);
    const word = current;
    card.hidden = true;
    current = null;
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
