// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { PACK_IDS } from '../src/lib/pack-ids';
import { applyI18n, packLabel, t } from '../src/lib/i18n';
import en from '../public/_locales/en/messages.json';

const catalog = en as Record<string, { message: string; description?: string; placeholders?: Record<string, { content: string }> }>;

afterEach(() => {
  delete (globalThis as { browser?: unknown }).browser;
  delete (globalThis as { chrome?: unknown }).chrome;
});

describe('t()', () => {
  it('returns the English message for a known key', () => {
    expect(t('cardKnown')).toBe('I know it');
    expect(t('cardLearning')).toBe('Still learning');
  });

  it('substitutes named placeholders from $1, $2, …', () => {
    expect(t('cardPronounce', 'casa')).toBe('Pronounce casa');
    expect(t('siteNowOff', 'example.com')).toBe('wordtide is off at example.com.');
    expect(t('importConfirm', '12')).toBe('Replace your settings and word marks with this backup (12 marked words)?');
    expect(t('importMergeConfirm', '12')).toBe('Add 12 marked words from this backup to the ones already here? Your settings stay as they are.');
    expect(t('importMergeDone', '12')).toBe('Added 12 marked words from the file.');
  });

  it('returns the key when the catalog has no such message', () => {
    expect(t('notARealKey')).toBe('notARealKey');
  });

  it('prefers browser.i18n.getMessage when it returns a non-empty string', () => {
    Object.defineProperty(globalThis, 'browser', {
      configurable: true,
      value: { i18n: { getMessage: () => 'Lo sé' } },
    });
    expect(t('cardKnown')).toBe('Lo sé');
  });

  it('falls back to English when getMessage is missing or empty', () => {
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: { i18n: { getMessage: () => '' } },
    });
    expect(t('cardKnown')).toBe('I know it');
  });
});

describe('applyI18n()', () => {
  it('fills data-i18n text and the placeholder, title and aria-label attributes', () => {
    document.body.innerHTML = `
      <span data-i18n="learn">xx</span>
      <input data-i18n-placeholder="optionsSitePlaceholder" placeholder="yy" />
      <button data-i18n-title="optionsExport" data-i18n-aria-label="cardPronounceBare" title="yy">z</button>
    `;
    applyI18n(document.body);
    expect(document.querySelector('span')!.textContent).toBe('Learn');
    expect(document.querySelector('input')!.getAttribute('placeholder')).toBe('example.com');
    expect(document.querySelector('button')!.getAttribute('title')).toBe('Export my data');
    expect(document.querySelector('button')!.getAttribute('aria-label')).toBe('Pronounce');
  });

  it('fills data-i18n-html without touching neighbouring nodes', () => {
    document.body.innerHTML = `<p data-i18n-html="welcomeHeadlineHtml">old</p><p id="keep">stay</p>`;
    applyI18n(document.body);
    expect(document.querySelector('p')!.innerHTML).toBe('Read what you already <em>read.</em>');
    expect(document.getElementById('keep')!.textContent).toBe('stay');
  });
});

describe('packLabel()', () => {
  it('returns the catalog label for every bundled pack', () => {
    expect(packLabel('en-es')).toBe('English → Spanish');
    expect(packLabel('en-fr')).toBe('English → French');
    expect(packLabel('en-ja')).toBe('English → Japanese');
    expect(packLabel('en-de')).toBe('English → German');
    expect(packLabel('en-it')).toBe('English → Italian');
    expect(packLabel('en-pt')).toBe('English → Portuguese');
  });
});

