import { describe, expect, it } from 'vitest';
// @ts-expect-error scripts are untyped JS; vitest runs this file in Node
import { wordKnownInStorage } from '../scripts/screenshot-firefox.mjs';

describe('wordKnownInStorage', () => {
  const source = 'mountain';
  const today = '2026-12-16';
  const stored = (days: Record<string, { known?: string[]; seen?: string[] }>, extra: Record<string, unknown> = {}) => ({
    'progress:en-es': { [source]: 'known' },
    'activity:en-es': { days },
    ...extra,
  });

  it('is false until both progress and today\'s activity record the word', () => {
    expect(wordKnownInStorage({}, source, today)).toBe(false);
    expect(wordKnownInStorage({ 'progress:en-es': { [source]: 'known' } }, source, today)).toBe(false);
    expect(wordKnownInStorage({
      'progress:en-es': { [source]: 'learning' },
      'activity:en-es': { days: { [today]: { known: [source] } } },
    }, source, today)).toBe(false);
  });

  it('is true when the current pack has the mark and today is a known day', () => {
    expect(wordKnownInStorage(stored({ [today]: { seen: [source], known: [source] } }), source, today)).toBe(true);
  });

  it('ignores a known mark from an older day until today is written', () => {
    expect(wordKnownInStorage(stored({ '2026-12-15': { known: [source] } }), source, today)).toBe(false);
    expect(wordKnownInStorage(stored({
      '2026-12-15': { known: [source] },
      [today]: { known: [source] },
    }), source, today)).toBe(true);
  });

  it('reads the pack from saved settings', () => {
    expect(wordKnownInStorage({
      settings: { pack: 'en-ja' },
      'progress:en-es': { [source]: 'known' },
      'activity:en-es': { days: { [today]: { known: [source] } } },
      'progress:en-ja': { [source]: 'known' },
      'activity:en-ja': { days: { [today]: { known: [source] } } },
    }, source, today)).toBe(true);
    expect(wordKnownInStorage({
      settings: { pack: 'en-ja' },
      'progress:en-es': { [source]: 'known' },
      'activity:en-es': { days: { [today]: { known: [source] } } },
    }, source, today)).toBe(false);
  });
});
