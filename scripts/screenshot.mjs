// Loads the built Chrome extension in headless Chromium, opens a sample article,
// and checks that words are swapped, the card opens, "I know it" works, and the
// settings page can search the word lists.
// Run after `npm run build`: node scripts/screenshot.mjs [outDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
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

const sourcesBefore = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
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
const sourcesAfter = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
if (sourcesAfter.join() !== sourcesBefore.filter((w) => w !== source).join()) fail(`marking "${source}" changed the other swaps: ${sourcesBefore.join()} -> ${sourcesAfter.join()}`);
await page.reload();
await page.waitForSelector('.wordtide-word');
if (await page.$(`.wordtide-word[data-source="${source}"]`)) fail(`"${source}" swapped again after reload`);
else console.log(`marked "${source}" known; it stays unswapped after reload`);

// Popup: find the extension id, raise the level, and check the article follows.
const ext = await context.newPage();
await ext.goto('chrome://extensions');
const id = await ext.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name === 'wordtide')?.id);
await ext.goto(`chrome-extension://${id}/popup.html`);
await ext.setViewportSize({ width: 300, height: 400 });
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
await ext.locator('#furigana-row').waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('furigana switch hidden for Japanese'));
await ext.locator('#variantRow').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('Spanish variety still shown for Japanese'));
if (await page.locator('.wordtide-word ruby').count()) fail('ruby shown while furigana is off');
await ext.setViewportSize({ width: 300, height: 400 });
await ext.screenshot({ path: join(outDir, 'popup-japanese.png') });
await page.screenshot({ path: join(outDir, 'article-japanese.png') });
const withReading = page.locator('.wordtide-word[data-reading]').first();
await withReading.click();
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .reading').isVisible())) fail('card did not show a reading');
const cardTargetOff = await page.locator('wordtide-card .target').textContent();
const cardReadingOff = await page.locator('wordtide-card .reading').textContent();
if (cardTargetOff !== await withReading.getAttribute('data-target') || cardReadingOff !== await withReading.getAttribute('data-reading')) {
  fail(`card showed "${cardTargetOff}" / "${cardReadingOff}" before furigana`);
}
await page.screenshot({ path: join(outDir, 'word-card-japanese.png') });

// Furigana: the open page grows ruby text when the popup switch goes on, and loses it when it goes off.
await ext.check('#furigana');
await page.waitForFunction(() => document.querySelector('.wordtide-word ruby rt'), null, { timeout: 5000 }).catch(() => fail('turning furigana on did not re-render'));
const furiganaOk = await page.$$eval('.wordtide-word', (els) => els.every((el) => {
  const rt = el.querySelector('rt');
  if (!el.dataset.reading) return !rt && el.textContent === el.dataset.target;
  const base = [...(el.querySelector('ruby')?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('');
  return rt?.textContent === el.dataset.reading && base === el.dataset.target;
}));
if (!furiganaOk) fail('furigana text did not match the word and its reading');
await page.locator('h1').click(); // close the card left open by the check above, so the article shot shows the readings
await page.screenshot({ path: join(outDir, 'article-furigana.png') });
const rubyWord = page.locator('.wordtide-word[data-reading]').first();
const expectTarget = await rubyWord.getAttribute('data-target');
const expectReading = await rubyWord.getAttribute('data-reading');
await rubyWord.click();
await page.waitForTimeout(200);
const cardTarget = await page.locator('wordtide-card .target').textContent();
const cardReading = await page.locator('wordtide-card .reading').textContent();
if (cardTarget !== expectTarget || cardReading !== expectReading) fail(`card showed "${cardTarget}" / "${cardReading}", wanted "${expectTarget}" / "${expectReading}"`);
await page.screenshot({ path: join(outDir, 'word-card-furigana.png') });
await ext.screenshot({ path: join(outDir, 'popup-furigana.png') });
await ext.uncheck('#furigana');
await page.waitForFunction(() => !document.querySelector('.wordtide-word ruby'), null, { timeout: 5000 }).catch(() => fail('turning furigana off left the readings on the page'));

await ext.selectOption('#pack', 'en-es');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'es', null, { timeout: 5000 }).catch(() => fail('page did not switch back to Spanish'));
await ext.locator('#furigana-row').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('furigana switch still shown for Spanish'));
await ext.locator('#variantRow').waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('Spanish variety hidden for Spanish'));
const everyLang = (lang) => [...document.querySelectorAll('.wordtide-word')].length > 0 && [...document.querySelectorAll('.wordtide-word')].every((el) => el.lang === lang);
await ext.selectOption('#variant', 'es');
await page.waitForFunction(everyLang, 'es-ES', { timeout: 5000 }).catch(() => fail('Spain did not tag every swapped word es-ES'));
await ext.selectOption('#variant', 'latam');
await page.waitForFunction(everyLang, 'es-419', { timeout: 5000 }).catch(() => fail('Latin America did not tag every swapped word es-419'));
await ext.selectOption('#variant', '');
await page.waitForFunction(everyLang, 'es', { timeout: 5000 }).catch(() => fail('clearing the variety did not restore lang es'));

