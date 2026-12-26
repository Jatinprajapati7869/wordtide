import { describe, expect, it } from 'vitest';
import { hasReadings, PACKS } from '../src/lib/pack';
import { pickSpeech } from '../src/lib/speech';

describe('en-zh word list', () => {
  const zh = PACKS['en-zh'];

  it('loads Mandarin entries with pinyin readings and zh-CN targetLang', () => {
    expect(zh.targetLang).toBe('zh-CN');
    expect(zh.entries.size).toBeGreaterThan(2000);
    expect(hasReadings(zh)).toBe(true);
    for (const entry of zh.entries.values()) {
      expect(entry.reading).toBeTruthy();
      expect(entry.target).toMatch(/^[\u4e00-\u9fff]+$/);
    }
  });

  it('speaks the Chinese characters with a zh-CN voice rather than pinyin', () => {
    const picked = pickSpeech(
      { text: '时候', lang: 'zh-CN', reading: 'shí hou' },
      [{ lang: 'zh-CN', name: 'Tingting', localService: true }],
    );
    expect(picked?.text).toBe('时候');
    expect(picked?.lang).toBe('zh-CN');
  });
});
