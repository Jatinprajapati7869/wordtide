// WCAG 2.1 A/AA scan used by the browser check (Chromium via Playwright, Firefox via geckodriver).
// Fails on serious and critical violations that are not in ALLOWLIST. Do not widen ALLOWLIST
// to hide a new finding; fix the UI or add a commented entry with the exact selector.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const FAIL_IMPACTS = new Set(['serious', 'critical']);
const axeOptions = { runOnly: { type: 'tag', values: WCAG_TAGS }, iframes: false };

let axeMs = 0;

/**
 * Known serious/critical findings, keyed by page then axe rule id.
 * Each string is one node target as axe reports it (selectors joined with " >> ").
 * A new target for an allowlisted rule still fails. Remove an entry when the UI is fixed.
 *
 * Pages: popup, options, review, welcome, word-card.
 * Today's WCAG 2.1 A/AA scan of those pages found no serious or critical
 * violations, so the maps are empty. Incomplete color-contrast on CSS
 * variables is not treated as a failure.
 */
export const ALLOWLIST = {
  popup: {
  },
  options: {
  },
  review: {
  },
  welcome: {
  },
  'word-card': {
  },
};

export function targetKey(target) {
  if (!Array.isArray(target)) return String(target);
  // axe reports shadow-DOM nodes as nested arrays, e.g. [['wordtide-card', 'button.known']].
  return target.flat(1).join(' >> ');
}

/** Serious/critical nodes that are not allowlisted for this page. */
export function unexpectedFindings(pageName, violations, allowlist = ALLOWLIST) {
  const unexpected = [];
  let allowlisted = 0;
  for (const violation of violations) {
    const listed = new Set(allowlist[pageName]?.[violation.id] ?? []);
    for (const node of violation.nodes) {
      if (!FAIL_IMPACTS.has(node.impact)) continue;
      const target = targetKey(node.target);
      if (listed.has(target)) {
        allowlisted += 1;
        continue;
      }
      unexpected.push({
        page: pageName,
        id: violation.id,
        impact: node.impact,
        target,
        help: violation.help,
      });
    }
  }
  return { unexpected, allowlisted };
}

function report(pageName, results, fail, ms) {
  const { unexpected, allowlisted } = unexpectedFindings(pageName, results.violations ?? []);
  console.log(`axe ${pageName}: ${unexpected.length} new, ${allowlisted} allowlisted (${ms}ms)`);
  for (const finding of unexpected) {
    fail(`axe ${pageName}: ${finding.id} (${finding.impact}) ${finding.target}\n  ${finding.help}`);
  }
}

export async function checkPlaywrightA11y(page, pageName, fail, { include } = {}) {
  const started = Date.now();
  let builder = new AxeBuilder({ page }).options(axeOptions).setLegacyMode();
  if (include) builder = builder.include(include);
  const results = await builder.analyze();
  const ms = Date.now() - started;
  axeMs += ms;
  report(pageName, results, fail, ms);
}

export async function checkFirefoxA11y(session, pageName, fail, { include } = {}) {
  const started = Date.now();
  const injected = await session.eval(`${axeSource}\nreturn typeof window.axe?.run === 'function';`);
  if (!injected) {
    fail(`axe ${pageName}: axe-core did not load`);
    return;
  }
  const results = await session.session('POST', '/execute/async', {
    script: `
      const include = arguments[0];
      const options = arguments[1];
      const callback = arguments[arguments.length - 1];
      const context = include || document;
      window.axe.run(context, options).then(
        (value) => callback({ violations: value.violations }),
        (err) => callback({ error: String(err) }),
      );
    `,
    args: [include ?? null, axeOptions],
  });
  const ms = Date.now() - started;
  axeMs += ms;
  if (results?.error) {
    fail(`axe ${pageName}: ${results.error}`);
    return;
  }
  report(pageName, results, fail, ms);
}

export function logAxeTiming() {
  console.log(`axe total ${axeMs}ms`);
}
