import { describe, expect, it } from 'vitest';
import { PACKS, type Entry, type LanguagePack, type Variant } from '../src/lib/pack';
import { createPlanner, isSameAsEnglish, nextLevel, type Progress } from '../src/lib/swap';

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
  { source: 'garden', target: 'jardín', level: 1, partOfSpeech: 'noun' },
  { source: 'heart', target: 'corazón', level: 1, partOfSpeech: 'noun' },
  { source: 'tree', target: 'árbol', level: 1, partOfSpeech: 'noun' },
  { source: 'dollar', target: 'dólar', level: 1, partOfSpeech: 'noun' },
  { source: 'coffin', target: 'ataúd', level: 1, partOfSpeech: 'noun' },
];
const pack: LanguagePack = { ...PACKS['en-es'], entries: new Map(entries.map((e) => [e.source, e])) };

const pad = ' and'.repeat(10);
const swapped = (text: string, opts: { level?: 1 | 2 | 3; progress?: Progress; density?: 'low' | 'medium' | 'high'; variant?: Variant } = {}) =>
  createPlanner(pack, { level: 1, progress: {}, density: 'high', ...opts })(text).map((s) => s.shown);

describe('createPlanner', () => {
  const originals = (text: string) =>
    createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })(text).map((s) => s.original);

  it.each(['father-in-law', 'well-known', 'brother-in-law', 'house‐dog', 'dog‑house', 'a-house-b'])(
    'leaves every part of %s alone',
    (compound) => {
      expect(originals(compound)).toEqual([]);
    },
  );

  it('still swaps beside spaced hyphens, dashes and numeric ranges', () => {
    expect(originals('house - the')).toEqual(['house']);
    expect(originals('time—and')).toEqual(['time']);
    expect(originals('and–house')).toEqual(['house']);
    expect(originals('3-4 houses')).toEqual(['houses']);
  });

  it('counts compound parts towards the gap between swaps', () => {
    expect(originals('house father-in-law father-in-law father-in-law house')).toEqual(['house', 'house']);
  });

  it('leaves words inside URLs, email addresses and file paths alone', () => {
    for (const text of [
      'See www.house.com/dog-park today',
      'Visit https://house.example.com/dog',
      'Email maria.garden@example.com now',
      'Open C:\\Users\\friend\\photos',
      'Open /home/friend/house.md',
    ]) {
      expect(swapped(text)).toEqual([]);
    }
  });

  it('still swaps words beside an address, slashed words and dotted text', () => {
    expect(swapped('See www.house.com dog')).toEqual(['perro']);
    expect(swapped('friend www.house.com')).toEqual(['amigo']);
    expect(swapped('house/garden')).toEqual(['casa']);
    expect(swapped('the house.Dog')).toEqual(['casa']);
  });

  it('leaves wrapped URLs and file paths alone', () => {
    expect(swapped('(see https://example.com/house)')).toEqual([]);
    expect(swapped('open "src/lib/house.ts"')).toEqual([]);
    expect(swapped("[house](https://example.com)")).toEqual([]);
    expect(swapped('<https://example.com/house>')).toEqual([]);
  });

  it('does not spend the page cap on skipped address words', () => {
    const plan = createPlanner(pack, { level: 1, progress: {}, density: 'low' });
    expect(plan('www.house.com '.repeat(20) + 'dog').map((s) => s.original)).toEqual(['dog']);
  });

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


  it('takes a capitalised word at the start of the text as a sentence start only when asked to', () => {
    // A planner keeps its gap and cap, so each case gets its own.
    const plan = (text: string, atBlockStart?: boolean) =>
      createPlanner(pack, { level: 1, progress: {}, density: 'high' })(text, atBlockStart === undefined ? undefined : { atBlockStart }).map((s) => s.shown);
    expect(plan('House prices')).toEqual(['Casa']);
    expect(plan('House prices', true)).toEqual(['Casa']);
    expect(plan('House prices', false)).toEqual([]);
    // A capitalised word after a full stop is a sentence start either way, and a lowercase word is swapped as it was.
    expect(plan('. Dog', false)).toEqual(['Perro']);
    expect(plan('the house', false)).toEqual(['casa']);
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

  it('handles -es words and removes Spanish written accents only when needed', () => {
    expect(swapped('buses')).toEqual(['autobuses']);
    expect(swapped('songs')).toEqual(['canciones']);
    expect(swapped('hearts')).toEqual(['corazones']);
    expect(swapped('trees')).toEqual(['árboles']);
    expect(swapped('dollars')).toEqual(['dólares']);
    expect(swapped('coffins')).toEqual(['ataúdes']);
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

  it('uses the Spain or Latin America word when a variety is chosen, and the listed word when it is not', () => {
    const regional: Entry = {
      source: 'computer',
      target: 'computadora',
      level: 1,
      partOfSpeech: 'noun',
      variants: { es: 'ordenador', latam: 'computadora' },
    };
    const regionalPack: LanguagePack = { ...pack, entries: new Map([['computer', regional], ['house', entries[0]!]]) };
    const plan = (variant?: Variant) => createPlanner(regionalPack, { level: 1, progress: {}, density: 'high', variant });
    expect(plan()('the computer').map((s) => [s.shown, s.lang, s.entry.source])).toEqual([['computadora', 'es', 'computer']]);
    expect(plan('es')('the computer').map((s) => [s.shown, s.lang, s.entry.source])).toEqual([['ordenador', 'es-ES', 'computer']]);
    expect(plan('latam')('the computer').map((s) => [s.shown, s.lang, s.entry.source])).toEqual([['computadora', 'es-419', 'computer']]);
    expect(plan('es')('the house').map((s) => [s.shown, s.lang])).toEqual([['casa', 'es-ES']]);
    expect(plan('latam')('the house').map((s) => s.shown)).toEqual(['casa']);
    const noun = { ...regional, partOfSpeech: 'noun' as const };
    const pluralPack: LanguagePack = { ...pack, entries: new Map([[noun.source, noun]]) };
    const plural = (variant?: Variant) =>
      createPlanner(pluralPack, { level: 1, progress: {}, density: 'high', variant })('computers').map((s) => [s.shown, s.lang, s.entry.source]);
    expect(plural('es')).toEqual([['ordenadores', 'es-ES', 'computer']]);
    expect(plural('latam')).toEqual([['computadoras', 'es-419', 'computer']]);
  });

  it('does not apply Spanish plural rules to the other languages', () => {
    expect(createPlanner(PACKS['en-fr'], { level: 1, progress: {}, density: 'high' })('houses')).toEqual([]);
    expect(createPlanner(PACKS['en-de'], { level: 1, progress: {}, density: 'high' })('houses')).toEqual([]);
    expect(createPlanner(PACKS['en-ja'], { level: 1, progress: {}, density: 'high' })('houses')).toEqual([]);
  });

  it('keeps a mark on the English word when the variety changes', () => {
    const regional: Entry = { source: 'computer', target: 'computadora', level: 1, partOfSpeech: 'noun', variants: { es: 'ordenador', latam: 'computadora' } };
    const regionalPack: LanguagePack = { ...pack, entries: new Map([[regional.source, regional]]) };
    for (const variant of ['es', 'latam'] as const) {
      const known = createPlanner(regionalPack, { level: 1, progress: { computer: 'known' }, density: 'high', variant })('computer');
      expect(known).toEqual([]);
      const learning = createPlanner(regionalPack, { level: 1, progress: { computer: 'learning' }, density: 'high', variant })('computer');
      expect(learning.map((s) => s.entry.source)).toEqual(['computer']);
    }
  });

  it('ignores a Spanish variety on another language', () => {
    const entry: Entry = { source: 'computer', target: 'コンピューター', level: 1, partOfSpeech: 'noun', variants: { es: 'ordenador', latam: 'computadora' } };
    const japanese: LanguagePack = { ...PACKS['en-ja'], entries: new Map([[entry.source, entry]]) };
    const [swap] = createPlanner(japanese, { level: 1, progress: {}, density: 'high', variant: 'es' })('computer');
    expect(swap?.shown).toBe('コンピューター');
    expect(swap?.lang).toBe('ja');
    expect(swap?.entry.source).toBe('computer');
  });

  it('swaps the bundled computer to the reviewed regional word', () => {
    const plan = (variant?: Variant) =>
      createPlanner(PACKS['en-es'], { level: 1, progress: { computer: 'learning' }, density: 'high', variant })('computer');
    expect(plan().map((s) => [s.shown, s.lang, s.entry.source])).toEqual([['computadora', 'es', 'computer']]);
    expect(plan('es').map((s) => [s.shown, s.lang])).toEqual([['ordenador', 'es-ES']]);
    expect(plan('latam').map((s) => [s.shown, s.lang])).toEqual([['computadora', 'es-419']]);
  });

  it('treats curly-apostrophe possessives the same as straight-apostrophe ones', () => {
    const straight = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })("I met my friend's mother.");
    const curly = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })('I met my friend\u2019s mother.');
    const modifier = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })('I met my friend\u02BCs mother.');
    expect(straight.map((s) => s.original)).toEqual(curly.map((s) => s.original));
    expect(curly.map((s) => s.original)).not.toContain('friend');
    expect(modifier.map((s) => s.original)).not.toContain('friend');

    const paddedPlan = (text: string) =>
      createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' })(text).map((s) => s.shown);
    expect(paddedPlan("we don't")).toEqual(paddedPlan('we don\u2019t'));

    const quoted = createPlanner(pack, { level: 1, progress: {}, density: 'high' })('say \u2018friend\u2019');
    expect(quoted.map((s) => s.shown)).toEqual(['amigo']);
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

