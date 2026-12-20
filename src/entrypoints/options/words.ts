import { t } from '@/lib/i18n';
import type { LanguagePack, Variant } from '@/lib/pack';
import { regionalForm, type Progress, type WordState } from '@/lib/swap';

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
      textContent: form.target,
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
    list.replaceChildren(...words.map((word) => wordRow(word, state, options)));
    list.toggleAttribute('data-searching', query.trim() !== '');
  }
  const allCount = root.querySelector('#all-count');
  if (allCount) allCount.textContent = String(all);
}
