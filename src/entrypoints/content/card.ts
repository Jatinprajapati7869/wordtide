import type { WordState } from '@/lib/swap';

const CSS = `
  .card { position: absolute; z-index: 2147483647; font: 14px/1.4 system-ui, sans-serif; color: #1d2433;
    background: #fff; border: 1px solid #d5dae3; border-radius: 10px; padding: 10px 12px; min-width: 180px;
    box-shadow: 0 6px 24px rgba(20, 30, 60, .18); color-scheme: light dark; }
  .card[hidden] { display: none; }
  .target { font-weight: 600; font-size: 16px; }
  .reading { color: #0f766e; font-size: 14px; }
  .original { color: #5b6475; margin: 2px 0 8px; }
  .row { display: flex; gap: 6px; }
  button { font: inherit; border: 1px solid #d5dae3; background: #f5f7fa; border-radius: 6px; padding: 4px 8px; cursor: pointer; }
  button.known { background: #0f766e; border-color: #0f766e; color: #fff; }
  @media (prefers-color-scheme: dark) {
    .card { color: #e8ecf3; background: #1a212d; border-color: #2d3748;
      box-shadow: 0 6px 24px rgba(0, 0, 0, .45); }
    .reading { color: #2dd4bf; }
    .original { color: #9aa5b8; }
    button { background: #11161f; border-color: #2d3748; color: inherit; }
    button.known { background: #2dd4bf; border-color: #2dd4bf; color: #08201d; }
  }
`;

/** The small card under a clicked word: what it means, and buttons to mark it. One card per document, so a frame can position it. */
export function createCard(onMark: (el: HTMLElement, state: WordState) => Promise<void>, doc: Document = document) {
  const win = doc.defaultView ?? window;
  const host = doc.createElement('wordtide-card');
  const root = host.attachShadow({ mode: 'open' });
  const el = (tag: string, className: string, text = '') =>
    Object.assign(doc.createElement(tag), { className, textContent: text });
  const style = doc.createElement('style');
  style.textContent = CSS;
  const card = el('div', 'card');
  const target = el('div', 'target');
  const reading = el('div', 'reading');
  const original = el('div', 'original');
  const row = el('div', 'row');
  const buttons = { known: el('button', 'known', 'I know it'), learning: el('button', 'learning', 'Still learning') };
  row.append(buttons.known, buttons.learning);
  card.append(target, reading, original, row);
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  root.append(style, card);
  let current: HTMLElement | null = null;

  for (const state of ['known', 'learning'] as const) {
    buttons[state].addEventListener('click', async () => {
      if (!current) return;
      const word = current;
      hide();
      await onMark(word, state);
    });
  }

  function show(word: HTMLElement) {
    if (!host.isConnected) doc.documentElement.append(host);
    current = word;
    target.textContent = word.dataset.target ?? '';
    target.lang = word.lang;
    reading.textContent = word.dataset.reading ?? '';
    reading.hidden = !word.dataset.reading;
    reading.lang = word.lang;
    original.textContent = `= ${word.dataset.original}`;
    const box = word.getBoundingClientRect();
    card.style.left = `${box.left + win.scrollX}px`;
    card.style.top = `${box.bottom + win.scrollY + 6}px`;
    card.hidden = false;
  }

  function hide() {
    card.hidden = true;
    current = null;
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
