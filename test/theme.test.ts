// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { createCard } from '../src/entrypoints/content/card';
import { WORD_CSS, styleShadowRoot } from '../src/entrypoints/content/word-css';
import { applySwaps, readableTextNodes, SWAP_CLASS } from '../src/lib/dom';
import { PACKS } from '../src/lib/pack';
import { createPlanner } from '../src/lib/swap';

const popupCss = readFileSync('src/entrypoints/popup/style.css', 'utf8');
const popupHtml = readFileSync('src/entrypoints/popup/index.html', 'utf8');
const pageCss = readFileSync('src/lib/page.css', 'utf8');
const controlsCss = readFileSync('src/lib/controls.css', 'utf8');
const tokensCss = readFileSync('src/lib/tokens.css', 'utf8');

/** The custom properties declared in the light block (before the dark media query) or in the dark one. */
function tokens(scheme: 'light' | 'dark'): Record<string, string> {
  const [light, dark = ''] = tokensCss.split('prefers-color-scheme: dark');
  const block = scheme === 'light' ? light! : dark.split('prefers-reduced-motion')[0]!;
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1]!, m[2]!]));
}
const highlightCss = readFileSync('src/entrypoints/content/style.css', 'utf8');

function srgb(channel: number) {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * srgb((n >> 16) & 255) + 0.7152 * srgb((n >> 8) & 255) + 0.0722 * srgb(n & 255);
}

