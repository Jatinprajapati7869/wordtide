import { languageName, t } from '@/lib/i18n';
import { MAX_BOX } from '@/lib/review';
import { canSpeak, onVoicesChanged, speak, stopSpeech } from '@/lib/speech';
import type { ReviewCard } from './cards';

export interface ReviewHandlers {
  /** Saves one answer. Resolves to true when the word graduated to known. */
  onAnswer: (word: string, gotIt: boolean) => Promise<boolean>;
  /** Called from the "Review more" button, shown when words are still due after this sitting. */
  onMore: () => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function front(card: ReviewCard): HTMLElement {
  const word = el('p', { className: 'target', lang: card.lang });
  if (card.reading) word.append(el('ruby', {}, card.target, el('rt', { textContent: card.reading })));
  else word.textContent = card.target;
  return word;
}

/** Five chips, one per Leitner box: "Stage 1" up to the box this word is in, the current one filled, then plain numbers. */
function stage(box: number): HTMLElement {
  const chips = el('span', { className: 'stage' });
  chips.setAttribute('role', 'img');
  chips.setAttribute('aria-label', box > 0 ? t('reviewStage', [String(box), String(MAX_BOX)]) : t('reviewStageNew'));
  for (let i = 1; i <= MAX_BOX; i++) {
    const chip = el('i', { className: i < box ? 'on' : i === box ? 'on now' : '', textContent: i <= box ? t('reviewStageChip', String(i)) : String(i) });
    chips.append(chip);
  }
  return chips;
}

/** One segment per card in this sitting: done ones teal, the current one yellow. */
function progressBar(index: number, total: number): HTMLElement {
  const bar = el('div', { className: 'segments' });
  bar.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < total; i++) bar.append(el('i', { className: i < index ? 'done' : i === index ? 'now' : '' }));
  return bar;
}

function speakerIcon(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [d, filled] of [['M3 9h4l6-5v16l-6-5H3z', true], ['M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12', false]] as const) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', filled ? 'currentColor' : 'none');
    if (!filled) {
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linecap', 'round');
    }
    svg.append(path);
  }
  return svg;
}

/**
 * Shows the cards one at a time: the word first, then "Show answer", then "Got it" or "Again".
 * `later` is how many more words are due beyond this sitting. Focus follows the step so the keyboard never has to hunt.
 * After the answer is shown, 1 means "Again" and 2 means "Got it".
 */
export function startReview(root: HTMLElement, cards: ReviewCard[], later: number, handlers: ReviewHandlers): void {
  let index = 0;
  let reviewed = 0;
  let graduated = 0;
  let onKey: ((event: KeyboardEvent) => void) | null = null;
  // One listener for the whole sitting. A root that has left the page belongs to an earlier sitting.
  root.ownerDocument.addEventListener('keydown', (event) => {
    if (!root.isConnected || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
    onKey?.(event);
  });

  const view = root.ownerDocument.defaultView ?? window;
  let syncSpeaker: (() => void) | null = null;
  onVoicesChanged(view, () => syncSpeaker?.());

  function finish(): void {
    const summary = el('p', { className: 'summary', tabIndex: -1, textContent: cards.length === 0 ? t('reviewEmpty') : t('reviewDone', String(reviewed)) });
    onKey = null;
    syncSpeaker = null;
    const body = el('div', { className: 'body done' }, summary);
    if (graduated > 0) body.append(el('p', { className: 'hint', textContent: t('reviewGraduated', String(graduated)) }));
    root.replaceChildren(body);
    if (later > 0) {
      const more = el('button', { type: 'button', className: 'primary', textContent: t('reviewMore', String(later)) });
      more.onclick = handlers.onMore;
      root.append(el('div', { className: 'bar' }, el('div', { className: 'in' }, more)));
    }
    summary.focus();
  }

  function show(): void {
    const card = cards[index];
    stopSpeech(view);
    if (!card) return finish();
    const progress = el('p', { className: 'progress', textContent: t('reviewProgress', [String(index + 1), String(cards.length)]) });
    progress.setAttribute('role', 'status');
    const speaker = el('button', { type: 'button', className: 'speak' }, speakerIcon());
    speaker.setAttribute('aria-label', t('cardPronounce', card.target));
    const spoken = { text: card.target, lang: card.lang, reading: card.reading };
    syncSpeaker = () => { speaker.hidden = !canSpeak(view, spoken); };
    syncSpeaker();
    speaker.onclick = () => speak(view, spoken);
    const slotHint = el('span', { className: 'slot-hint', textContent: t('reviewSlotHint') });
    const answerLabel = el('span', { className: 'caps', textContent: languageName('en') });
    const answer = el('p', { className: 'answer', lang: 'en', textContent: card.word });
    const reveal = el('button', { type: 'button', className: 'primary show', textContent: t('reviewShow') });
    const again = el('button', { type: 'button', className: 'again', textContent: t('reviewAgain') });
    const got = el('button', { type: 'button', className: 'got', textContent: t('reviewGot') });
    reveal.dataset.key = 'Enter';
    again.dataset.key = '1';
    got.dataset.key = '2';
    again.setAttribute('aria-keyshortcuts', '1');
    got.setAttribute('aria-keyshortcuts', '2');
    const grades = el('div', { className: 'grades' }, el('span', { className: 'ask', textContent: t('reviewAsk') }), again, got);
    const slot = el('div', { className: 'slot' }, slotHint, answerLabel, answer);
    answer.hidden = true;
    answerLabel.hidden = true;
    grades.hidden = true;
    root.replaceChildren(
      el('div', { className: 'meta' }, progressBar(index, cards.length), progress),
      el('div', { className: 'body' }, stage(card.box), speaker, front(card), slot),
      el('div', { className: 'bar' }, el('div', { className: 'in' }, reveal, grades)),
    );

    reveal.onclick = () => {
      reveal.hidden = true;
      slotHint.hidden = true;
      answerLabel.hidden = false;
      answer.hidden = false;
      slot.classList.add('open');
      grades.hidden = false;
      got.focus();
    };
    const answerWith = (gotIt: boolean) => async () => {
      again.disabled = got.disabled = true;
      reviewed++;
      if (await handlers.onAnswer(card.word, gotIt)) graduated++;
      index++;
      show();
    };
    again.onclick = answerWith(false);
    got.onclick = answerWith(true);
    onKey = (event) => {
      if (grades.hidden) return;
      if (event.key === '1' && !again.disabled) again.click();
      else if (event.key === '2' && !got.disabled) got.click();
      else return;
      event.preventDefault();
    };
    reveal.focus();
  }

  show();
}
