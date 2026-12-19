// Builds production store zips into release/ and writes SHA256SUMS next to them.
// Run with `npm run package`. Uses WXT's zip command (Chrome, then Firefox, which
// also writes the sources zip AMO asks for). Does not publish to any store.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WXT = join(ROOT, 'node_modules/wxt/bin/wxt.mjs');
export const RELEASE_DIR = 'release';
export const SUMS_NAME = 'SHA256SUMS';

/**
 * GNU `sha256sum` lines for `files`: `<hex>  <basename>` with two spaces, and a
 * trailing newline. Basenames mean `sha256sum -c SHA256SUMS` works from the folder.
 *
 * @param {string[]} files
 * @returns {string}
 */
export function checksumText(files) {
  const lines = files.map((file) => {
    const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
    return `${hash}  ${basename(file)}`;
  });
  return `${lines.join('\n')}\n`;
}

/**
 * Write SHA256SUMS for `files` at `sumsPath`.
 *
 * @param {string[]} files
 * @param {string} sumsPath
 */
export function writeChecksums(files, sumsPath) {
  writeFileSync(sumsPath, checksumText(files));
}

function zipNames(version) {
  return [
    `wordtide-${version}-chrome.zip`,
    `wordtide-${version}-firefox.zip`,
    `wordtide-${version}-sources.zip`,
  ];
}

function wxt(args) {
  execFileSync(process.execPath, [WXT, ...args], { stdio: 'inherit', cwd: ROOT });
}

function main() {
  wxt(['zip']);
  wxt(['zip', '-b', 'firefox']);

  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const names = zipNames(version);
  const dest = join(ROOT, RELEASE_DIR);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });

  const copied = [];
  for (const name of names) {
    const from = join(ROOT, 'output', name);
    if (!existsSync(from)) {
      console.error(`Expected ${relative(ROOT, from)} after zipping.`);
      return 1;
    }
    const to = join(dest, name);
    copyFileSync(from, to);
    copied.push(to);
  }

  writeChecksums(copied, join(dest, SUMS_NAME));
  console.log(`Wrote ${copied.length} packages and ${SUMS_NAME} to ${RELEASE_DIR}/`);
  for (const file of copied) console.log(`  ${basename(file)}`);
  return 0;
}

const invoked = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (invoked) process.exit(main());
