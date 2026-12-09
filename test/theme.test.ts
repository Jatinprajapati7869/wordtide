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
  it('keeps card and popup text at WCAG AA in both schemes', () => {
    const pairs: [string, string, string][] = [
      ['light card text', '#1d2433', '#ffffff'],
      ['light reading and heading', '#0f766e', '#ffffff'],
      ['light muted', '#5b6475', '#ffffff'],
      ['light known button', '#ffffff', '#0f766e'],
      ['light card button', '#1d2433', '#f5f7fa'],
      ['dark card text', '#e8ecf3', '#1a212d'],
      ['dark popup text', '#e8ecf3', '#11161f'],
      ['dark reading', '#2dd4bf', '#1a212d'],
      ['dark heading', '#2dd4bf', '#11161f'],
      ['dark muted on card', '#9aa5b8', '#1a212d'],
      ['dark muted on popup', '#9aa5b8', '#11161f'],
      ['dark period on popup', '#9aa5b8', '#11161f'],
      ['dark known button', '#08201d', '#2dd4bf'],
      ['dark card button', '#e8ecf3', '#11161f'],
    ];
    for (const [name, fg, bg] of pairs) {
      expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('puts light and dark rules on the card, which lives in a shadow root', () => {
    const css = cardCss();
    followsOsTheme(css);
    expect(css).toContain('#fff');
    expect(css).toContain('#1d2433');
    expect(css).toContain('#1a212d');
    expect(css).toContain('#e8ecf3');
    expect(css).toContain('#2dd4bf');
  });

  it('puts light and dark rules on the popup', () => {
    followsOsTheme(popupCss);
    expect(popupCss).toContain('#1d2433');
    expect(popupCss).toContain('#11161f');
    expect(popupCss).toContain('#e8ecf3');
    expect(popupCss).toContain('#2dd4bf');
    expect(popupCss).toContain('.period');
    expect(popupHtml).toContain('id="today-seen"');
    expect(popupHtml).toContain('id="today-known"');
    expect(popupHtml).toContain('id="week-seen"');
    expect(popupHtml).toContain('id="week-known"');
    expect(popupCss).toMatch(/background:\s*#fff/);
    expect(popupCss).toMatch(/button:focus-visible,\s*select:focus-visible,\s*input:focus-visible,\s*a:focus-visible\s*\{\s*outline:\s*2px\s+solid\s+#0f766e/);
    expect(popupCss).toMatch(/outline-color:\s*#2dd4bf/);
  });

  it('keeps every token pair on the full-page screens at WCAG AA in both schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const t = tokens(scheme);
      const pairs: [string, string][] = [
        ['--text', '--bg'], ['--text', '--panel'], ['--muted', '--bg'], ['--muted', '--panel'],
        ['--accent', '--bg'], ['--accent', '--panel'], ['--accent-text', '--accent'],
        ['--learn', '--bg'], ['--learn', '--panel'], ['--danger', '--panel'],
      ];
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

  it('keeps the shadow-root highlight copy identical to the page sheet, including dark mode', () => {
    expect(WORD_CSS.trim()).toBe(highlightCss.trim());
    expect(highlightCss).toMatch(/@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)/);
    expect(highlightCss).toContain('rgba(15, 118, 110, 0.12)');
    expect(highlightCss).toContain('rgba(45, 212, 191, 0.16)');
    expect(highlightCss).toContain('#2dd4bf');
    expect(highlightCss).toContain('#fbbf24');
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
    expect(injected).toMatch(/prefers-color-scheme:\s*dark/);
    const copies = (root.querySelectorAll('style').length) + (root.adoptedStyleSheets?.length ?? 0);
    expect(copies).toBe(1);
  });
});
