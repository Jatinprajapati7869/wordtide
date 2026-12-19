// Fails if a Chrome or Firefox build entry is larger than scripts/size-budget.json.
// Budgets are the sizes from a production build plus about 10%.
// Run after `npm run build`: npm run size-budget
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BROWSERS = [
  { id: 'chrome', root: join(ROOT, 'output/chrome-mv3') },
  { id: 'firefox', root: join(ROOT, 'output/firefox-mv3') },
];
const ENTRY_GLOBS = {
  content: ['content-scripts/content.js'],
  background: ['background.js'],
  popup: ['popup.html', 'chunks/popup*.js', 'assets/popup*.css'],
  options: ['options.html', 'chunks/options*.js', 'assets/options*.css'],
  // Word lists are inlined into the shared store chunk, not copied as JSON.
  packs: ['chunks/store*.js'],
};
const LABELS = {
  content: 'content script',
  background: 'background',
  popup: 'popup',
  options: 'options',
  packs: 'word lists',
};

/** Chrome's MV3 service worker rejects dynamic `import()`. */
export function backgroundUsesDynamicImport(source) {
  return source.includes('import(');
}

/**
 * Compare measured sizes to budgets. A value equal to the budget is allowed.
 * `sizes` and `budgets` are keyed by the same ids (for example `chrome/content`).
 *
 * @param {Record<string, { bytes: number, gzipBytes: number }>} sizes
 * @param {Record<string, { bytes: number, gzipBytes: number }>} budgets
 * @returns {Array<{ id: string, metric: 'bytes' | 'gzipBytes' | 'missing', size: number, budget: number }>}
 */
export function budgetViolations(sizes, budgets) {
  const violations = [];
  for (const [id, budget] of Object.entries(budgets)) {
    const size = sizes[id];
    if (!size) {
      violations.push({ id, metric: 'missing', size: 0, budget: 0 });
      continue;
    }
    if (size.bytes > budget.bytes) {
      violations.push({ id, metric: 'bytes', size: size.bytes, budget: budget.bytes });
    }
    if (size.gzipBytes > budget.gzipBytes) {
      violations.push({ id, metric: 'gzipBytes', size: size.gzipBytes, budget: budget.gzipBytes });
    }
  }
  return violations;
}

/**
 * @param {Array<{ browser: string, label: string, bytes: number, gzipBytes: number, budgetBytes: number, budgetGzipBytes: number, status: string }>} rows
 */
export function formatSizeTable(rows) {
  const headers = ['browser', 'entry', 'bytes', 'gzip', 'budget', 'gzip budget', 'status'];
  const body = rows.map((row) => [
    row.browser,
    row.label,
    formatNumber(row.bytes),
    formatNumber(row.gzipBytes),
    formatNumber(row.budgetBytes),
    formatNumber(row.budgetGzipBytes),
    row.status,
  ]);
  const widths = headers.map((header, i) => Math.max(header.length, ...body.map((cells) => cells[i].length)));
  const pad = (cells) => cells.map((cell, i) => (i < 2 || i === 6 ? cell.padEnd(widths[i]) : cell.padStart(widths[i]))).join('  ');
  return [pad(headers), pad(widths.map((width) => '-'.repeat(width))), ...body.map(pad)].join('\n');
}

function formatNumber(n) {
  return n.toLocaleString('en-US');
}

function globToRegExp(pattern) {
  const src = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*');
  return new RegExp(`^${src}$`);
}

function listFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else files.push(relative(root, abs).split('\\').join('/'));
    }
  };
  walk(root);
  return files;
}

function measure(root, globs) {
  const files = listFiles(root);
  const matched = new Set();
  for (const glob of globs) {
    const re = globToRegExp(glob);
    const hits = files.filter((file) => re.test(file));
    if (hits.length === 0) {
      throw new Error(`No files matched ${glob} under ${relative(ROOT, root) || root}. Run npm run build first.`);
    }
    for (const hit of hits) matched.add(hit);
  }
  let bytes = 0;
  let gzipBytes = 0;
  for (const file of matched) {
    const buf = readFileSync(join(root, file));
    bytes += buf.length;
    gzipBytes += gzipSync(buf).length;
  }
  return { bytes, gzipBytes };
}

function main() {
  const config = JSON.parse(readFileSync(new URL('./size-budget.json', import.meta.url), 'utf8'));
  const sizes = {};
  const budgets = {};
  const rows = [];

  for (const browser of BROWSERS) {
    if (!existsSync(browser.root)) {
      console.error(`Missing ${relative(ROOT, browser.root)}. Run npm run build first.`);
      return 1;
    }
    for (const [id, globs] of Object.entries(ENTRY_GLOBS)) {
      const budget = config[id];
      if (!budget) {
        console.error(`scripts/size-budget.json has no budget for ${id}.`);
        return 1;
      }
      const key = `${browser.id}/${id}`;
      if (id === 'background') {
        const source = readFileSync(join(browser.root, 'background.js'), 'utf8');
        if (backgroundUsesDynamicImport(source)) {
          console.error(`${browser.id} background.js uses import(), which Chrome service workers reject.`);
          return 1;
        }
      }
      const size = measure(browser.root, globs);
      sizes[key] = size;
      budgets[key] = budget;
      rows.push({
        browser: browser.id,
        id,
        label: LABELS[id] ?? id,
        bytes: size.bytes,
        gzipBytes: size.gzipBytes,
        budgetBytes: budget.bytes,
        budgetGzipBytes: budget.gzipBytes,
        status: 'ok',
      });
    }
  }

  const violations = budgetViolations(sizes, budgets);
  const over = new Set(violations.map((item) => item.id));
  for (const row of rows) {
    if (over.has(`${row.browser}/${row.id}`)) row.status = 'OVER';
  }

  console.log(formatSizeTable(rows));
  if (violations.length === 0) {
    console.log('\nAll entries are within budget.');
    return 0;
  }

  console.error('\nOver budget:');
  for (const item of violations) {
    if (item.metric === 'missing') console.error(`  ${item.id} was not measured`);
    else console.error(`  ${item.id} ${item.metric} ${formatNumber(item.size)} > ${formatNumber(item.budget)}`);
  }
  return 1;
}

const invoked = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked) process.exit(main());
