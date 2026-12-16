import { describe, expect, it } from 'vitest';
// @ts-expect-error the script is plain JS; vitest runs this file in Node
import { backgroundUsesDynamicImport, budgetViolations, formatSizeTable } from '../scripts/size-budget.mjs';

describe('backgroundUsesDynamicImport', () => {
  it('flags dynamic import, which Chrome service workers reject', () => {
    expect(backgroundUsesDynamicImport('import("/k/en-es.js")')).toBe(true);
    expect(backgroundUsesDynamicImport('import { watchBadge } from "@/lib/badge"')).toBe(false);
  });
});

describe('budgetViolations', () => {
  it('returns nothing when every entry is under its budget', () => {
    expect(
      budgetViolations(
        { content: { bytes: 100, gzipBytes: 40 } },
        { content: { bytes: 110, gzipBytes: 50 } },
      ),
    ).toEqual([]);
  });

  it('allows a size that matches the budget exactly', () => {
    expect(
      budgetViolations(
        { content: { bytes: 100, gzipBytes: 40 } },
        { content: { bytes: 100, gzipBytes: 40 } },
      ),
    ).toEqual([]);
  });

  it('reports a raw size that is over budget', () => {
    expect(
      budgetViolations(
        { content: { bytes: 101, gzipBytes: 40 } },
        { content: { bytes: 100, gzipBytes: 50 } },
      ),
    ).toEqual([{ id: 'content', metric: 'bytes', size: 101, budget: 100 }]);
  });

  it('reports a gzip size that is over budget', () => {
    expect(
      budgetViolations(
        { content: { bytes: 90, gzipBytes: 51 } },
        { content: { bytes: 100, gzipBytes: 50 } },
      ),
    ).toEqual([{ id: 'content', metric: 'gzipBytes', size: 51, budget: 50 }]);
  });

  it('reports both metrics when both are over', () => {
    expect(
      budgetViolations(
        { content: { bytes: 200, gzipBytes: 80 } },
        { content: { bytes: 100, gzipBytes: 50 } },
      ),
    ).toEqual([
      { id: 'content', metric: 'bytes', size: 200, budget: 100 },
      { id: 'content', metric: 'gzipBytes', size: 80, budget: 50 },
    ]);
  });

  it('reports a budgeted entry that was not measured', () => {
    expect(budgetViolations({}, { content: { bytes: 100, gzipBytes: 40 } })).toEqual([
      { id: 'content', metric: 'missing', size: 0, budget: 0 },
    ]);
  });

  it('ignores measured files that have no budget and keeps other entries', () => {
    expect(
      budgetViolations(
        {
          'chrome/content': { bytes: 50, gzipBytes: 20 },
          'chrome/popup': { bytes: 999, gzipBytes: 9 },
          extra: { bytes: 1_000_000, gzipBytes: 1_000_000 },
        },
        {
          'chrome/content': { bytes: 100, gzipBytes: 40 },
          'chrome/popup': { bytes: 10, gzipBytes: 10 },
        },
      ),
    ).toEqual([{ id: 'chrome/popup', metric: 'bytes', size: 999, budget: 10 }]);
  });
});

describe('formatSizeTable', () => {
  it('prints aligned columns and marks rows that are over budget', () => {
    const table = formatSizeTable([
      {
        browser: 'chrome',
        label: 'content script',
        bytes: 1715889,
        gzipBytes: 262184,
        budgetBytes: 1887478,
        budgetGzipBytes: 288403,
        status: 'ok',
      },
      {
        browser: 'firefox',
        label: 'word lists',
        bytes: 2_000_000,
        gzipBytes: 300_000,
        budgetBytes: 1_869_419,
        budgetGzipBytes: 281_376,
        status: 'OVER',
      },
    ]);
    const lines = table.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/browser\s+entry\s+bytes\s+gzip\s+budget\s+gzip budget\s+status/);
    expect(lines[2]).toContain('content script');
    expect(lines[2]).toContain('1,715,889');
    expect(lines[2]).toMatch(/\bok\b/);
    expect(lines[3]).toContain('word lists');
    expect(lines[3]).toContain('OVER');
  });
});
