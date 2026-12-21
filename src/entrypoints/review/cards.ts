import { dueWords, type ReviewMap } from '@/lib/review';
import { regionalForm, type Progress } from '@/lib/swap';
import { withArticle, type LanguagePack, type Variant } from '@/lib/pack';

/** One word to review. Which side is shown first is the sitting's direction, not a property of the card. */
export interface ReviewCard {
  /** The English word, which is also the key of the mark. */
  word: string;
  target: string;
  /** Language of `target`, for the browser's font and screen readers. */
  lang: string;
  /** How to read `target`, for scripts that need it (kana for Japanese). */
  reading?: string;
  /** Leitner box the word is in, 0 when it has not been reviewed yet. */
  box: number;
}

/** Every due word the pack still has, in review order. The regional variety picks the form shown, as on pages. */
export function reviewCards(pack: LanguagePack, progress: Progress, review: ReviewMap, variant: Variant | undefined, now: number): ReviewCard[] {
  return dueWords(progress, review, now).flatMap((word) => {
    const entry = pack.entries.get(word);
    if (!entry) return [];
    const form = regionalForm(pack, entry, variant);
    return [{ word, target: withArticle(form.target, entry.article), lang: form.lang, box: review[word]?.box ?? 0, ...(entry.reading ? { reading: entry.reading } : {}) }];
  });
}
