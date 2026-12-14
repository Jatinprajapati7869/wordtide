const ACCENTS: Record<string, string> = {
  á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u',
  Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U',
};

function removeWrittenAccents(word: string): string {
  return word.replace(/[áéíóúÁÉÍÓÚ]/g, (letter) => ACCENTS[letter]!);
}

/** Inflect a Spanish noun using conservative regular plural rules. */
export function pluralizeSpanish(word: string): string {
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/[aeiouáéíóú]$/i.test(word)) return `${word}s`;
  if (/[áéóú]s$/i.test(word)) return `${removeWrittenAccents(word)}es`;
  // Final-stressed -ís nouns retain the accent when -es is added (país → países).
  if (/ís$/i.test(word)) return `${word}es`;
  if (/[sx]$/i.test(word)) {
    // Monosyllables take -es (mes → meses); multi-syllable words such as lunes/crisis are invariant.
    const vowelCount = (word.match(/[aeiouáéíóúü]/gi) ?? []).length;
    return vowelCount === 1 ? `${word}es` : word;
  }
  return `${removeWrittenAccents(word)}es`;
}

/** Use only the predictable French forms; an unknown one stays in English. */
export function pluralizeFrench(word: string): string | null {
  if (!/^\p{L}+$/u.test(word) ||
      /(?:al|ail|au|eu|ou)$/i.test(word) ||
      /^(?:madame|mademoiselle|monsieur|ciel|œil|oeil|aïeul)$/i.test(word)) return null;
  return /[sxz]$/i.test(word) ? word : `${word}s`;
}

// Some nouns in -s are invariant, but others (mês → meses) are not.
const PORTUGUESE_INVARIABLE = new Set(['lápis', 'ônibus', 'pires', 'tênis', 'ténis', 'vírus']);

export function pluralizePortuguese(word: string): string | null {
  if (!/^\p{L}+$/u.test(word)) return null;
  if (PORTUGUESE_INVARIABLE.has(word.toLowerCase())) return word;
  if (/ão$/i.test(word)) return null;
  if (/[aeiouáàâãéêíóôõúü]$/i.test(word)) return `${word}s`;
  if (/m$/i.test(word)) return `${word.slice(0, -1)}ns`;
  // Some -r/-z plurals change written stress: raiz → raízes, caráter → caracteres.
  if (/[rz]$/i.test(word) && !/[áàâãéêíóôõúü]|[au]iz$/i.test(word)) return `${word}es`;
  return null;
}
