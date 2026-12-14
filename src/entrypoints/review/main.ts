import { applyDocumentI18n } from '@/lib/i18n';
import { PACKS } from '@/lib/pack';
import { SESSION_SIZE } from '@/lib/review';
import { getProgress, getReview, getReviewDirection, getSettings, reviewWord, setReviewDirection } from '@/lib/store';
import { reviewCards } from './cards';
import { startReview } from './view';

applyDocumentI18n();

const settings = await getSettings();
const [progress, review, direction] = await Promise.all([getProgress(settings.pack), getReview(settings.pack), getReviewDirection()]);
const due = reviewCards(PACKS[settings.pack], progress, review, settings.variant, Date.now());

startReview(document.getElementById('review')!, due.slice(0, SESSION_SIZE), Math.max(0, due.length - SESSION_SIZE), {
  onAnswer: async (word, gotIt) => (await reviewWord(settings.pack, word, gotIt)) === 'graduate',
  onMore: () => location.reload(),
  onDirection: (next) => {
    void setReviewDirection(next);
  },
}, direction);