describe('skipSameAsEnglish', () => {
  const cognatePack: LanguagePack = {
    id: 'en-de',
    label: 'English → German',
    targetLang: 'de',
    wordPattern: /\b[A-Za-z]+\b/g,
    entries: new Map<string, Entry>([
      ['problem', { source: 'problem', target: 'Problem', level: 1, partOfSpeech: 'noun' }],
      ['different', { source: 'different', target: 'différent', level: 1, partOfSpeech: 'adjective' }],
      ['house', { source: 'house', target: 'Haus', level: 1, partOfSpeech: 'noun' }],
    ]),
  };

  it('folds case and accents when comparing English and target spellings', () => {
    expect(isSameAsEnglish('problem', 'Problem')).toBe(true);
    expect(isSameAsEnglish('different', 'différent')).toBe(true);
    expect(isSameAsEnglish('house', 'Haus')).toBe(false);
  });

  it('keeps swapping English-looking words by default, and skips them when skipSameAsEnglish is enabled', () => {
    const text = 'problem and different and house';
    const defaultSwaps = createPlanner(cognatePack, { level: 1, progress: {}, density: 'high' })(text);
    expect(defaultSwaps.map((s) => s.entry.source)).toEqual(['problem']);

    const skippedSwaps = createPlanner(cognatePack, { level: 1, progress: {}, density: 'high', skipSameAsEnglish: true })(text);
    expect(skippedSwaps.map((s) => s.entry.source)).toEqual(['house']);
  });
});
