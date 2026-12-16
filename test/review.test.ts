import { describe, expect, it } from 'vitest';
import { reviewCards } from '../src/entrypoints/review/cards';
import { BOX_DAYS, MAX_BOX, dueCount, dueWords, grade, pruneReview, readReviewDirection, readSchedule, sameReview, type Outcome, type Schedule } from '../src/lib/review';
import { PACKS } from '../src/lib/pack';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 9, 12);

const schedule = (outcome: Outcome): Schedule => {
  if (outcome.kind !== 'schedule') throw new Error('expected a schedule');
  return outcome.schedule;
};

describe('the review schedule', () => {
  it('puts a first "Got it" in box 1, due in a day', () => {
    expect(schedule(grade(undefined, true, NOW))).toEqual({ box: 1, due: NOW + DAY });
  });

  it('moves up a box on each "Got it" and waits longer each time', () => {
    let current: Schedule | undefined;
    const waits: number[] = [];
    for (let box = 1; box <= MAX_BOX; box++) {
      current = schedule(grade(current, true, NOW));
      expect(current.box).toBe(box);
      waits.push((current.due - NOW) / DAY);
    }
    expect(waits).toEqual([...BOX_DAYS]);
    expect(waits).toEqual([1, 2, 4, 8, 16]);
  });

  it('graduates on the sixth "Got it" in a row, and not before', () => {
    let current: Schedule | undefined;
    for (let pass = 1; pass <= 5; pass++) current = schedule(grade(current, true, NOW));
    expect(current?.box).toBe(MAX_BOX);
    expect(grade(current, true, NOW)).toEqual({ kind: 'graduate' });
  });

  it('sends a word back to box 1, due in a day, on "Again" from any box or from new', () => {
    expect(schedule(grade({ box: 4, due: NOW }, false, NOW))).toEqual({ box: 1, due: NOW + DAY });
    expect(schedule(grade(undefined, false, NOW))).toEqual({ box: 1, due: NOW + DAY });
  });

  it('reads the time it is given and never the clock', () => {
    expect(schedule(grade(undefined, true, 0)).due).toBe(DAY);
  });
});

describe('which words are due', () => {
  const progress = { dog: 'learning', door: 'learning', cat: 'learning', house: 'known', bird: 'learning' } as const;
  const review = {
    dog: { box: 2, due: NOW - DAY },
    door: { box: 1, due: NOW + 1 },
    cat: { box: 3, due: NOW },
    house: { box: 1, due: NOW - 5 * DAY },
  };

  it('lists learning words that are due now or earlier, longest overdue first, and new words before any scheduled one', () => {
    expect(dueWords(progress, review, NOW)).toEqual(['bird', 'dog', 'cat']);
  });

  it('skips known words even if a schedule is left over, and waiting words', () => {
    expect(dueWords(progress, review, NOW)).not.toContain('house');
    expect(dueWords(progress, review, NOW)).not.toContain('door');
    expect(dueWords(progress, review, NOW + 1)).toContain('door');
  });

  it('breaks ties alphabetically', () => {
    expect(dueWords({ b: 'learning', a: 'learning' }, {}, NOW)).toEqual(['a', 'b']);
  });

  it('counts the same words dueWords lists, without building the list', () => {
    const known = new Set(Object.keys(progress));
    expect(dueCount(progress, review, NOW, known)).toBe(3);
    expect(dueCount(progress, review, NOW, known)).toBe(dueWords(progress, review, NOW).length);
    expect(dueCount(progress, review, NOW + 1, known)).toBe(4);
    expect(dueCount({ b: 'learning', a: 'learning' }, {}, NOW, new Set(['a', 'b']))).toBe(2);
    expect(dueCount({}, {}, NOW, new Set())).toBe(0);
  });

  it('skips a learning word that is not in the pack', () => {
    const progress = { house: 'learning', gone: 'learning' } as const;
    expect(dueCount(progress, {}, NOW, new Set(['house']))).toBe(1);
    expect(dueCount(progress, {}, NOW, new Set(['house']))).toBe(
      dueWords(progress, {}, NOW).filter((word) => word === 'house').length,
    );
  });

  it('drops schedules of words that are not learning', () => {
    expect(pruneReview(review, progress)).toEqual({ dog: review.dog, door: review.door, cat: review.cat });
  });
});

describe('reading a stored schedule', () => {
  it('accepts a box from 1 to 5 and a finite due time', () => {
    expect(readSchedule({ box: 3, due: 10, extra: 1 })).toEqual({ box: 3, due: 10 });
  });

  it.each([null, 'x', [], {}, { box: 0, due: 1 }, { box: 6, due: 1 }, { box: 1.5, due: 1 }, { box: '2', due: 1 }, { box: 2, due: NaN }, { box: 2 }])('refuses %j', (value) => {
    expect(readSchedule(value)).toBeNull();
  });

  it('compares two sets of schedules', () => {
    expect(sameReview({ a: { box: 1, due: 2 } }, { a: { box: 1, due: 2 } })).toBe(true);
    expect(sameReview({ a: { box: 1, due: 2 } }, { a: { box: 2, due: 2 } })).toBe(false);
    expect(sameReview({ a: { box: 1, due: 2 } }, {})).toBe(false);
  });
});

describe('which side of a review card is shown first', () => {
  it('defaults to showing the target word, and only accepts produce as the other direction', () => {
    expect(readReviewDirection(undefined)).toBe('recognize');
    expect(readReviewDirection('recognize')).toBe('recognize');
    expect(readReviewDirection('produce')).toBe('produce');
    expect(readReviewDirection('other')).toBe('recognize');
    expect(readReviewDirection(1)).toBe('recognize');
  });
});

describe('the cards of a review sitting', () => {
  it('shows the target word and its language, and the reading for Japanese', () => {
    const [card] = reviewCards(PACKS['en-ja'], { book: 'learning' }, {}, undefined, NOW);
    expect(card).toMatchObject({ word: 'book', lang: 'ja' });
    expect(card?.reading).toBeTruthy();
  });

  it('follows the Spanish variety like a page does', () => {
    const word = [...PACKS['en-es'].entries.values()].find((entry) => entry.variants && entry.variants.es !== entry.variants.latam)!;
    const [card] = reviewCards(PACKS['en-es'], { [word.source]: 'learning' }, {}, 'latam', NOW);
    expect(card).toMatchObject({ word: word.source, target: word.variants!.latam, lang: 'es-419' });
  });

  it('leaves out a word the list no longer has', () => {
    expect(reviewCards(PACKS['en-es'], { notaword: 'learning' }, {}, undefined, NOW)).toEqual([]);
  });
});
