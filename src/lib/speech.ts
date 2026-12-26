/** A voice as `speechSynthesis.getVoices()` returns it. */
export interface VoiceLike {
  lang: string;
  name?: string;
  localService?: boolean;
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

function preferLocal<V extends VoiceLike>(voices: readonly V[]): V | undefined {
  return voices.find((voice) => voice.localService === true) ?? voices[0];
}

/**
 * Best local voice for a BCP 47 tag, or undefined if none share its language.
 * Voices explicitly marked remote (`localService === false`) are excluded so
 * speech never leaves the device.
 */
function matchVoice<V extends VoiceLike>(voices: readonly V[], lang: string): V | undefined {
  const want = tag(lang);
  const langPrimary = primary(lang);
  if (!langPrimary) return undefined;

  const matches = voices.filter(
    (voice) => voice.localService !== false && primary(voice.lang) === langPrimary,
  );
  if (matches.length === 0) return undefined;

  const exact = matches.filter((voice) => tag(voice.lang) === want);
  if (exact.length > 0) return preferLocal(exact);

  if (want === 'es-419') {
    const latam = matches.filter((voice) => {
      const code = region(voice.lang);
      return code !== undefined && LATAM.has(code);
    });
    if (latam.length > 0) return preferLocal(latam);
  }

  return preferLocal(matches);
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

/** The word to say: what is shown, its BCP 47 language, and the kana reading for Japanese. */
export interface Spoken {
  text: string;
  lang: string;
  reading?: string;
}

function engine(view: Window): SpeechSynthesis | undefined {
  try {
    const speech = view.speechSynthesis;
    if (speech && typeof speech.getVoices === 'function' && typeof speech.speak === 'function') return speech;
  } catch {
    // No engine, or the page blocked it. Callers hide their button.
  }
  return undefined;
}

function voicesOf(speech: SpeechSynthesis): SpeechSynthesisVoice[] {
  try {
    return [...speech.getVoices()];
  } catch {
    return [];
  }
}

const pendingWait = new WeakMap<Window, () => void>();

function dropWait(view: Window): void {
  pendingWait.get(view)?.();
  pendingWait.delete(view);
}

function listenVoices(speech: SpeechSynthesis, onChange: () => void): (() => void) | undefined {
  try {
    if (typeof speech.addEventListener === 'function') {
      speech.addEventListener('voiceschanged', onChange);
      return () => {
        try { speech.removeEventListener('voiceschanged', onChange); } catch { /* engine gone */ }
      };
    }
    const prev = speech.onvoiceschanged;
    speech.onvoiceschanged = onChange;
    return () => {
      if (speech.onvoiceschanged === onChange) speech.onvoiceschanged = prev;
    };
  } catch {
    return undefined;
  }
}

/** True when the browser has a voice for the word's language, so a speaker button is worth showing. */
export function canSpeak(view: Window, word: Spoken): boolean {
  const speech = engine(view);
  return speech !== undefined && pickSpeech(word, voicesOf(speech)) !== null;
}

/** Calls `onChange` when the browser's voice list loads or changes, so a hidden speaker button can appear. */
export function onVoicesChanged(view: Window, onChange: () => void): void {
  const speech = engine(view);
  if (!speech) return;
  try {
    speech.getVoices();
    if (typeof speech.addEventListener === 'function') speech.addEventListener('voiceschanged', onChange);
    else speech.onvoiceschanged = onChange;
  } catch {
    // getVoices can throw before the engine is ready; callers check again when they show a word.
  }
}

export function stopSpeech(view: Window): void {
  dropWait(view);
  try {
    engine(view)?.cancel();
  } catch {
    // Closing must not throw if the engine is missing or busy.
  }
}

function utter(view: Window, speech: SpeechSynthesis, word: Spoken): void {
  const plan = pickSpeech(word, voicesOf(speech));
  if (!plan) return;
  const Utterance = Reflect.get(view, 'SpeechSynthesisUtterance') as typeof SpeechSynthesisUtterance | undefined;
  if (typeof Utterance !== 'function') return;
  let uttered: SpeechSynthesisUtterance;
  try {
    uttered = new Utterance(plan.text);
  } catch {
    return;
  }
  uttered.lang = plan.lang;
  try {
    uttered.voice = plan.voice;
  } catch {
    // lang still selects a voice when the object is not assignable.
  }
  stopSpeech(view);
  try {
    speech.speak(uttered);
  } catch {
    // Stay quiet: a missing voice or a blocked speak() is not a page error.
  }
}

function waitForVoices(view: Window, speech: SpeechSynthesis, then: () => void): void {
  dropWait(view);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    dropWait(view);
    then();
  };
  const onChange = () => {
    if (voicesOf(speech).length > 0) finish();
  };
  const stop = listenVoices(speech, onChange);
  if (stop) pendingWait.set(view, stop);
  try { speech.getVoices(); } catch { /* getVoices can throw before the engine is ready */ }
  if (voicesOf(speech).length > 0) finish();
}

/** Says the word with the best voice for its language. Does nothing when there is none. */
export function speak(view: Window, word: Spoken): void {
  const speech = engine(view);
  if (!speech) return;
  dropWait(view);
  if (voicesOf(speech).length === 0) {
    waitForVoices(view, speech, () => utter(view, speech, word));
    return;
  }
  utter(view, speech, word);
}
