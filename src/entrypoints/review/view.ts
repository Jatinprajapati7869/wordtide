import { languageName, t } from '@/lib/i18n';
import { MAX_BOX, type ReviewDirection } from '@/lib/review';
import { canSpeak, onVoicesChanged, speak, stopSpeech } from '@/lib/speech';
import type { ReviewCard } from './cards';

export interface ReviewHandlers {
  /** Saves one answer. Resolves to true when the word graduated to known. */
  onAnswer: (word: string, gotIt: boolean) => Promise<boolean>;
  /** Called from the "Review more" button, shown when words are still due after this sitting. */
  onMore: () => void;
  /** Called when the learner picks a direction, so the next sitting can open the same way. */
  onDirection?: (direction: ReviewDirection) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** The big prompt, or the revealed answer: target with its reading, or the English word. */
function wordView(className: string, text: string, lang: string, reading?: string): HTMLParagraphElement {
  const word = el('p', { className, lang });
  if (reading) word.append(el('ruby', {}, text, el('rt', { textContent: reading })));
  else word.textContent = text;
  return word;
}

function promptView(card: ReviewCard, direction: ReviewDirection): HTMLParagraphElement {
  return direction === 'produce' ? wordView('target', card.word, 'en') : wordView('target', card.target, card.lang, card.reading);
}

function answerView(card: ReviewCard, direction: ReviewDirection): HTMLParagraphElement {
  return direction === 'produce' ? wordView('answer', card.target, card.lang, card.reading) : wordView('answer', card.word, 'en');
}

function slotHintText(card: ReviewCard, direction: ReviewDirection): string {
  return direction === 'produce' ? t('reviewSlotHintProduce', languageName(card.lang)) : t('reviewSlotHint');
}

/** 1 and 2 must still grade while the direction radios are focused; they stay off in a real text field. */
function isEditableElement(target: Element): boolean {
  if ('isContentEditable' in target && target.isContentEditable) return true;
  for (let node: Element | null = target; node; node = node.parentElement) {
    const editable = node.getAttribute('contenteditable');
    if (editable !== null) return editable !== 'false';
  }
  return false;
}

function inTypingField(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (isEditableElement(target)) return true;
  const field = target.closest('input, textarea, select');
  if (!field) return false;
  if (field instanceof HTMLInputElement && (field.type === 'radio' || field.type === 'checkbox' || field.type === 'button')) return false;
  return true;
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

function directionControl(card: ReviewCard, direction: ReviewDirection, onPick: (next: ReviewDirection) => void): HTMLElement {
  const group = el('span', { className: 'seg direction' });
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', t('reviewDirectionAria'));
  const lang = languageName(card.lang);
  for (const [value, label] of [['recognize', t('reviewSeeTarget', lang)], ['produce', t('reviewSeeEnglish')]] as const) {
    const input = el('input', { type: 'radio', name: 'review-direction', value, checked: value === direction });
    input.onchange = () => {
      if (input.checked) onPick(value);
    };
    group.append(el('label', {}, input, label));
  }
  return group;
}

/**
 * Shows the cards one at a time: the word first, then "Show answer", then "Got it" or "Again".
 * `later` is how many more words are due beyond this sitting. Focus follows the step so the keyboard never has to hunt.
 * After the answer is shown, 1 means "Again" and 2 means "Got it".
 * `direction` is which side is shown first; the learner can change it on the page, and `onDirection` remembers that.
 */
export function startReview(root: HTMLElement, cards: ReviewCard[], later: number, handlers: ReviewHandlers, direction: ReviewDirection = 'recognize'): void {
  let index = 0;
  let reviewed = 0;
  let graduated = 0;
  let currentDirection = direction;
  let onKey: ((event: KeyboardEvent) => void) | null = null;
  // One listener for the whole sitting. A root that has left the page belongs to an earlier sitting.
  root.ownerDocument.addEventListener('keydown', (event) => {
    if (!root.isConnected || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (inTypingField(event.target)) return;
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
    const spoken = { text: card.target, lang: card.lang, reading: card.reading };
    let revealed = false;
    // In produce, the speaker names and says the target, so it stays off until the answer is shown.
    const speakerAllowed = () => currentDirection !== 'produce' || revealed;
    syncSpeaker = () => {
      const show = speakerAllowed() && canSpeak(view, spoken);
      speaker.hidden = !show;
      if (show) speaker.setAttribute('aria-label', t('cardPronounce', card.target));
      else speaker.removeAttribute('aria-label');
    };
    syncSpeaker();
    speaker.onclick = () => {
      if (!speakerAllowed()) return;
      speak(view, spoken);
    };
    const slotHint = el('span', { className: 'slot-hint', textContent: slotHintText(card, currentDirection) });
    const answerLabel = el('span', { className: 'caps', textContent: languageName(currentDirection === 'produce' ? card.lang : 'en') });
    let prompt = promptView(card, currentDirection);
    let answer = answerView(card, currentDirection);
    const reveal = el('button', { type: 'button', className: 'primary show', textContent: t('reviewShow') });
    const again = el('button', { type: 'button', className: 'again', textContent: t('reviewAgain') });
    const got = el('button', { type: 'button', className: 'got', textContent: t('reviewGot') });
    reveal.dataset.key = 'Enter';
    again.dataset.key = '1';
    got.dataset.key = '2';
    reveal.setAttribute('aria-keyshortcuts', 'Enter');
    again.setAttribute('aria-keyshortcuts', '1');
    got.setAttribute('aria-keyshortcuts', '2');
    const grades = el('div', { className: 'grades' }, el('span', { className: 'ask', textContent: t('reviewAsk') }), again, got);
    const slot = el('div', { className: 'slot' }, slotHint, answerLabel, answer);
    answer.hidden = true;
    answerLabel.hidden = true;
    grades.hidden = true;
    const pickDirection = (next: ReviewDirection) => {
      if (next === currentDirection) return;
      currentDirection = next;
      handlers.onDirection?.(next);
      const hidden = answer.hidden;
      const nextPrompt = promptView(card, currentDirection);
      const nextAnswer = answerView(card, currentDirection);
      nextAnswer.hidden = hidden;
      prompt.replaceWith(nextPrompt);
      answer.replaceWith(nextAnswer);
      prompt = nextPrompt;
      answer = nextAnswer;
      slotHint.textContent = slotHintText(card, currentDirection);
      answerLabel.textContent = languageName(currentDirection === 'produce' ? card.lang : 'en');
      if (!speakerAllowed()) stopSpeech(view);
      syncSpeaker?.();
    };
    root.replaceChildren(
      el('div', { className: 'meta' }, progressBar(index, cards.length), progress),
      el('div', { className: 'body' }, stage(card.box), directionControl(card, currentDirection, pickDirection), speaker, prompt, slot),
      el('div', { className: 'bar' }, el('div', { className: 'in' }, reveal, grades)),
    );

    reveal.onclick = () => {
      revealed = true;
      reveal.hidden = true;
      slotHint.hidden = true;
      answerLabel.hidden = false;
      answer.hidden = false;
      slot.classList.add('open');
      grades.hidden = false;
      syncSpeaker?.();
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
      if (grades.hidden) {
        if (event.key !== 'Enter' || reveal.hidden) return;
        const target = event.target instanceof Element ? event.target : null;
        const interactive = target?.closest('button, a, input[type="button"], input[type="submit"], input[type="reset"]');
        if (interactive && interactive !== reveal) return;
        reveal.click();
        event.preventDefault();
        return;
      }
      if (event.key === '1' && !again.disabled) again.click();
      else if (event.key === '2' && !got.disabled) got.click();
      else return;
      event.preventDefault();
    };
    reveal.focus();
  }

  show();
}
