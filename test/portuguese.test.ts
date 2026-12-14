import { beforeEach, describe, expect, it } from 'vitest';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { packLabel } from '../src/lib/i18n';
import { isVariant, LEVELS, PACKS, variantsFor, type Variant } from '../src/lib/pack';
import { pickSpeech } from '../src/lib/speech';
import { pluralizePortuguese } from '../src/lib/plurals';
import { createPlanner } from '../src/lib/swap';
import variantFile from '../scripts/en-pt-variants.json';

const pack = PACKS['en-pt'];
/** One Portuguese word with its accents. No article, space, hyphen or apostrophe. */
const PORTUGUESE_WORD = /^[a-zàáâãçéêíóôõúü]{2,}$/;
const plan = (text: string, variant?: Variant, progress = {}) =>
  createPlanner(pack, { level: 1, progress, density: 'high', variant })(text).map((s) => [s.shown, s.lang, s.entry.source]);

describe('en-pt word list', () => {
  it('has a unique, lowercase source word and a single Portuguese word for every entry', () => {
    const seen = new Set<string>();
    for (const entry of pack.entries.values()) {
      expect(entry.source).toBe(entry.source.toLowerCase());
      expect(entry.target).toMatch(PORTUGUESE_WORD);
      expect(entry.target).not.toBe(entry.source);
      expect(entry.reading).toBeUndefined();
      expect(LEVELS).toContain(entry.level);
      expect(seen.has(entry.source)).toBe(false);
      seen.add(entry.source);
    }
  });

  it('keeps a usable size at every level', () => {
    expect(pack.entries.size).toBeGreaterThanOrEqual(3500);
    for (const level of LEVELS) {
      const size = [...pack.entries.values()].filter((e) => e.level === level).length;
      expect(size).toBeGreaterThanOrEqual(300);
    }
  });

  it('leaves out names, slurs, adult words and false friends that subtitle frequency lists contain', () => {
    for (const word of ['john', 'faggot', 'cocksucker', 'penis', 'porn', 'cocaine', 'orgy', 'cuckold']) {
      expect(pack.entries.has(word), word).toBe(false);
    }
    // "ordinário" means vulgar, "legenda" a caption, "rancho" a camp: the English word is left out or fixed.
    expect(pack.entries.has('ordinary')).toBe(false);
    expect(pack.entries.get('legend')?.target).toBe('lenda');
    expect(pack.entries.has('ranch')).toBe(false);
  });

  it('leaves out words whose meaning depends on the sentence', () => {
    expect(plan('The staff will feel it. A nut fell in the spring.', undefined, { staff: 'learning', nut: 'learning' })).toEqual([]);
  });

  it.each([
    ['house', 'casa'],
    ['friend', 'amigo'],
    ['book', 'livro'],
    ['time', 'tempo'],
    ['big', 'grande'],
    ['dog', 'cachorro'],
    ['bus', 'ônibus'],
    ['train', 'trem'],
    ['team', 'equipe'],
    ['screen', 'tela'],
  ])('gives the Brazilian word for "%s": %s', (word, target) => {
    expect(pack.entries.get(word)?.target).toBe(target);
  });

  it('tags house as a noun and big as an adjective', () => {
    expect(pack.entries.get('house')?.partOfSpeech).toBe('noun');
    expect(pack.entries.get('big')?.partOfSpeech).toBe('adjective');
  });

  it('shows the bare word marked as Brazilian Portuguese, and keeps the English in the tooltip', () => {
    document.body.innerHTML = '<p>The house is big.</p>';
    const swaps = createPlanner(pack, { level: pack.entries.get('house')!.level, progress: {}, density: 'high' });
    for (const node of readableTextNodes(document.body)) applySwaps(node, swaps(node.data));
    const el = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
    expect(el.textContent).toBe('casa');
    expect(el.lang).toBe('pt-BR');
    expect(el.title).toBe('house');
  });

  it('forms regular Portuguese plurals and keeps known invariant forms', () => {
    const plan = (word: string, level: 1 | 2 | 4 = 1) =>
      createPlanner(pack, { level, progress: {}, density: 'high' })(word).map((item) => item.shown);
    expect(plan('houses')).toEqual(['casas']);
    expect(plan('places')).toEqual(['lugares']);
    expect(plan('noses', 2)).toEqual(['narizes']);
    expect(plan('pencils', 4)).toEqual(['lápis']);
    expect(pluralizePortuguese('homem')).toBe('homens');
  });

  it('skips uncertain forms and inflects the selected regional translation', () => {
    const plan = (variant: 'br' | 'pt') => createPlanner(pack, { level: 2, progress: {}, density: 'high', variant });
    expect(plan('br')('buses').map((item) => [item.shown, item.lang, item.entry.source]))
      .toEqual([['ônibus', 'pt-BR', 'bus']]);
    expect(plan('pt')('buses').map((item) => [item.shown, item.lang, item.entry.source]))
      .toEqual([['autocarros', 'pt-PT', 'bus']]);
    expect(createPlanner(pack, { level: 1, progress: {}, density: 'high' })('hearts')).toEqual([]);
    for (const word of ['papel', 'farol', 'azul', 'animal', 'mês', 'raiz', 'caráter']) {
      expect(pluralizePortuguese(word)).toBeNull();
    }
  });

  it('is named in the language picker', () => {
    expect(packLabel('en-pt')).toBe('English → Portuguese');
  });
});

