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

/** A chip whose visible name is `label` and whose accessible name states the action. */
export function actionButton(label: string, title: string): HTMLButtonElement {
  return Object.assign(document.createElement('button'), { type: 'button', textContent: label, title, ariaLabel: title });
}

function wordChip(word: string, onTakeBack: (word: string) => void): HTMLLIElement {
  const li = document.createElement('li');
  const button = actionButton(word, t('takeBackMark', word));
  button.onclick = () => onTakeBack(word);
  li.append(button);
  return li;
}

/** Repaint Known and Still learning so each count and list is only the words the search is showing. */
export function renderMarkedWords(root: ParentNode, progress: Progress, query: string, onTakeBack: (word: string) => void): void {
  for (const state of ['known', 'learning'] as const) {
    const words = matchingWords(progress, state, query);
    const count = root.querySelector(`#${state}-count`);
    const list = root.querySelector(`#${state}`);
    if (!(count instanceof HTMLElement) || !(list instanceof HTMLElement)) throw new Error(`the ${state} list is missing from the settings page`);
    count.textContent = String(words.length);
    list.replaceChildren(...words.map((word) => wordChip(word, onTakeBack)));
    list.toggleAttribute('data-searching', query.trim() !== '');
  }
}