/** WCAG 2 contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)];
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function cardCss() {
  document.body.innerHTML = '<p>house</p>';
  const plan = createPlanner(PACKS['en-es'], { level: 1, progress: {}, density: 'high' });
  for (const node of readableTextNodes(document.body)) applySwaps(node, plan(node.data));
  const word = document.querySelector<HTMLElement>(`.${SWAP_CLASS}`)!;
  createCard(async () => {}).show(word);
  return document.querySelector('wordtide-card')!.shadowRoot!.querySelector('style')!.textContent!;
}

function followsOsTheme(css: string) {
  expect(css).toMatch(/color-scheme:\s*light\s+dark/);
  expect(css).toMatch(/@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)/);
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.querySelectorAll('wordtide-card').forEach((el) => el.remove());
});

describe('dark mode', () => {
  it('gives the card the shared tokens, in both schemes, and no hard-coded colours of its own', () => {
    const css = cardCss();
    followsOsTheme(css);
    expect(css).toContain(tokensCss.trim());
    expect(css).toMatch(/:host\s*\{\s*all:\s*initial/);
    const rules = css.replace(tokensCss, '');
    expect(rules).toContain('var(--panel)');
    expect(rules).toContain('var(--font-word)');
    expect(rules).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('keeps the card, pointer and controls visible in forced-colors mode', () => {
    const css = cardCss();
    expect(css).toMatch(/@media\s*\(\s*forced-colors:\s*active\s*\)/);
    const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
    for (const color of ['ButtonBorder', 'Canvas', 'CanvasText', 'Highlight', 'HighlightText']) {
      expect(forced).toContain(color);
    }
    expect(forced).toMatch(/\.card\s*\{[^}]*border-color:\s*CanvasText/);
    expect(forced).toMatch(/\.card::before\s*\{[^}]*border:\s*1px solid CanvasText/);
    expect(forced).toMatch(/\.acts button\s*\{[^}]*border-color:\s*ButtonBorder/);
    expect(forced).toMatch(/button\.learning\[aria-pressed='true'\]\s*\{[^}]*border-color:\s*Highlight/);
    expect(forced).toMatch(/button\.speak\s*\{[^}]*border:\s*1px solid ButtonBorder/);
  });

  it('keeps toggle switches and segmented controls visible in forced-colors mode', () => {
    expect(controlsCss).toMatch(/@media\s*\(\s*forced-colors:\s*active\s*\)/);
    const forced = controlsCss.slice(controlsCss.indexOf('@media (forced-colors: active)'));
    for (const color of ['ButtonBorder', 'ButtonText', 'Canvas', 'GrayText', 'Highlight', 'HighlightText']) {
      expect(forced).toContain(color);
    }
    expect(forced).toMatch(/input\[type='checkbox'\]\s*\{[^}]*border:\s*1px solid ButtonBorder/);
    expect(forced).toMatch(/input\[type='checkbox'\]::after\s*\{[^}]*top:\s*2px;[^}]*left:\s*2px;[^}]*background:\s*ButtonText/);
    expect(forced).not.toMatch(/input\[type='checkbox'\](?::(?:checked|disabled))?::after\s*\{[^}]*border/);
    expect(forced).toMatch(/input\[type='checkbox'\]:checked\s*\{[^}]*border-color:\s*Highlight/);
    expect(forced).toMatch(/input\[type='checkbox'\]:disabled\s*\{[^}]*border-color:\s*GrayText/);
    expect(forced).toMatch(/input\[type='checkbox'\]:focus-visible\s*\{[^}]*outline:\s*2px solid Highlight/);
    expect(forced).toMatch(/\.seg label:has\(input:checked\)\s*\{[^}]*outline:\s*1px solid Highlight;[^}]*outline-offset:\s*-2px/);
    expect(forced).not.toMatch(/\.seg label:has\(input:checked\)\s*\{[^}]*border:/);
    expect(forced).toMatch(/\.seg label:has\(input:focus-visible\)\s*\{[^}]*outline:\s*2px solid Highlight/);
  });

  it('puts the popup on the shared tokens and keeps its activity counters', () => {
    expect(popupCss).toContain("@import '../../lib/tokens.css'");
    expect(popupCss).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    // A fixed cap cut "1 · Most common words" short; the selects take the room the row leaves them.
    expect(popupCss).not.toMatch(/(^|\n)select\s*\{[^}]*max-width:\s*\d+px/);
    expect(popupCss).toMatch(/button:focus-visible,\s*select:focus-visible,\s*input:focus-visible,\s*a:focus-visible\s*\{\s*outline:\s*2px\s+solid\s+var\(--accent\)/);
    for (const id of ['known', 'learning', 'today-seen', 'week-seen', 'week-known', 'streak', 'best-streak', 'bars']) expect(popupHtml).toContain(`id="${id}"`);
  });

  it('puts the review tile before the counts and the reading controls in the popup', () => {
    const doc = new DOMParser().parseFromString(popupHtml, 'text/html');
    const order = [...doc.body.querySelectorAll('#review, .stats, #controls')].map((el) => el.id || el.className);
    expect(order).toEqual(['review', 'stats', 'controls']);
  });

  it('keeps every token pair on the full-page screens at WCAG AA in both schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const t = tokens(scheme);
      const pairs: [string, string][] = [
        ['--text', '--bg'], ['--text', '--panel'], ['--muted', '--bg'], ['--muted', '--panel'],
        ['--accent', '--bg'], ['--accent', '--panel'], ['--accent-text', '--accent'],
        ['--learn', '--bg'], ['--learn', '--panel'], ['--danger', '--panel'],
        ['--text', '--sunk'], ['--muted', '--sunk'], ['--on-sun', '--sun'],
      ];
      if (scheme === 'light') pairs.push(['--learn', '--learn-soft'], ['--accent', '--soft']);
      for (const [fg, bg] of pairs) expect(contrast(t[fg]!, t[bg]!), `${scheme} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('puts the tokens in one file, for both pages and the shadow root, and turns motion off on request', () => {
    followsOsTheme(tokensCss);
    expect(tokensCss).toMatch(/:root,\s*:host/);
    expect(tokensCss).toMatch(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
    expect(pageCss).toContain("@import './tokens.css'");
    expect(pageCss).toMatch(/button:focus-visible,\s*select:focus-visible,\s*input:focus-visible,\s*a:focus-visible/);
    expect(pageCss).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it('uses the same switch on the popup and the full-page screens, with no colours of its own', () => {
    const controls = readFileSync('src/lib/controls.css', 'utf8');
    expect(pageCss).toContain("@import './controls.css'");
    expect(popupCss).toContain("@import '../../lib/controls.css'");
    expect(controls).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(controls).toMatch(/input\[type='checkbox'\]:checked/);
  });

  it('keeps the shadow-root highlight copy identical to the page sheet, with fixed colours that work on light and dark pages', () => {
    expect(WORD_CSS.trim()).toBe(highlightCss.trim());
    // The page under a swapped word can be light or dark whatever the browser scheme is, so the highlight does not follow it.
    expect(highlightCss).not.toMatch(/prefers-color-scheme/);
    expect(highlightCss).toContain('#14a394');
    expect(highlightCss).toContain('#d48a06');
    expect(highlightCss).toMatch(/\[aria-expanded='true'\]/);
    expect(highlightCss).toMatch(/@media\s*\(\s*forced-colors:\s*active\s*\)/);
  });

  it('injects those highlight rules into an open shadow root once', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    styleShadowRoot(root);
    styleShadowRoot(root);
    const fromTag = root.querySelector('style')?.textContent ?? '';
    const fromSheets = [...(root.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    const injected = fromTag || fromSheets;
    expect(injected).toContain('.wordtide-word');
    expect(injected).toContain('aria-expanded');
    const copies = (root.querySelectorAll('style').length) + (root.adoptedStyleSheets?.length ?? 0);
    expect(copies).toBe(1);
  });
});
