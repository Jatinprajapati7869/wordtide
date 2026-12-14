import { describe, expect, it } from 'vitest';
// @ts-expect-error scripts are untyped JS; vitest runs this file in Node
import { ALLOWLIST, targetKey, unexpectedFindings } from '../scripts/axe-check.mjs';

describe('axe allowlist', () => {
  it('covers every page the browser check scans', () => {
    expect(Object.keys(ALLOWLIST).sort()).toEqual(['options', 'popup', 'review', 'welcome', 'word-card']);
  });

  it('joins shadow targets the way axe prints them', () => {
    expect(targetKey([['wordtide-card', 'button.known']])).toBe('wordtide-card >> button.known');
  });

  it('fails a new serious finding and ignores moderate ones', () => {
    const { unexpected, allowlisted } = unexpectedFindings('popup', [
      {
        id: 'color-contrast',
        help: 'Elements must meet minimum color contrast ratio thresholds',
        nodes: [
          { impact: 'serious', target: ['#pack'] },
          { impact: 'moderate', target: ['.week'] },
        ],
      },
    ]);
    expect(allowlisted).toBe(0);
    expect(unexpected).toEqual([
      {
        page: 'popup',
        id: 'color-contrast',
        impact: 'serious',
        target: '#pack',
        help: 'Elements must meet minimum color contrast ratio thresholds',
      },
    ]);
  });

  it('allows only the listed selector for a rule, so a new node still fails', () => {
    const allowlist = {
      popup: { 'color-contrast': ['#pack'] },
    };
    const { unexpected, allowlisted } = unexpectedFindings('popup', [
      {
        id: 'color-contrast',
        help: 'contrast',
        nodes: [
          { impact: 'serious', target: ['#pack'] },
          { impact: 'serious', target: ['#settings'] },
        ],
      },
    ], allowlist);
    expect(allowlisted).toBe(1);
    expect(unexpected.map((finding: { target: string }) => finding.target)).toEqual(['#settings']);
  });
});
