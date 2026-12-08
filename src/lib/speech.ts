/** A voice as `speechSynthesis.getVoices()` returns it: we only need the language tag. */
export interface VoiceLike {
  lang: string;
  name?: string;
}

const LATAM = new Set([
  '419', 'mx', 'us', 'ar', 'co', 'cl', 'pe', 've', 'ec', 'gt', 'cu',
  'bo', 'do', 'hn', 'py', 'sv', 'ni', 'cr', 'pa', 'uy', 'pr',
]);

function tag(lang: string): string {
  return lang.trim().toLowerCase().replaceAll('_', '-');
}

function primary(lang: string): string {
  return tag(lang).split('-')[0] ?? '';
}

function region(lang: string): string | undefined {
  return tag(lang).split('-')[1];
}

/** Best installed voice for a BCP 47 tag, or undefined if none share its language. */
function matchVoice<V extends VoiceLike>(voices: readonly V[], lang: string): V | undefined {
  const want = tag(lang);
  const langPrimary = primary(lang);
  if (!langPrimary) return undefined;

  const matches = voices.filter((voice) => primary(voice.lang) === langPrimary);
  if (matches.length === 0) return undefined;

  const exact = matches.find((voice) => tag(voice.lang) === want);
  if (exact) return exact;

  if (want === 'es-419') {
    const latam = matches.find((voice) => {
      const code = region(voice.lang);
      return code !== undefined && LATAM.has(code);
    });
    if (latam) return latam;
  }

  return matches[0];
}

/**
 * What to speak for a swapped word, or null when the browser has no voice for its language.
 * Japanese speaks the kana `reading` when the pack has one, so kanji is not left to the voice.
 */
export function pickSpeech<V extends VoiceLike>(
  word: { text: string; lang: string; reading?: string },
  voices: readonly V[],
): { text: string; lang: string; voice: V } | null {
  const text = word.text.trim();
  const lang = word.lang.trim();
  if (!text || !lang) return null;
  const voice = matchVoice(voices, lang);
  if (!voice) return null;
  const spoken = primary(lang) === 'ja' && word.reading?.trim() ? word.reading.trim() : text;
  return { text: spoken, lang, voice };
}