describe('English catalog', () => {
  it('uses only WebExtension key names and names every placeholder', () => {
    for (const [key, entry] of Object.entries(catalog)) {
      expect(key, key).toMatch(/^[A-Za-z0-9_]+$/);
      expect(entry.message, key).toEqual(expect.any(String));
      expect(entry.message.length, key).toBeGreaterThan(0);
      expect(entry.description, key).toEqual(expect.any(String));
      const named = [...entry.message.matchAll(/\$([A-Z][A-Z0-9_]*)\$/g)].map((m) => m[1]!.toLowerCase());
      for (const name of named) {
        expect(entry.placeholders?.[name], `${key} placeholder $${name}$`).toMatchObject({ content: expect.stringMatching(/^\$\d+$/) });
      }
    }
  });

  it('has a label for every bundled pack', () => {
    for (const id of PACK_IDS) {
      const key = `pack_${id.replaceAll('-', '_')}`;
      expect(catalog[key]?.message).toContain('English →');
    }
  });

  it('keeps the store name and summary inside the store limits', () => {
    expect(catalog.extName?.message.length).toBeLessThanOrEqual(50);
    expect(catalog.extStoreName?.message.length).toBeLessThanOrEqual(75);
    expect(catalog.extDescription?.message.length).toBeLessThanOrEqual(132);
  });

  it('covers every t(), data-i18n and __MSG_ key used in source', () => {
    const used = usedKeys('.');
    for (const id of PACK_IDS) used.add(`pack_${id.replaceAll('-', '_')}`);
    const missing = [...used].filter((key) => !(key in catalog)).sort();
    expect(missing).toEqual([]);
  });

  it('wires the manifest, card, popup, settings and welcome to the catalog', () => {
    const config = readFileSync('wxt.config.ts', 'utf8');
    expect(config).toMatch(/default_locale:\s*['"]en['"]/);
    expect(config).toContain('__MSG_extName__');
    expect(config).toContain('__MSG_extStoreName__');
    expect(config).toContain('__MSG_extDescription__');
    expect(config).toContain('__MSG_cmdToggle__');

    const card = readFileSync('src/entrypoints/content/card.ts', 'utf8');
    expect(card).toContain("t('cardKnown')");
    expect(card).toContain("t('cardLearning')");
    expect(card).toContain("t('cardPronounce'");
    expect(card).toContain("t('cardAriaNamed'");

    const popup = readFileSync('src/entrypoints/popup/index.html', 'utf8');
    expect(popup).toContain('data-i18n="learn"');
    expect(popup).toContain('data-i18n="popupSettings"');
    expect(popup).toContain('data-i18n="popupSeenToday"');
    expect(popup).toContain('data-i18n="popupThisWeek"');
    expect(popup).toContain('id="today-seen"');

    const options = readFileSync('src/entrypoints/options/index.html', 'utf8');
    expect(options).toContain('data-i18n="optionsTitle"');
    expect(options).toContain('data-i18n="optionsPrivacy"');
    expect(options).toContain('data-i18n="optionsImportMerge"');

    const welcome = readFileSync('src/entrypoints/welcome/index.html', 'utf8');
    expect(welcome).toContain('data-i18n="welcomeTitle"');
    expect(welcome).toContain('data-i18n-html="welcomeHeadlineHtml"');
  });
});

function usedKeys(dir: string): Set<string> {
  const keys = new Set<string>();
  const skip = new Set(['node_modules', 'output', '.git', '.wxt', 'screenshots']);
  const visit = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (skip.has(entry.name) || entry.name.endsWith('.test.ts')) continue;
      const next = `${path}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === '_locales') continue;
        visit(next);
        continue;
      }
      if (!/\.(ts|html|css)$/.test(entry.name) && entry.name !== 'wxt.config.ts') continue;
      const text = readFileSync(next, 'utf8');
      for (const match of text.matchAll(/\bt\(\s*['"]([A-Za-z0-9_]+)['"]/g)) keys.add(match[1]!);
      for (const match of text.matchAll(/data-i18n(?:-html|-placeholder|-title|-aria-label)?="([A-Za-z0-9_]+)"/g)) keys.add(match[1]!);
      for (const match of text.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) keys.add(match[1]!);
    }
  };
  visit(dir);
  return keys;
}
