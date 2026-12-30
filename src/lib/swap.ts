import type { Entry, LanguagePack, Level, Variant } from './pack';
import { variantsFor } from './pack-ids';

export type WordState = 'learning' | 'known';
/** Per-pack word marks, keyed by `Entry.source`. */
export type Progress = Readonly<Record<string, WordState>>;
export type Density = 'low' | 'medium' | 'high';

/** Words that pass between two swaps, and the most swaps on one page. */
export const DENSITY: Record<Density, { gap: number; max: number }> = {
  low: { gap: 40, max: 15 },
  medium: { gap: 20, max: 30 },
  high: { gap: 10, max: 60 },
};

export interface Swap {
  start: number;
  end: number;
  /** The text that was on the page. */
  original: string;
  /** The text shown instead, with the original's capitalisation. */
  shown: string;
  entry: Entry;
  /** Marked as learning, so the page can show it differently. */
  learning: boolean;
  /** Language of `shown`. */
  lang: string;
}

/** At your level, or marked as learning. Easier words are assumed known, harder ones wait. */
export function isEligible(entry: Entry, level: Level, progress: Progress): boolean {
  const state = progress[entry.source];
  if (state === 'known') return false;
  return state === 'learning' || entry.level === level;
}

const REGION_LANG: Record<Variant, string> = { es: 'es-ES', latam: 'es-419', br: 'pt-BR', pt: 'pt-PT' };

/** The word to show, and the BCP 47 tag for it. A variety only applies to the pack it belongs to; other packs ignore it. */
export function regionalForm(pack: LanguagePack, entry: Entry, variant: Variant | undefined): { target: string; lang: string } {
  if (variant === undefined || !variantsFor(pack.id).includes(variant)) return { target: entry.target, lang: pack.targetLang };
  return { target: entry.variants?.[variant] ?? entry.target, lang: REGION_LANG[variant] };
}

/**
 * How a call to the planner's `plan` reads its text. `atBlockStart` says a readable block
 * starts here, so the first word can begin a sentence; the default keeps the old reading,
 * where the beginning of the text is a sentence start. Frames and shadow trees are their own block.
 */
export interface PlanContext {
  atBlockStart?: boolean;
}

/** True when `target` is spelled the same as `source` once capitals and accents are ignored. */
export function isSameAsEnglish(source: string, target: string): boolean {
  const fold = (value: string) => value.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
  return fold(source) === fold(target);
}

/**
 * Returns a function that finds the swaps in each text it is given, in page order.
 * It keeps the spacing and the page cap across calls, so call it once per page.
 */
export function createPlanner(
  pack: LanguagePack,
  options: { level: Level; progress: Progress; density: Density; variant?: Variant; skipSameAsEnglish?: boolean },
): (text: string, context?: PlanContext) => Swap[] {
  const { gap, max } = DENSITY[options.density];
  let sinceLast = gap;
  let used = 0;

  return (text, context) => {
    const swaps: Swap[] = [];
    for (const match of text.matchAll(pack.wordPattern)) {
      sinceLast++;
      if (used >= max || sinceLast < gap) continue;
      const word = match[0];
      const start = match.index;
      // Count each part towards the gap, but never translate just part of a compound.
      const end = start + word.length;
      if (/\p{L}[-\u2010\u2011]$/u.test(text.slice(Math.max(0, start - 3), start)) ||
          /^[-\u2010\u2011]\p{L}/u.test(text.slice(end, end + 3))) continue;
      if (inAddress(text, start, end)) continue;
      const resolved = resolveEntry(pack, word);
      const entry = resolved?.entry;
      if (!entry || !isEligible(entry, options.level, options.progress)) continue;
      const form = regionalForm(pack, entry, options.variant);
      const target = resolved.plural ? pluralizeSpanish(form.target) : form.target;
      if (options.skipSameAsEnglish && isSameAsEnglish(entry.source, target)) continue;
      const shown = matchCase(word, target, isSentenceStart(text, start, context?.atBlockStart ?? true));
      if (shown === null) continue;
      const learning = options.progress[entry.source] === 'learning';
      swaps.push({ start, end: start + word.length, original: word, shown, entry, learning, lang: form.lang });
      sinceLast = 0;
      used++;
    }
    return swaps;
  };
}

