import { describe, expect, it } from 'vitest';
// @ts-expect-error scripts are untyped JS; vitest runs this file in Node
import { wordKnownInStorage } from '../scripts/screenshot-firefox.mjs';

describe('wordKnownInStorage', () => {
  const source = 'mountain';

  it('is false until both progress and activity record the word', () => {
    expect(wordKnownInStorage({}, source)).toBe(false);
    expect(wordKnownInStorage({ 'progress:en-es': { [source]: 'known' } }, source)).toBe(false);
    expect(wordKnownInStorage({
      'progress:en-es': { [source]: 'learning' },
      'activity:en-es': { days: { '2026-12-16': { known: [source] } } },
    }, source)).toBe(false);
  });

  it('is true when the current pack has the mark and a known day', () => {
    expect(wordKnownInStorage({
      'progress:en-es': { [source]: 'known' },
      'activity:en-es': { days: { '2026-12-16': { seen: [source], known: [source] } } },
    }, source)).toBe(true);
  });

  it('reads the pack from saved settings', () => {
    expect(wordKnownInStorage({
      settings: { pack: 'en-ja' },
      'progress:en-es': { [source]: 'known' },
      'activity:en-es': { days: { '2026-12-16': { known: [source] } } },
      'progress:en-ja': { [source]: 'known' },
      'activity:en-ja': { days: { '2026-12-16': { known: [source] } } },
    }, source)).toBe(true);
    expect(wordKnownInStorage({
      settings: { pack: 'en-ja' },
      'progress:en-es': { [source]: 'known' },
      'activity:en-es': { days: { '2026-12-16': { known: [source] } } },
    }, source)).toBe(false);
  });
});