describe('Brazil and Portugal', () => {
  const reviewed = Object.entries(variantFile).filter(([key]) => !key.startsWith('_')) as [string, { br: string; pt: string }][];

  it('offers only Brazil and Portugal, and Spanish only Spain and Latin America', () => {
    expect(variantsFor('en-pt')).toEqual(['br', 'pt']);
    expect(variantsFor('en-es')).toEqual(['es', 'latam']);
    expect(variantsFor('en-fr')).toEqual([]);
    expect(['br', 'pt', 'es', 'latam'].every(isVariant)).toBe(true);
    expect(isVariant('mx')).toBe(false);
  });

  it('has a reviewed Brazil and Portugal word on every variant, and the Brazilian one is the list word', () => {
    const withVariants = [...pack.entries.values()].filter((entry) => entry.variants);
    expect(withVariants.length).toBeGreaterThanOrEqual(30);
    expect(withVariants.length).toBe(reviewed.length);
    for (const entry of withVariants) {
      expect(Object.keys(entry.variants!).sort(), entry.source).toEqual(['br', 'pt']);
      expect(entry.variants!.br, entry.source).toBe(entry.target);
      expect(entry.variants!.pt, entry.source).toMatch(PORTUGUESE_WORD);
      expect(entry.variants!.pt, entry.source).not.toBe(entry.variants!.br);
    }
    for (const [word, spec] of reviewed) expect(pack.entries.get(word)?.variants, word).toEqual(spec);
  });

  it.each([
    ['bus', 'ônibus', 'autocarro'],
    ['train', 'trem', 'comboio'],
    ['juice', 'suco', 'sumo'],
    ['refrigerator', 'geladeira', 'frigorífico'],
    ['truck', 'caminhão', 'camião'],
    ['screen', 'tela', 'ecrã'],
  ])('swaps "%s" for the Brazil word, and for the Portugal word when asked', (word, brazil, portugal) => {
    const text = `a ${word}`;
    const level = pack.entries.get(word)!.level;
    const run = (variant?: Variant) => createPlanner(pack, { level, progress: {}, density: 'high', variant })(text).map((s) => [s.shown, s.lang]);
    expect(run()).toEqual([[brazil, 'pt-BR']]);
    expect(run('br')).toEqual([[brazil, 'pt-BR']]);
    expect(run('pt')).toEqual([[portugal, 'pt-PT']]);
  });

  it('tags a word without a regional form with the chosen country, and keeps the list word', () => {
    expect(plan('the house', 'pt')).toEqual([['casa', 'pt-PT', 'house']]);
    expect(plan('the house', 'br')).toEqual([['casa', 'pt-BR', 'house']]);
    expect(plan('the house')).toEqual([['casa', 'pt-BR', 'house']]);
  });

  it('ignores a Spanish variety on Portuguese, and a Portuguese one on Spanish', () => {
    expect(plan('the house', 'latam')).toEqual([['casa', 'pt-BR', 'house']]);
    const spanish = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high', variant: 'pt' })('the house');
    expect(spanish.map((s) => [s.shown, s.lang])).toEqual([['casa', 'es']]);
  });

  it('picks a Portuguese voice, a Brazilian one for pt-BR and a European one for pt-PT', () => {
    const br = { lang: 'pt-BR', name: 'Brazil' };
    const pt = { lang: 'pt-PT', name: 'Portugal' };
    expect(pickSpeech({ text: 'ônibus', lang: 'pt-BR' }, [pt, br])?.voice).toBe(br);
    expect(pickSpeech({ text: 'autocarro', lang: 'pt-PT' }, [br, pt])?.voice).toBe(pt);
    expect(pickSpeech({ text: 'casa', lang: 'pt-PT' }, [br])?.voice).toBe(br);
    expect(pickSpeech({ text: 'casa', lang: 'pt-BR' }, [{ lang: 'es-ES' }])).toBeNull();
  });
});