/** Prefer an exact dictionary entry, then try safe regular noun plural forms. */
function resolveEntry(
  pack: LanguagePack,
  word: string,
): { entry: Entry; plural: boolean } | undefined {
  const lower = word.toLowerCase();
  const exact = pack.entries.get(lower);
  if (exact) return { entry: exact, plural: false };
  if (pack.targetLang !== 'es') return undefined;

  const singulars: string[] = [];
  if (lower.endsWith('ies') && lower.length > 3) singulars.push(`${lower.slice(0, -3)}y`);
  if (/(?:s|x|z|ch|sh)es$/.test(lower)) singulars.push(lower.slice(0, -2));
  if (lower.endsWith('s') && lower.length > 1) singulars.push(lower.slice(0, -1));

  for (const singular of new Set(singulars)) {
    const entry = pack.entries.get(singular);
    if (entry?.partOfSpeech === 'noun') return { entry, plural: true };
  }
  return undefined;
}

const ACCENTS: Record<string, string> = {
  á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u',
  Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U',
};

function removeWrittenAccents(word: string): string {
  return word.replace(/[áéíóúÁÉÍÓÚ]/g, (letter) => ACCENTS[letter]!);
}

/** Inflect a Spanish noun using conservative regular plural rules. */
function pluralizeSpanish(word: string): string {
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/[aeiouáéíóú]$/i.test(word)) return `${word}s`;
  if (/[áéóú]s$/i.test(word) || /[áéíóú]n$/i.test(word)) return `${removeWrittenAccents(word)}es`;
  // Final-stressed -ís nouns retain the accent when -es is added (país → países).
  if (/ís$/i.test(word)) return `${word}es`;
  if (/[sx]$/i.test(word)) {
    // Monosyllables take -es (mes → meses); multi-syllable words such as lunes/crisis are invariant.
    const vowelCount = (word.match(/[aeiouáéíóúü]/gi) ?? []).length;
    return vowelCount === 1 ? `${word}es` : word;
  }
  return `${word}es`;
}

// Matches inside a whitespace-delimited address (URL, email or file path) are left as written.
// Slashed words such as `house/garden` stay ordinary text.
function inAddress(text: string, start: number, end: number): boolean {
  let left = start;
  let right = end;
  while (left > 0 && !/\s/.test(text[left - 1]!)) left--;
  while (right < text.length && !/\s/.test(text[right]!)) right++;
  const token = text.slice(left, right).replace(/^[([{<"'“‘]+/, '').replace(/[)\]}>"'”’.,;:!?]+$/, '');
  return token.includes('@') || token.includes('://') || /^[\w.-]+(?:\/[\w.-]+)+\.[a-z0-9]+$/i.test(token)
    || /^(?:[a-z][a-z0-9+.-]*:\/\/|\/|\.{1,2}\/|~\/|[a-z]:[\\/]|\\\\)/i.test(token)
    || /^www\./i.test(token);
}

/**
 * True when a capitalised word here may start a sentence. The first word of a text node only
 * counts when the node begins a block: plan numbers run from the start of the text they are
 * given, so a word in the middle of a sentence in the middle of a paragraph must not look like one.
 */
function isSentenceStart(text: string, index: number, atBlockStart = true): boolean {
  const before = text.slice(0, index).trimEnd();
  if (before === '') return atBlockStart;
  return /[.!?:"“(]$/.test(before);
}

/** Null when the word looks like a name: capitalised in the middle of a sentence. */
function matchCase(word: string, target: string, sentenceStart: boolean): string | null {
  if (word === word.toLowerCase()) return target;
  if (word.length > 1 && word === word.toUpperCase()) return target.toUpperCase();
  const titled = word[0] === word[0]?.toUpperCase() && word.slice(1) === word.slice(1).toLowerCase();
  if (titled && sentenceStart) return target[0]!.toUpperCase() + target.slice(1);
  return null;
}

/** Marked words at a level before it can move up, and the share of them that must be known. */
const LEVEL_UP = { minKnown: 10, knownShare: 0.8 };

/**
 * The level after a mark. Moves up one when most of the words you marked at
 * your level are ones you know. Never moves down on its own: learning words
 * keep showing at any level, and the popup can lower it.
 */
export function nextLevel(level: Level, pack: LanguagePack, progress: Progress): Level {
  if (level === 6) return level;
  let known = 0;
  let learning = 0;
  for (const [source, state] of Object.entries(progress)) {
    if (pack.entries.get(source)?.level !== level) continue;
    if (state === 'known') known++;
    else learning++;
  }
  const ready = known >= LEVEL_UP.minKnown && known >= LEVEL_UP.knownShare * (known + learning);
  return ready ? ((level + 1) as Level) : level;
}
