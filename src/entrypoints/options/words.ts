import { t } from '@/lib/i18n';
import type { Progress, WordState } from '@/lib/swap';

/** Alphabetical words in one list. An empty search shows the whole list; otherwise only words that contain what was typed. */
export function matchingWords(progress: Progress, state: WordState, query: string): string[] {
  const q = query.trim().toLowerCase();
  return Object.entries(progress)
    .filter(([, wordState]) => wordState === state)
    .map(([word]) => word)
    .filter((word) => word.toLowerCase().includes(q))
    .sort();
}

/** A button whose visible name is `label` and whose accessible name states the full action. */
export function actionButton(label: string, title: string): HTMLButtonElement {
  return Object.assign(document.createElement('button'), { type: 'button', textContent: label, title, ariaLabel: title });
}

/** One row: the word, its Known or Still learning tag, and its available actions. */
function wordRow(word: string, state: WordState, onTakeBack: (word: string) => void, onMarkKnown?: (word: string) => void): HTMLLIElement {
  const li = document.createElement('li');
  const name = Object.assign(document.createElement('strong'), { textContent: word, lang: 'en' });
  const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: t(state === 'known' ? 'optionsKnown' : 'optionsLearning') });
  const button = actionButton(t('optionsTakeBack'), t('takeBackMark', word));
  button.className = 'take-back';
  button.onclick = () => onTakeBack(word);
  li.append(name, tag);
  if (state === 'learning' && onMarkKnown) {
    const markKnown = actionButton(t('cardKnown'), t('markKnownTitle', word));
    li.append(markKnown);
    markKnown.onclick = () => onMarkKnown(word);
  }
  li.append(button);
  return li;
}

/** Repaint Known and Still learning so each count and list is only the words the search is showing. "All" counts both. */
export function renderMarkedWords(root: ParentNode, progress: Progress, query: string, onTakeBack: (word: string) => void, onMarkKnown?: (word: string) => void): void {
  let all = 0;
  for (const state of ['known', 'learning'] as const) {
    const words = matchingWords(progress, state, query);
    const count = root.querySelector(`#${state}-count`);
    const list = root.querySelector(`#${state}`);
    if (!(count instanceof HTMLElement) || !(list instanceof HTMLElement)) throw new Error(`the ${state} list is missing from the settings page`);
    count.textContent = String(words.length);
    all += words.length;
    list.replaceChildren(...words.map((word) => wordRow(word, state, onTakeBack, onMarkKnown)));
    list.toggleAttribute('data-searching', query.trim() !== '');
  }
  const allCount = root.querySelector('#all-count');
  if (allCount) allCount.textContent = String(all);
}
