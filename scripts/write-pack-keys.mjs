// English sources of each bundled word list, as a tiny module the toolbar badge
// imports at runtime. The background script must not import PACKS.
// Run from wxt.config.ts (`build:publicAssets`); do not commit the generated files.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../src/packs');

/**
 * Unique `source` values in list order. Matches `loadEntries` on the bundled
 * JSON, which keeps one entry per row (see test/pack.test.ts).
 * @param {unknown} rows
 * @returns {string[]}
 */
export function packKeyList(rows) {
  const keys = [];
  const seen = new Set();
  if (!Array.isArray(rows)) return keys;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const source = row.source;
    if (typeof source !== 'string' || source.length === 0 || seen.has(source)) continue;
    seen.add(source);
    keys.push(source);
  }
  return keys;
}

/**
 * One generated public module per pack, named `k/<id>.js` so the background can
 * `import()` it at runtime without bundling the lists.
 * @returns {Array<{ relativeDest: string, contents: string }>}
 */
export function packKeyFiles() {
  return readdirSync(PACKS_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const id = name.slice(0, -'.json'.length);
      const rows = JSON.parse(readFileSync(join(PACKS_DIR, name), 'utf8'));
      return { relativeDest: `k/${id}.js`, contents: `export default new Set(${JSON.stringify(packKeyList(rows))})` };
    });
}