// Options page: sites, words, export and import.
const options = await context.newPage();
await options.setViewportSize({ width: 900, height: 1320 });
await options.goto(`chrome-extension://${id}/options.html`);
await options.waitForSelector('#known button');
await options.locator('#variantRow').waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('Spanish variety hidden on the settings page'));
await options.screenshot({ path: join(outDir, 'options.png') });
await options.emulateMedia({ colorScheme: 'dark' });
await options.screenshot({ path: join(outDir, 'options-dark.png') });
await options.emulateMedia({ colorScheme: 'light' });

await options.fill('#site-input', 'not a site');
await options.click('#add-site button');
if (!(await options.textContent('#site-status'))?.includes('not a site name')) fail('options accepted a bad site name');
await options.fill('#site-input', `http://localhost:1/anything`);
await options.click('#add-site button');
await options.waitForSelector('#sites button');
await page.waitForFunction(() => !document.querySelector('.wordtide-word'), null, { timeout: 5000 }).catch(() => fail('page still swapped after turning the site off in options'));
console.log('site turned off in options: page restored');
await options.click('#sites button');
await page.waitForSelector('.wordtide-word', { timeout: 5000 }).catch(() => fail('page did not swap again after removing the site'));
console.log('site removed in options: swaps are back');

const knownBefore = await options.$$eval('#known button', (b) => b.map((x) => x.textContent.replace(' ×', '')));
if (!knownBefore.includes(source)) fail(`"${source}" missing from the known list`);
await options.locator('#known button', { hasText: source }).first().click();
await options.waitForFunction((w) => ![...document.querySelectorAll('#known button')].some((b) => b.textContent.includes(w)), source, { timeout: 5000 }).catch(() => fail('word mark was not taken back'));
console.log(`"${source}" taken back in options`);
await options.locator('#known button').first().waitFor({ state: 'detached', timeout: 1000 }).catch(() => {});

// A page that is already open follows marks made elsewhere, and marking on the page does not reshuffle the other swaps.
await page.bringToFront();
await page.waitForSelector('.wordtide-word');
const before = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
const w2 = before[0];
await page.locator('.wordtide-word').first().click();
await page.locator('wordtide-card button.known').click();
await page.waitForTimeout(500);
const after = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
if (after.join() !== before.filter((w) => w !== w2).join()) fail(`marking "${w2}" changed other swaps: ${before.join()} -> ${after.join()}`);
await options.locator('#known button', { hasText: w2 }).first().click();
await page.waitForSelector(`.wordtide-word[data-source="${w2}"]`, { timeout: 5000 }).catch(() => fail(`"${w2}" did not come back on the open page after taking its mark back`));
console.log(`"${w2}" taken back in options: the open page swapped it again`);

// Two settings changed in the same instant both stick.
await options.evaluate(() => {
  const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change')); };
  set('pack', 'en-ja');
  set('level', '4');
});
await options.waitForTimeout(500);
const quick = await ext.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
if (quick.pack !== 'en-ja' || quick.levels['en-ja'] !== 4) fail(`quick changes lost one: ${JSON.stringify(quick)}`);
else console.log('two quick changes in options both saved');
await options.evaluate(() => { const el = document.getElementById('pack'); el.value = 'en-es'; el.dispatchEvent(new Event('change')); });
await options.waitForTimeout(500);

await ext.check('#enabled');
await options.reload();
const [download] = await Promise.all([options.waitForEvent('download'), options.click('#export')]);
const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
if (exported.app !== 'wordtide' || exported.version !== 1 || !exported.progress['en-es']) fail('export file looks wrong');
else console.log(`exported ${download.suggestedFilename()}`);

options.on('dialog', (d) => d.accept());
const bad = join(mkdtempSync(join(tmpdir(), 'wordtide-import-')), 'bad.json');
writeFileSync(bad, '{"hello":1}');
await options.setInputFiles('#import-file', bad);
await options.waitForFunction(() => document.getElementById('data-status').classList.contains('error'), null, { timeout: 5000 }).catch(() => fail('a bad import file was not refused'));
console.log(`bad import refused: ${await options.textContent('#data-status')}`);

exported.progress['en-es'] = { house: 'known', dog: 'learning' };
const good = join(mkdtempSync(join(tmpdir(), 'wordtide-import-')), 'good.json');
writeFileSync(good, JSON.stringify(exported));
await options.setInputFiles('#import-file', good);
await options.waitForFunction(() => document.getElementById('learning').textContent.includes('dog'), null, { timeout: 5000 }).catch(() => fail('import did not show the imported words'));
await options.screenshot({ path: join(outDir, 'options-imported.png') });
console.log('import replaced the word marks');

