import { describe, expect, it } from 'vitest';
import { PACKS, type Entry, type LanguagePack } from '../src/lib/pack';
import { createPlanner, nextLevel, type Progress } from '../src/lib/swap';

const entries: Entry[] = [
  { source: 'house', target: 'casa', level: 1, partOfSpeech: 'noun' },
  { source: 'dog', target: 'perro', level: 1, partOfSpeech: 'noun' },
  { source: 'city', target: 'ciudad', level: 2, partOfSpeech: 'noun' },
  { source: 'mountain', target: 'montaña', level: 3, partOfSpeech: 'noun' },
  { source: 'song', target: 'canción', level: 1, partOfSpeech: 'noun' },
  { source: 'bus', target: 'autobús', level: 1, partOfSpeech: 'noun' },
  { source: 'month', target: 'mes', level: 1, partOfSpeech: 'noun' },
  { source: 'monday', target: 'lunes', level: 1, partOfSpeech: 'noun' },
  { source: 'country', target: 'país', level: 1, partOfSpeech: 'noun' },
  { source: 'run', target: 'correr', level: 1, partOfSpeech: 'verb' },
  { source: 'make', target: 'hacer', level: 1, partOfSpeech: 'verb' },
  { source: 'quick', target: 'rápido', level: 1, partOfSpeech: 'adjective' },
  { source: 'friend', target: 'amigo', level: 1, partOfSpeech: 'noun' },
];
const pack: LanguagePack = { ...PACKS['en-es'], entries: new Map(entries.map((e) => [e.source, e])) };

const pad = ' and'.repeat(10);
const swapped = (text: string, opts: { level?: 1 | 2 | 3; progress?: Progress; density?: 'low' | 'medium' | 'high' } = {}) =>
  createPlanner(pack, { level: 1, progress: {}, density: 'high', ...opts })(text).map((s) => s.shown);

describe('createPlanner', () => {
  it('swaps words at your level and leaves easier and harder words alone', () => {
    expect(swapped('the house in the city by the mountain', { level: 2 })).toEqual(['ciudad']);
  });

  it('never swaps a word you marked known', () => {
    expect(swapped('the dog barked', { progress: { dog: 'known' } })).toEqual([]);
  });

  it('keeps swapping words you are learning, whatever your level', () => {
    expect(swapped(`a dog${pad} a mountain`, { level: 3, progress: { dog: 'learning' } })).toEqual(['perro', 'montaña']);
  });

  it('keeps the capitalisation of the page', () => {
    expect(swapped('House prices. HOUSE')).toEqual(['Casa']);
    expect(swapped('HOUSE', {})).toEqual(['CASA']);
  });

  it('skips capitalised words mid-sentence, which are usually names', () => {
    expect(swapped('We met Dog yesterday')).toEqual([]);
  });

  it('spaces swaps out by the density gap, across texts', () => {
    const plan = createPlanner(pack, { level: 1, progress: {}, density: 'high' });
    const filler = ' word'.repeat(5);
    expect(plan(`dog${filler} dog`).map((s) => s.shown)).toEqual(['perro']);
    expect(plan(`${filler} dog`).map((s) => s.shown)).toEqual(['perro']);
  });

  it('stops at the page cap', () => {
    const plan = createPlanner(pack, { level: 1, progress: {}, density: 'low' });
    const text = Array.from({ length: 100 }, () => 'dog' + ' x'.repeat(40)).join(' ');
    expect(plan(text)).toHaveLength(15);
  });

  it('reports positions that slice back to the original word', () => {
    const text = 'My house is red';
    const [swap] = createPlanner(pack, { level: 1, progress: {}, density: 'high' })(text);
    expect(text.slice(swap!.start, swap!.end)).toBe('house');
  });

  it('works with the bundled English to Spanish pack', () => {
    const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
    expect(plan('my houses and songs').map((s) => s.shown)).toEqual(['casas']);
    expect(createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })('months').map((s) => s.shown)).toEqual(['meses']);
  });

  it('marks common generated nouns for regular plural fallback', () => {
    const nounSources = ['dad', 'car', 'job', 'family', 'room', 'door', 'business', 'teacher', 'apartment'];
    for (const source of nounSources) {
      expect(PACKS['en-es'].entries.get(source)?.partOfSpeech).toBe('noun');
    }

    const plural = (word: string) =>
      createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })(word).map((s) => s.shown);
    expect(plural('dads')).toEqual(['papás']);
    expect(plural('jobs')).toEqual(['trabajos']);
    expect(plural('teachers')).toEqual(['profesores']);
  });

  it('swaps regular plurals while keeping the singular entry for progress', () => {
    const [house] = createPlanner(pack, { level: 1, progress: {}, density: 'high' })('houses');
    const [city] = createPlanner(pack, { level: 2, progress: {}, density: 'high' })('cities');
    expect(house).toMatchObject({ original: 'houses', shown: 'casas', entry: entries[0], lang: 'es' });
    expect(city).toMatchObject({ original: 'cities', shown: 'ciudades', entry: entries[2], lang: 'es' });
  });

  it('keeps plural capitalisation and respects known singular marks', () => {
    expect(swapped('HOUSES')).toEqual(['CASAS']);
    expect(swapped('houses', { progress: { house: 'known' } })).toEqual([]);
  });

  it('handles -es words and removes Spanish written accents when needed', () => {
    expect(swapped('buses')).toEqual(['autobuses']);
    expect(swapped('songs')).toEqual(['canciones']);
    expect(swapped('friends')).toEqual(['amigos']);
  });

  it('handles Spanish nouns ending in s without changing invariable plurals', () => {
    expect(swapped('months')).toEqual(['meses']);
    expect(swapped('mondays')).toEqual(['lunes']);
    expect(swapped('countries')).toEqual(['países']);
  });

  it('leaves verbs, adjectives, and irregular plurals alone', () => {
    expect(swapped('runs makes quicks children mice')).toEqual([]);
  });
});

describe('nextLevel', () => {
  const marks = (known: number, learning: number): Progress => {
    const level2 = [...PACKS['en-es'].entries.values()].filter((e) => e.level === 2);
    return Object.fromEntries(
      level2.slice(0, known + learning).map((e, i) => [e.source, i < known ? 'known' : 'learning']),
    );
  };

  it('moves up once you know most of the words you marked at your level', () => {
    expect(nextLevel(2, PACKS['en-es'], marks(10, 2))).toBe(3);
  });

  it('stays put with too few marks or too many learning words', () => {
    expect(nextLevel(2, PACKS['en-es'], marks(9, 0))).toBe(2);
    expect(nextLevel(2, PACKS['en-es'], marks(10, 5))).toBe(2);
  });

  it('ignores marks on words from other levels', () => {
    expect(nextLevel(1, PACKS['en-es'], marks(20, 0))).toBe(1);
  });

  it('never goes past the top level', () => {
    expect(nextLevel(6, PACKS['en-es'], marks(20, 0))).toBe(6);
  });
});
