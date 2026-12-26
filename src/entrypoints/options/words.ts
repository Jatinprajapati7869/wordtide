import { t } from '@/lib/i18n';
import type { LanguagePack, Variant } from '@/lib/pack';
import { regionalForm, type Progress, type WordState } from '@/lib/swap';
import { withArticle } from '@/lib/pack';

/** Alphabetical words in one list. An empty search shows the whole list; otherwise matches the English word, its shown word, or its reading. */
export function matchingWords(
  progress: Progress,
  state: WordState,
  query: string,
  pack?: LanguagePack,
  variant?: Variant,
): string[] {
  const q = query.trim().toLowerCase();
  return Object.entries(progress)
    .filter(([, wordState]) => wordState === state)
    .map(([word]) => word)
    .filter((word) => {
      if (!q) return true;
      if (word.toLowerCase().includes(q)) return true;
      const entry = pack?.entries.get(word);
      if (!entry || !pack) return false;
      const form = regionalForm(pack, entry, variant);
      return form.target.toLowerCase().includes(q) || (entry.reading?.toLowerCase().includes(q) ?? false);
    })
    .sort();
}

/** A button whose visible name is `label` and whose accessible name states the full action. */
export function actionButton(label: string, title: string): HTMLButtonElement {
  return Object.assign(document.createElement('button'), { type: 'button', textContent: label, title, ariaLabel: title });
}

/**
 * Replaces `list`'s children while keeping keyboard focus inside the list:
 * focuses the same action in the same row index (or the last row if the
 * last item was removed), or `fallback` when the list becomes empty. Only
 * moves focus if `list` currently holds it.
 */
export function replaceListKeepingFocus(
  list: HTMLElement,
  rows: Node[],
  fallback: HTMLElement | null,
): void {
  const active = document.activeElement;
  const index =
    active instanceof HTMLElement && list.contains(active)
      ? [...list.children].findIndex((li) => li.contains(active))
      : -1;
  const actionIndex = index >= 0 && active instanceof HTMLButtonElement
    ? [...list.children[index]!.querySelectorAll('button')].indexOf(active)
    : 0;
  list.replaceChildren(...rows);
  if (index < 0) return;
  const row = list.children.item(Math.min(index, list.children.length - 1));
  const buttons = row?.querySelectorAll<HTMLButtonElement>('button');
  if (buttons?.length) {
    buttons[Math.min(Math.max(actionIndex, 0), buttons.length - 1)]?.focus();
  } else {
    fallback?.focus();
  }
}

export interface WordRowOptions {
  onTakeBack: (word: string) => void;
  onMarkKnown?: (word: string) => void;
  pack?: LanguagePack;
  variant?: Variant;
}

/** One row: the English word and its swapped form when known in the current pack, its Known or Still learning tag, and its available actions. */
function wordRow(
  word: string,
  state: WordState,
  { onTakeBack, onMarkKnown, pack, variant }: WordRowOptions,
): HTMLLIElement {
  const li = document.createElement('li');
  const name = Object.assign(document.createElement('strong'), { textContent: word, lang: 'en' });
  const entry = pack?.entries.get(word);
  let lead: HTMLElement = name;
  if (entry && pack) {
    const form = regionalForm(pack, entry, variant);
    const pair = document.createElement('span');
    pair.className = 'word-pair';
    const target = Object.assign(document.createElement('span'), {
      className: 'word-target',
            textContent: withArticle(form.target, entry.article),
      lang: form.lang,
    });
    pair.append(name, target);
    if (entry.reading) {
      const reading = Object.assign(document.createElement('span'), {
        className: 'word-reading',
        textContent: entry.reading,
        lang: form.lang,
      });
      pair.append(reading);
    }
    lead = pair;
  }
  const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: t(state === 'known' ? 'optionsKnown' : 'optionsLearning') });
  const button = actionButton(t('optionsTakeBack'), t('takeBackMark', word));
  button.className = 'take-back';
  button.onclick = () => onTakeBack(word);
  li.append(lead, tag);
  if (state === 'learning' && onMarkKnown) {
    const markKnown = actionButton(t('cardKnown'), t('markKnownTitle', word));
    markKnown.onclick = () => onMarkKnown(word);
    li.append(markKnown);
  }
  li.append(button);
  return li;
}

/** Repaint Known and Still learning so each count and list is only the words the search is showing. "All" counts both. */
export function renderMarkedWords(
  root: ParentNode,
  progress: Progress,
  query: string,
  options: WordRowOptions,
): void {
  const { pack, variant } = options;
  let all = 0;
  for (const state of ['known', 'learning'] as const) {
    const words = matchingWords(progress, state, query, pack, variant);
    const count = root.querySelector(`#${state}-count`);
    const list = root.querySelector(`#${state}`);
    if (!(count instanceof HTMLElement) || !(list instanceof HTMLElement)) throw new Error(`the ${state} list is missing from the settings page`);
    count.textContent = String(words.length);
    all += words.length;
    const searching = query.trim() !== '';
    list.dataset.empty = t(searching ? 'chipsNoMatches' : 'chipsEmpty');
    const fallback = root.querySelector('#word-query');
    replaceListKeepingFocus(
      list,
      words.map((word) => wordRow(word, state, options)),
      fallback instanceof HTMLElement ? fallback : null,
    );
    list.toggleAttribute('data-searching', searching);
  }
  const allCount = root.querySelector('#all-count');
  if (allCount) allCount.textContent = String(all);
}
