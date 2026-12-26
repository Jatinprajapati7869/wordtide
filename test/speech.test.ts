import { describe, expect, it } from 'vitest';
import { canSpeak, onVoicesChanged, pickSpeech, speak, stopSpeech } from '../src/lib/speech';

const es = { lang: 'es-ES', name: 'Spanish Spain' };
const mx = { lang: 'es-MX', name: 'Spanish Mexico' };
const ja = { lang: 'ja-JP', name: 'Japanese' };
const de = { lang: 'de-DE', name: 'German' };
const fr = { lang: 'fr-FR', name: 'French' };
const itVoice = { lang: 'it-IT', name: 'Italian' };
const en = { lang: 'en-US', name: 'English' };

describe('pickSpeech', () => {
  it('picks a Spanish voice for es and speaks the word', () => {
    const plan = pickSpeech({ text: 'casa', lang: 'es' }, [en, es, ja]);
    expect(plan).toEqual({ text: 'casa', lang: 'es', voice: es });
  });

  it('picks a Japanese, German, French or Italian voice for that pack', () => {
    expect(pickSpeech({ text: '時間', lang: 'ja', reading: 'じかん' }, [es, ja, de, fr])?.voice).toBe(ja);
    expect(pickSpeech({ text: 'Haus', lang: 'de' }, [es, ja, de, fr])).toEqual({ text: 'Haus', lang: 'de', voice: de });
    expect(pickSpeech({ text: 'maison', lang: 'fr' }, [es, ja, de, fr])).toEqual({ text: 'maison', lang: 'fr', voice: fr });
    expect(pickSpeech({ text: 'casa', lang: 'it' }, [es, ja, de, fr, itVoice])).toEqual({ text: 'casa', lang: 'it', voice: itVoice });
  });

  it('speaks the kana reading for Japanese when the word has one', () => {
    const plan = pickSpeech({ text: '時間', lang: 'ja', reading: 'じかん' }, [ja]);
    expect(plan).toEqual({ text: 'じかん', lang: 'ja', voice: ja });
  });

  it('speaks the Japanese word itself when there is no reading', () => {
    const plan = pickSpeech({ text: 'スピーカー', lang: 'ja' }, [ja]);
    expect(plan).toEqual({ text: 'スピーカー', lang: 'ja', voice: ja });
  });

  it('prefers an exact regional voice, and a Latin American voice for es-419', () => {
    expect(pickSpeech({ text: 'ordenador', lang: 'es-ES' }, [mx, es])?.voice).toBe(es);
    expect(pickSpeech({ text: 'computadora', lang: 'es-419' }, [es, mx])?.voice).toBe(mx);
    expect(pickSpeech({ text: 'casa', lang: 'es-419' }, [es])?.voice).toBe(es);
  });

  it('matches underscore tags the same as BCP-47 hyphens', () => {
    const underscore = { lang: 'es_ES', name: 'Spain underscore' };
    expect(pickSpeech({ text: 'casa', lang: 'es-ES' }, [mx, underscore])?.voice).toBe(underscore);
  });

  it('never returns a remote voice and falls back to a local voice in the same language', () => {
    const remoteEs = { lang: 'es-ES', name: 'Remote Spain', localService: false };
    const remoteMx = { lang: 'es-MX', name: 'Remote Mexico', localService: false };
    const localMx = { lang: 'es-MX', name: 'Local Mexico', localService: true };
    const localEs = { lang: 'es-ES', name: 'Local Spain', localService: true };
    expect(pickSpeech({ text: 'casa', lang: 'es-ES' }, [remoteEs, localMx])?.voice).toBe(localMx);
    expect(pickSpeech({ text: 'casa', lang: 'es-ES' }, [remoteEs, localEs])?.voice).toBe(localEs);
    expect(pickSpeech({ text: 'casa', lang: 'es' }, [remoteEs, localMx])?.voice).toBe(localMx);
    expect(pickSpeech({ text: 'casa', lang: 'es-419' }, [remoteEs, localMx])?.voice).toBe(localMx);
    expect(pickSpeech({ text: 'casa', lang: 'es-ES' }, [remoteEs])).toBeNull();
    expect(pickSpeech({ text: 'casa', lang: 'es' }, [remoteEs, remoteMx])).toBeNull();
  });

  it('returns null when no voice matches the language', () => {
    expect(pickSpeech({ text: 'casa', lang: 'es' }, [])).toBeNull();
    expect(pickSpeech({ text: 'casa', lang: 'es' }, [en, ja])).toBeNull();
    expect(pickSpeech({ text: 'Haus', lang: 'de' }, [fr])).toBeNull();
  });

  it('returns null when the word or language is missing', () => {
    expect(pickSpeech({ text: '', lang: 'es' }, [es])).toBeNull();
    expect(pickSpeech({ text: 'casa', lang: '' }, [es])).toBeNull();
  });
});

class FakeUtterance {
  lang = '';
  voice: { lang: string; name?: string; localService?: boolean } | null = null;
  constructor(readonly text: string) {}
}

