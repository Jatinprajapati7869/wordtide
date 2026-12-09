import { t } from '@/lib/i18n';
import { MAX_BOX } from '@/lib/review';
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

/** Five small bars, one per Leitner box; the filled ones are the boxes this word has already passed. */
function stage(box: number): HTMLElement {
  const dots = el('span', { className: 'stage' });
  dots.setAttribute('role', 'img');
  dots.setAttribute('aria-label', box > 0 ? t('reviewStage', [String(box), String(MAX_BOX)]) : t('reviewStageNew'));
  for (let i = 1; i <= MAX_BOX; i++) dots.append(el('i', { className: i <= box ? 'on' : '' }));
  return dots;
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

  function finish(): void {
    const summary = el('p', { className: 'summary', tabIndex: -1, textContent: cards.length === 0 ? t('reviewEmpty') : t('reviewDone', String(reviewed)) });
    onKey = null;
    root.replaceChildren(summary);
    if (graduated > 0) root.append(el('p', { className: 'hint', textContent: t('reviewGraduated', String(graduated)) }));
    if (later > 0) {
      const more = el('button', { type: 'button', className: 'primary', textContent: t('reviewMore', String(later)) });
      more.onclick = handlers.onMore;
      root.append(more);
    }
    summary.focus();
  }

  function show(): void {
    const card = cards[index];
    if (!card) return finish();
    const progress = el('p', { className: 'progress', textContent: t('reviewProgress', [String(index + 1), String(cards.length)]) });
    progress.setAttribute('role', 'status');
    const answer = el('p', { className: 'answer', lang: 'en', textContent: card.word });
    const reveal = el('button', { type: 'button', className: 'primary', textContent: t('reviewShow') });
    const again = el('button', { type: 'button', textContent: t('reviewAgain') });
    const got = el('button', { type: 'button', textContent: t('reviewGot') });
    again.dataset.key = '1';
    got.dataset.key = '2';
    again.setAttribute('aria-keyshortcuts', '1');
    got.setAttribute('aria-keyshortcuts', '2');
    const grades = el('div', { className: 'grades' }, again, got);
    answer.hidden = true;
    grades.hidden = true;
    root.replaceChildren(
      el('div', { className: 'meta' }, progress, stage(card.box)),
      el('div', { className: 'body' }, front(card), el('div', { className: 'slot' }, answer)),
      el('div', { className: 'bar' }, reveal, grades),
    );

    reveal.onclick = () => {
      reveal.hidden = true;
      answer.hidden = false;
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
