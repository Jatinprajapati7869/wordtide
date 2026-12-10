import type { Level, PackId } from './pack-ids';
import en from '../../public/_locales/en/messages.json';

interface Placeholder {
  content: string;
  example?: string;
}

interface Message {
  message: string;
  description?: string;
  placeholders?: Record<string, Placeholder>;
}

const catalog = en as Record<string, Message>;

type I18nApi = {
  getMessage?: (key: string, substitutions?: string | string[]) => string;
  getUILanguage?: () => string;
};

function i18nApi(): I18nApi | undefined {
  const g = globalThis as { browser?: { i18n?: I18nApi }; chrome?: { i18n?: I18nApi } };
  return g.browser?.i18n ?? g.chrome?.i18n;
}

function listOf(substitutions?: string | string[]): string[] {
  if (substitutions === undefined) return [];
  return Array.isArray(substitutions) ? substitutions : [substitutions];
}

/** Chrome-style $NAME$ replacement against a messages.json entry. */
export function formatMessage(entry: Message, substitutions?: string | string[]): string {
  const list = listOf(substitutions);
  let text = entry.message;
  if (entry.placeholders) {
    for (const [name, placeholder] of Object.entries(entry.placeholders)) {
      const index = /^\$(\d+)$/.exec(placeholder.content);
      const value = index ? (list[Number(index[1]) - 1] ?? '') : placeholder.content;
      text = text.replace(new RegExp(`\\$${name}\\$`, 'gi'), () => value);
    }
  }
  return text.replace(/\$([1-9])\$/g, (_, n: string) => list[Number(n) - 1] ?? '');
}

function fromBrowser(key: string, substitutions?: string | string[]): string | undefined {
  try {
    const getMessage = i18nApi()?.getMessage;
    if (typeof getMessage !== 'function') return undefined;
    const msg = getMessage(key, substitutions);
    if (typeof msg === 'string' && msg.length > 0) return msg;
  } catch {
    // jsdom, or the API threw. Fall through to English.
  }
  return undefined;
}

/** Translate a chrome string. Uses the browser locale when present, else English. */
export function t(key: string, substitutions?: string | string[]): string {
  const fromApi = fromBrowser(key, substitutions);
  if (fromApi !== undefined) return fromApi;
  const entry = catalog[key];
  if (!entry) return key;
  return formatMessage(entry, substitutions);
}

const TEXT_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

/** Fill [data-i18n], [data-i18n-html] and [data-i18n-*] from the catalog. */
export function applyI18n(root: ParentNode): void {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    if (key) el.innerHTML = t(key);
  });
  for (const attr of TEXT_ATTRS) {
    root.querySelectorAll(`[data-i18n-${attr}]`).forEach((el) => {
      const key = el.getAttribute(`data-i18n-${attr}`);
      if (key) el.setAttribute(attr, t(key));
    });
  }
}

export function uiLanguage(): string {
  try {
    const lang = i18nApi()?.getUILanguage?.();
    if (lang) return lang.replaceAll('_', '-');
  } catch {
    // tests, or the API threw
  }
  return 'en';
}

/** The name of a language in the browser's own language, from a BCP 47 tag ("es-419" gives "Spanish"). */
export function languageName(lang: string): string {
  const code = lang.split('-')[0] || lang;
  try {
    return new Intl.DisplayNames([uiLanguage()], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function applyDocumentI18n(doc: Document = document): void {
  doc.documentElement.lang = uiLanguage();
  applyI18n(doc);
}

export function packLabel(id: PackId): string {
  switch (id) {
    case 'en-es':
      return t('pack_en_es');
    case 'en-fr':
      return t('pack_en_fr');
    case 'en-ja':
      return t('pack_en_ja');
    case 'en-de':
      return t('pack_en_de');
    case 'en-it':
      return t('pack_en_it');
    case 'en-pt':
      return t('pack_en_pt');
    default: {
      const _never: never = id;
      return _never;
    }
  }
}

export function levelLabel(level: Level): string {
  switch (level) {
    case 1:
      return t('levelMostCommon');
    case 2:
    case 3:
    case 4:
    case 5:
      return String(level);
    case 6:
      return t('levelRarest');
    default: {
      const _never: never = level;
      return _never;
    }
  }
}