function fakeSpeech(voices: Array<{ lang: string; name?: string; localService?: boolean }> = []) {
  const spoken: FakeUtterance[] = [];
  const cancelled: string[] = [];
  const listeners = new Map<string, Array<() => void>>();
  let current = [...voices];
  const speech = {
    getVoices: () => current,
    speak: (uttered: FakeUtterance) => { spoken.push(uttered); },
    cancel: () => { cancelled.push('cancel'); },
    addEventListener: (type: string, fn: () => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: () => void) => {
      listeners.set(type, (listeners.get(type) ?? []).filter((listener) => listener !== fn));
    },
  };
  const view = {
    speechSynthesis: speech,
    SpeechSynthesisUtterance: FakeUtterance,
  } as unknown as Window;
  return {
    view,
    speech,
    spoken,
    cancelled,
    listeners,
    setVoices(next: typeof current) { current = [...next]; },
    fire(type: string) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
  };
}

const casa = { text: 'casa', lang: 'es' };

describe('canSpeak', () => {
  it('is false when the engine is missing', () => {
    expect(canSpeak({} as Window, casa)).toBe(false);
  });

  it('is false when speechSynthesis exists with no voices, as on Firefox on Linux', () => {
    const { view } = fakeSpeech([]);
    expect(canSpeak(view, casa)).toBe(false);
  });

  it('is false when none of the loaded voices match the word', () => {
    const { view } = fakeSpeech([en, ja]);
    expect(canSpeak(view, casa)).toBe(false);
  });

  it('is false when only remote voices match the word language', () => {
    const remoteEs = { lang: 'es-ES', name: 'Remote Spain', localService: false };
    const { view } = fakeSpeech([en, remoteEs]);
    expect(canSpeak(view, casa)).toBe(false);
  });

  it('is true when a voice matches the word language', () => {
    const { view } = fakeSpeech([en, es]);
    expect(canSpeak(view, casa)).toBe(true);
  });
});

describe('speak', () => {
  it('says the word with the matched voice and cancels speech already in flight', () => {
    const { view, spoken, cancelled } = fakeSpeech([es]);
    speak(view, casa);
    expect(cancelled).toEqual(['cancel']);
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('casa');
    expect(spoken[0]!.lang).toBe('es');
    expect(spoken[0]!.voice).toEqual(es);
  });

  it('cancels the previous utterance before starting a new one', () => {
    const { view, spoken, cancelled } = fakeSpeech([es, ja]);
    speak(view, casa);
    speak(view, { text: '時間', lang: 'ja', reading: 'じかん' });
    expect(cancelled).toEqual(['cancel', 'cancel']);
    expect(spoken.map((part) => part.text)).toEqual(['casa', 'じかん']);
  });

  it('does nothing when there is an engine but never any voice', () => {
    const { view, spoken, cancelled, fire } = fakeSpeech([]);
    speak(view, casa);
    expect(spoken).toEqual([]);
    fire('voiceschanged');
    expect(spoken).toEqual([]);
    expect(cancelled).toEqual([]);
    expect(canSpeak(view, casa)).toBe(false);
  });

  it('waits for voiceschanged when the first getVoices is empty, then speaks', () => {
    const { view, spoken, setVoices, fire } = fakeSpeech([]);
    speak(view, casa);
    expect(spoken).toEqual([]);
    setVoices([es]);
    fire('voiceschanged');
    expect(spoken).toHaveLength(1);
    expect(spoken[0]!.text).toBe('casa');
    expect(spoken[0]!.voice).toEqual(es);
  });

  it('speaks the latest word if the list was still loading on the first click', () => {
    const { view, spoken, setVoices, fire } = fakeSpeech([]);
    speak(view, casa);
    speak(view, { text: 'perro', lang: 'es' });
    setVoices([es]);
    fire('voiceschanged');
    expect(spoken.map((part) => part.text)).toEqual(['perro']);
  });

  it('does not speak a waiting word after a later click once voices have already loaded', () => {
    const { view, spoken, setVoices, fire } = fakeSpeech([]);
    speak(view, casa);
    setVoices([es]);
    speak(view, { text: 'perro', lang: 'es' });
    fire('voiceschanged');
    expect(spoken.map((part) => part.text)).toEqual(['perro']);
  });

  it('does not speak after stopSpeech while voices are still loading', () => {
    const { view, spoken, setVoices, fire } = fakeSpeech([]);
    speak(view, casa);
    stopSpeech(view);
    setVoices([es]);
    fire('voiceschanged');
    expect(spoken).toEqual([]);
  });

  it('does nothing when the language has no matching voice', () => {
    const { view, spoken } = fakeSpeech([en]);
    speak(view, casa);
    expect(spoken).toEqual([]);
  });
});

describe('onVoicesChanged', () => {
  it('notifies when the voice list loads', () => {
    const { view, fire } = fakeSpeech([]);
    const seen: number[] = [];
    onVoicesChanged(view, () => { seen.push(1); });
    expect(seen).toEqual([]);
    fire('voiceschanged');
    expect(seen).toEqual([1]);
  });

  it('does nothing when there is no engine', () => {
    expect(() => onVoicesChanged({} as Window, () => {})).not.toThrow();
  });
});

describe('stopSpeech', () => {
  it('cancels in-flight speech and does not throw without an engine', () => {
    const { view, cancelled } = fakeSpeech([es]);
    stopSpeech(view);
    expect(cancelled).toEqual(['cancel']);
    expect(() => stopSpeech({} as Window)).not.toThrow();
  });
});