// One search filters both lists. A miss shows the empty message; a hit leaves the take-back button.
const query = options.locator('#word-query');
const labelled = await query.evaluate((input) => input.labels?.[0]?.textContent === 'Search your words');
if (!labelled) fail('the word search box has no label');
await query.focus();
await options.keyboard.type('zzz');
const listsEmpty = () => {
  const empty = (id) => {
    const list = document.getElementById(id);
    return list.children.length === 0 && getComputedStyle(list, '::after').content.includes('None yet');
  };
  return empty('known') && empty('learning')
    && document.getElementById('known-count').textContent === '0'
    && document.getElementById('learning-count').textContent === '0';
};
await options.waitForFunction(listsEmpty, null, { timeout: 5000 }).catch(() => fail('a search with no match did not show the empty message'));
for (let i = 0; i < 3; i++) await options.keyboard.press('Backspace');
await options.keyboard.type('do');
await options.waitForFunction(() => {
  const learning = [...document.querySelectorAll('#learning button')].map((b) => b.textContent);
  return learning.join() === 'dog'
    && document.querySelectorAll('#known button').length === 0
    && document.getElementById('known-count').textContent === '0'
    && document.getElementById('learning-count').textContent === '1';
}, null, { timeout: 5000 }).catch(() => fail('search did not narrow both word lists'));
await options.screenshot({ path: join(outDir, 'options-search.png') });
await options.emulateMedia({ colorScheme: 'dark' });
await options.screenshot({ path: join(outDir, 'options-search-dark.png') });
await options.emulateMedia({ colorScheme: 'light' });
await options.locator('#learning button', { hasText: 'dog' }).click();
await options.waitForFunction(() => document.querySelectorAll('#learning button').length === 0, null, { timeout: 5000 }).catch(() => fail('take-back did not work while the list was filtered'));
await query.fill('');
await options.waitForFunction(() => {
  const known = [...document.querySelectorAll('#known button')].map((b) => b.textContent);
  return known.includes('house') && document.querySelectorAll('#learning button').length === 0;
}, null, { timeout: 5000 }).catch(() => fail('clearing the search did not bring the remaining words back'));
console.log('word search filters both lists');

await options.click('#reset');
await options.waitForFunction(() => document.getElementById('known-count').textContent === '0', null, { timeout: 5000 }).catch(() => fail('reset did not clear the words'));
console.log('reset cleared the words');

// Welcome page: opened by the install, with a live demo.
const welcome = context.pages().find((p) => p.url().endsWith('/welcome.html'));
if (!welcome) fail('no welcome page opened on install');
else {
  await welcome.setViewportSize({ width: 900, height: 1000 });
  await welcome.bringToFront();
  await welcome.waitForSelector('#demo .wordtide-word');
  const demoWords = () => welcome.$$eval('#demo .wordtide-word', (els) => els.map((el) => el.textContent));
  const level1 = await demoWords();
  await welcome.screenshot({ path: join(outDir, 'welcome.png') });
  await welcome.check('input[name="know"][value="3"]');
  await welcome.waitForFunction((before) => [...document.querySelectorAll('#demo .wordtide-word')].map((e) => e.textContent).join() !== before, level1.join());
  await welcome.selectOption('#pack', 'en-ja');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'ja');
  const jaDemo = await demoWords();
  console.log(`welcome demo: ${level1.join(', ')} | level 3 Japanese: ${jaDemo.join(', ')}`);
  if (level1.length < 3 || jaDemo.length < 3) fail('welcome demo has too few swaps');
  await welcome.locator('#demo .wordtide-word').first().click();
  if (!(await welcome.locator('wordtide-card .card').isVisible())) fail('card did not open on the welcome page');
  await welcome.screenshot({ path: join(outDir, 'welcome-japanese.png') });
  const demoSource = await welcome.locator('#demo .wordtide-word').first().getAttribute('data-source');
  await welcome.locator('wordtide-card button.known').click();
  if (await welcome.$(`#demo .wordtide-word[data-source="${demoSource}"]`)) fail('marking a word in the welcome demo changed nothing');
  const demoSaved = await ext.evaluate(async () => (await chrome.storage.local.get('progress:en-ja'))['progress:en-ja']);
  if (demoSaved && Object.keys(demoSaved).length) fail(`a mark in the welcome demo was saved: ${JSON.stringify(demoSaved)}`);
  else console.log('welcome demo: a mark shows in the demo and is not saved');
  const saved = await ext.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
  if (saved.pack !== 'en-ja' || saved.levels['en-ja'] !== 3) fail(`welcome choices not saved: ${JSON.stringify(saved)}`);
  await Promise.all([welcome.waitForEvent('close', { timeout: 3000 }), welcome.click('#done')]).catch(() => fail('"Start reading" did not close the welcome tab'));
}

await ext.uncheck('#enabled');
await page.waitForTimeout(500);
if (await page.$('.wordtide-word')) fail('words still swapped after turning off');
else console.log('turning off restores the page');

await context.close();
server.close();
console.log(process.exitCode ? 'FAILED' : `ok, screenshots in ${outDir}`);
