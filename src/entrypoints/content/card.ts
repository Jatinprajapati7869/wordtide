import type { WordState } from '@/lib/swap';

const CSS = `
  .card { position: absolute; z-index: 2147483647; font: 14px/1.4 system-ui, sans-serif; color: #1d2433;
    background: #fff; border: 1px solid #d5dae3; border-radius: 10px; padding: 10px 12px; min-width: 180px;
    box-shadow: 0 6px 24px rgba(20, 30, 60, .18); }
  .card[hidden] { display: none; }
  .target { font-weight: 600; font-size: 16px; }
  .reading { color: #0f766e; font-size: 14px; }
  .original { color: #5b6475; margin: 2px 0 8px; }
  .row { display: flex; gap: 6px; }
  button { font: inherit; border: 1px solid #d5dae3; background: #f5f7fa; border-radius: 6px; padding: 4px 8px; cursor: pointer; }
  button.known { background: #0f766e; border-color: #0f766e; color: #fff; }
`;

/** The small card under a clicked word: what it means, and buttons to mark it. */
export function createCard(onMark: (el: HTMLElement, state: WordState) => Promise<void>) {
  const host = document.createElement('wordtide-card');
  const root = host.attachShadow({ mode: 'open' });
  const el = (tag: string, className: string, text = '') =>
    Object.assign(document.createElement(tag), { className, textContent: text });
  const style = document.createElement('style');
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
      const el = current;
      hide();
      await onMark(el, state);
    });
  }

  function show(el: HTMLElement) {
    if (!host.isConnected) document.documentElement.append(host);
    current = el;
    target.textContent = el.dataset.target ?? '';
    target.lang = el.lang;
    reading.textContent = el.dataset.reading ?? '';
    reading.hidden = !el.dataset.reading;
    reading.lang = el.lang;
    original.textContent = `= ${el.dataset.original}`;
    const box = el.getBoundingClientRect();
    card.style.left = `${box.left + window.scrollX}px`;
    card.style.top = `${box.bottom + window.scrollY + 6}px`;
    card.hidden = false;
  }

  function hide() {
    card.hidden = true;
    current = null;
  }

  return { show, hide, contains: (node: EventTarget | null) => node === host };
}
