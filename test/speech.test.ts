import { describe, expect, it } from 'vitest';
import { pickSpeech } from '../src/lib/speech';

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
