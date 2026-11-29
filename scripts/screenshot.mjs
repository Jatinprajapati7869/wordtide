// Loads the built Chrome extension in headless Chromium, opens a sample article,
// and checks that words are swapped, the card opens, and "I know it" works.
// Run after `npm run build`: node scripts/screenshot.mjs [outDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const outDir = resolve(process.argv[2] ?? 'screenshots');
const extension = resolve('output/chrome-mv3');
const html = readFileSync('scripts/fixtures/article.html');
mkdirSync(outDir, { recursive: true });

const server = createServer((_, res) => res.end(html)).listen(0);
const url = `http://localhost:${server.address().port}/`;
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wordtide-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 900, height: 900 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});

const fail = (msg) => { console.error(`FAIL ${msg}`); process.exitCode = 1; };
const page = await context.newPage();
await page.goto(url);
await page.waitForSelector('.wordtide-word', { timeout: 10_000 });

const words = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}`));
console.log(`swapped ${words.length}: ${words.join(', ')}`);
if (words.length < 3) fail('expected at least 3 swaps at level 1');
if ((await page.$$('code .wordtide-word')).length) fail('swapped inside <code>');
if ((await page.inputValue('input')) !== 'house and garden') fail('changed an input');
await page.screenshot({ path: join(outDir, 'article-swapped.png') });

const first = page.locator('.wordtide-word').first();
const source = await first.getAttribute('data-source');
await first.click();
await page.waitForTimeout(200);
await page.screenshot({ path: join(outDir, 'word-card.png') });
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open on click');
await page.locator('wordtide-card button.known').click();
await page.waitForTimeout(300);
const left = await page.$$eval(`.wordtide-word[data-source="${source}"]`, (els) => els.length);
if (left !== 0) fail(`"${source}" still swapped after "I know it"`);
await page.reload();
await page.waitForSelector('.wordtide-word');
if (await page.$(`.wordtide-word[data-source="${source}"]`)) fail(`"${source}" swapped again after reload`);
else console.log(`marked "${source}" known; it stays unswapped after reload`);

// Popup: find the extension id, raise the level, and check the article follows.
const ext = await context.newPage();
await ext.goto('chrome://extensions');
const id = await ext.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name === 'wordtide')?.id);
await ext.goto(`chrome-extension://${id}/popup.html`);
await ext.setViewportSize({ width: 300, height: 330 });
await ext.waitForFunction(() => document.getElementById('known')?.textContent === '1');
await ext.selectOption('#level', '3');
await ext.screenshot({ path: join(outDir, 'popup.png') });
await page.waitForTimeout(500);
const level3 = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
console.log(`level 3 swaps: ${level3.join(', ') || '(none)'}`);
if (level3.some((w) => words.some((x) => x.startsWith(`${w}→`)))) fail('level 1 words still swapped at level 3');
// Japanese: switch language in the popup; the article follows and the card shows the reading.
await ext.selectOption('#pack', 'en-ja');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'ja', null, { timeout: 5000 }).catch(() => fail('page did not switch to Japanese'));
const ja = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}(${el.dataset.reading ?? ''})`));
console.log(`japanese swapped ${ja.length}: ${ja.join(', ')}`);
if (ja.length < 3) fail('expected at least 3 Japanese swaps at level 1');
await ext.screenshot({ path: join(outDir, 'popup-japanese.png') });
await page.screenshot({ path: join(outDir, 'article-japanese.png') });
const withReading = page.locator('.wordtide-word[data-reading]').first();
await withReading.click();
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .reading').isVisible())) fail('card did not show a reading');
await page.screenshot({ path: join(outDir, 'word-card-japanese.png') });
await ext.selectOption('#pack', 'en-es');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'es', null, { timeout: 5000 }).catch(() => fail('page did not switch back to Spanish'));

await ext.uncheck('#enabled');
await page.waitForTimeout(500);
if (await page.$('.wordtide-word')) fail('words still swapped after turning off');
else console.log('turning off restores the page');

await context.close();
server.close();
console.log(process.exitCode ? 'FAILED' : `ok, screenshots in ${outDir}`);
