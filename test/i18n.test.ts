// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PACK_IDS } from '../src/lib/pack-ids';
import { applyI18n, languageName, packLabel, t, uiLanguage } from '../src/lib/i18n';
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
    expect(t('optionsDensityDetail', ['30', '20'])).toBe('At most 30 on a page, about one every 20 words.');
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

  it('falls back to English when getMessage is missing, empty, whitespace, or throws', () => {
    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: { i18n: { getMessage: () => '' } },
    });
    expect(t('cardKnown')).toBe('I know it');

    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: { i18n: { getMessage: () => '  \n' } },
    });
    expect(t('cardKnown')).toBe('I know it');

    Object.defineProperty(globalThis, 'chrome', {
      configurable: true,
      value: { i18n: { getMessage: () => { throw new Error('no locale'); } } },
    });
    expect(t('cardKnown')).toBe('I know it');

    delete (globalThis as { chrome?: unknown }).chrome;
    expect(t('cardKnown')).toBe('I know it');
  });
});

function stubUILanguage(getUILanguage?: () => string) {
  Object.defineProperty(globalThis, 'browser', {
    configurable: true,
    value: { i18n: getUILanguage ? { getUILanguage } : {} },
  });
}

describe('uiLanguage()', () => {
  it('normalizes underscores in browser locale tags', () => {
    stubUILanguage(() => 'es_419');
    expect(uiLanguage()).toBe('es-419');
    stubUILanguage(() => 'zh_Hant_TW');
    expect(uiLanguage()).toBe('zh-Hant-TW');
  });

  it('defaults to English when getUILanguage is missing', () => {
    stubUILanguage();
    expect(uiLanguage()).toBe('en');
  });

  it('defaults to English when the browser returns an empty locale', () => {
    stubUILanguage(() => '');
    expect(uiLanguage()).toBe('en');
  });

  it('defaults to English when the browser throws', () => {
    stubUILanguage(() => { throw new Error('no locale'); });
    expect(uiLanguage()).toBe('en');
  });
});

describe('languageName()', () => {
  it.each([
    ['en', 'Spanish', 'Japanese'],
    ['fr', 'espagnol', 'japonais'],
  ])('names the base language in the %s UI', (locale, spanish, japanese) => {
    stubUILanguage(() => locale);
    expect(languageName('es-419')).toBe(spanish);
    expect(languageName('ja')).toBe(japanese);
  });

  it('keeps an unknown language code', () => {
    expect(languageName('zz')).toBe('zz');
  });

  it('returns the base code when DisplayNames has no answer', () => {
    const of = vi.spyOn(Intl.DisplayNames.prototype, 'of').mockReturnValueOnce(undefined);
    try {
      expect(languageName('es-419')).toBe('es');
    } finally {
      of.mockRestore();
    }
  });

  it('returns the base code when DisplayNames rejects it', () => {
    expect(languageName('bad_code-419')).toBe('bad_code');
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
    expect(popup).toContain('data-i18n="popupStreak"');
    expect(popup).toContain('id="today-seen"');
    expect(popup).toContain('id="streak"');

    const options = readFileSync('src/entrypoints/options/index.html', 'utf8');
    expect(options).toContain('data-i18n="optionsTitle"');
    expect(options).toContain('data-i18n="optionsPrivacy"');
    expect(options).toContain('data-i18n="optionsImportMerge"');

    const welcome = readFileSync('src/entrypoints/welcome/index.html', 'utf8');
    expect(welcome).toContain('data-i18n="welcomeTitle"');
    expect(welcome).toContain('data-i18n-html="welcomeHeadlineHtml"');
  });
});

type CatalogEntry = {
  message: string;
  description?: string;
  placeholders?: Record<string, { content: string }>;
};

const STORE_LIMITS: ReadonlyArray<[key: string, max: number]> = [
  ['extName', 50],
  ['extStoreName', 75],
  ['extDescription', 132],
];

function placeholderNames(message: string): string[] {
  return [...new Set([...message.matchAll(/\$([A-Z][A-Z0-9_]*)\$/g)].map((m) => m[1]!))].sort();
}

function htmlTags(message: string): string[] {
  return [...(message.match(/<[^>]+>/g) ?? [])].sort();
}

function readTranslatedCatalogs(): Array<{ locale: string; entries: Record<string, CatalogEntry> }> {
  type DirEntry = { name: string; isDirectory: () => boolean };
  const dirs = (readdirSync('public/_locales', { withFileTypes: true }) as DirEntry[])
    .filter((entry: DirEntry) => entry.isDirectory() && entry.name !== 'en')
    .sort((a: DirEntry, b: DirEntry) => a.name.localeCompare(b.name));

  return dirs.map((entry: DirEntry) => ({
    locale: entry.name,
    entries: JSON.parse(readFileSync(`public/_locales/${entry.name}/messages.json`, 'utf8')) as Record<
      string,
      CatalogEntry
    >,
  }));
}

describe('Translated catalogs', () => {
  it('matches English keys, placeholders, HTML tags, and store limits for every non-English locale', () => {
    const englishKeys = Object.keys(catalog);
    for (const { locale, entries } of readTranslatedCatalogs()) {
      const extra = Object.keys(entries).filter((key) => !(key in catalog)).sort();
      const missing = englishKeys.filter((key) => !(key in entries)).sort();
      expect(extra, `${locale} extra keys: ${extra.join(', ')}`).toEqual([]);
      expect(missing, `${locale} missing keys: ${missing.join(', ')}`).toEqual([]);

      for (const [key, entry] of Object.entries(entries)) {
        const english = catalog[key];
        expect(typeof entry.message, `${locale} "${key}" message must be a string`).toBe('string');
        expect(entry.message.trim().length, `${locale} "${key}" message must not be empty`).toBeGreaterThan(0);

        if (!english) continue;

        expect(
          placeholderNames(entry.message),
          `${locale} "${key}" placeholders must match English`,
        ).toEqual(placeholderNames(english.message));

        expect(
          htmlTags(entry.message),
          `${locale} "${key}" HTML tags and attributes must match English`,
        ).toEqual(htmlTags(english.message));
      }

      for (const [key, max] of STORE_LIMITS) {
        const value = entries[key]?.message;
        if (value !== undefined) {
          expect(value.length, `${locale} "${key}" exceeds ${max} characters`).toBeLessThanOrEqual(max);
        }
      }
    }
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
      for (const match of text.matchAll(/\bt\(([^)]*)\)/g)) {
        const args = match[1]!.replace(/[!=]==?\s*['"][A-Za-z0-9_]+['"]/g, '');
        for (const inner of args.matchAll(/['"]([A-Za-z0-9_]+)['"]/g)) keys.add(inner[1]!);
      }
      for (const match of text.matchAll(/:\s*['"]((?:variant|spanish|portuguese)[A-Za-z0-9]*)['"]/g)) keys.add(match[1]!);
      for (const match of text.matchAll(/data-i18n(?:-html|-placeholder|-title|-aria-label)?="([A-Za-z0-9_]+)"/g)) keys.add(match[1]!);
      for (const match of text.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) keys.add(match[1]!);
    }
  };
  visit(dir);
  return keys;
}
