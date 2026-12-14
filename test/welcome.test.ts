import { describe, expect, it } from 'vitest';
import { DEMO_TEXT } from '../src/entrypoints/welcome/demo';
import { LEVELS, PACKS, type PackId } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

describe('welcome page demo', () => {
  // The two levels the welcome page offers. If a pack change empties the demo, a new user would see a plain paragraph.
  it.each((Object.keys(PACKS) as PackId[]).flatMap((id) => [1, 3].map((level) => [id, level] as const)))(
    'swaps at least three words in %s at level %i',
    (id, level) => {
      expect(LEVELS).toContain(level);
      const swaps = createPlanner(PACKS[id], { level: level as 1 | 3, progress: {}, density: 'high' })(DEMO_TEXT);
      expect(swaps.length).toBeGreaterThanOrEqual(3);
    },
  );
});
