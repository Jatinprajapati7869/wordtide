// Loads the built extension in headless Chromium (or Firefox with --firefox),
// opens a sample article, and checks that words are swapped, the card opens from a click and from the
// keyboard, "I know it" works, and the settings page can search the word lists.
// Run after `npm run build`: node scripts/screenshot.mjs [--firefox] [outDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const firefoxMode = process.argv.includes('--firefox');
const outDir = resolve(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'screenshots');
const extension = resolve(firefoxMode ? 'output/firefox-mv3' : 'output/chrome-mv3');
const article = readFileSync('scripts/fixtures/article.html');
const frameHtml = readFileSync('scripts/fixtures/frame.html');
const crossHtml = readFileSync('scripts/fixtures/cross.html');
const embeddedTemplate = readFileSync('scripts/fixtures/embedded.html', 'utf8');
mkdirSync(outDir, { recursive: true });

const crossServer = createServer((_, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(crossHtml);
});
await new Promise((resolve) => crossServer.listen(0, '127.0.0.1', resolve));
const embeddedHtml = embeddedTemplate.replaceAll('__CROSS_SRC__', `http://127.0.0.1:${crossServer.address().port}/cross.html`);

const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (path === '/frame.html') return res.end(frameHtml);
  if (path === '/embedded.html') return res.end(embeddedHtml);
  res.end(article);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://localhost:${server.address().port}/`;

if (firefoxMode) {
  try {
    const { runFirefoxCheck } = await import('./screenshot-firefox.mjs');
    await runFirefoxCheck({ outDir, extension, url });
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    server.close();
    crossServer.close();
  }
  process.exit(process.exitCode ?? 0);
}

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wordtide-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 900, height: 900 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
// Headless Chromium often has no OS voices. Seed getVoices so the card's speaker button can show.
await context.addInitScript(() => {
  const voices = [
    { lang: 'es-ES', name: 'Spanish', voiceURI: 'es-ES', default: true, localService: true },
    { lang: 'es-MX', name: 'Spanish Mexico', voiceURI: 'es-MX', default: false, localService: true },
    { lang: 'pt-BR', name: 'Portuguese Brazil', voiceURI: 'pt-BR', default: false, localService: true },
    { lang: 'pt-PT', name: 'Portuguese Portugal', voiceURI: 'pt-PT', default: false, localService: true },
    { lang: 'ja-JP', name: 'Japanese', voiceURI: 'ja-JP', default: false, localService: true },
    { lang: 'de-DE', name: 'German', voiceURI: 'de-DE', default: false, localService: true },
    { lang: 'fr-FR', name: 'French', voiceURI: 'fr-FR', default: false, localService: true },
    { lang: 'it-IT', name: 'Italian', voiceURI: 'it-IT', default: false, localService: true },
    { lang: 'nl-NL', name: 'Dutch', voiceURI: 'nl-NL', default: false, localService: true },
  ];
  const patch = () => {
    try {
      if (!window.speechSynthesis) return;
      Object.defineProperty(window.speechSynthesis, 'getVoices', { configurable: true, value: () => voices });
    } catch { /* native getter */ }
  };
  patch();
  window.addEventListener('load', patch);
});
const probe = await context.newPage();
await probe.goto('chrome://extensions');
await probe.waitForFunction(async () => (await chrome.management.getAll()).some((e) => e.name.startsWith('wordtide')), null, { timeout: 10_000 });
const id = await probe.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name.startsWith('wordtide'))?.id);
await probe.close();
if (!id) throw new Error('could not find the wordtide extension id');
const origin = `chrome-extension://${id}`;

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
await page.emulateMedia({ colorScheme: 'dark' });
await page.screenshot({ path: join(outDir, 'article-swapped-dark.png') });
await page.emulateMedia({ colorScheme: 'light' });

const kbWord = page.locator('.wordtide-word').nth(1);
const kbAttrs = await kbWord.evaluate((el) => ({
  tab: el.tabIndex,
  popup: el.getAttribute('aria-haspopup'),
  role: el.getAttribute('role'),
}));
if (kbAttrs.tab !== 0 || kbAttrs.popup !== 'dialog' || kbAttrs.role !== 'button') {
  fail(`swapped word a11y attrs were ${JSON.stringify(kbAttrs)}`);
}
await kbWord.evaluate((el) => el.focus({ focusVisible: true }));
await page.screenshot({ path: join(outDir, 'word-focus.png') });
await kbWord.press('Enter');
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open from Enter');
const kbFocus = await page.evaluate(() => document.querySelector('wordtide-card')?.shadowRoot?.activeElement?.className);
if (kbFocus !== 'known') fail(`focus was "${kbFocus}" after opening from the keyboard, wanted the known button`);
const kbLabel = await page.locator('wordtide-card .card').getAttribute('aria-label');
if (!kbLabel?.startsWith('Wordtide:')) fail(`dialog aria-label was "${kbLabel}"`);
await page.screenshot({ path: join(outDir, 'word-card-keyboard.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
if (await page.locator('wordtide-card .card').isVisible()) fail('Escape did not close the card');
const kbBack = await kbWord.evaluate((el) => document.activeElement === el);
if (!kbBack) fail('Escape did not return focus to the word');
await kbWord.press(' ');
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open from Space');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
if (await page.locator('wordtide-card .card').isVisible()) fail('Escape did not close the card after Space');
console.log('keyboard: Enter and Space open the card, Escape closes it and returns focus');

const sourcesBefore = await page.$$eval('.wordtide-word', (els) => els.map((el) => el.dataset.source));
const first = page.locator('.wordtide-word').first();
const source = await first.getAttribute('data-source');
await first.click();
await page.waitForTimeout(200);
await page.screenshot({ path: join(outDir, 'word-card.png') });
await page.emulateMedia({ colorScheme: 'dark' });
await page.screenshot({ path: join(outDir, 'word-card-dark.png') });
await page.emulateMedia({ colorScheme: 'light' });
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open on click');
const speakBtn = page.locator('wordtide-card button.speak');
if (await speakBtn.isVisible()) {
  const speakLabel = await speakBtn.getAttribute('aria-label');
  if (!speakLabel?.startsWith('Pronounce ')) fail(`pronounce button has no accessible name: ${speakLabel}`);
  const cardErrors = [];
  const onCardError = (err) => cardErrors.push(String(err));
  page.on('pageerror', onCardError);
  await speakBtn.click();
  await page.waitForTimeout(200);
  page.off('pageerror', onCardError);
  if (cardErrors.length) fail(`pronounce click threw: ${cardErrors.join(' | ')}`);
  else console.log(`pronounce button visible (${speakLabel})`);
} else {
  console.log('pronounce button hidden (this browser has no matching voice)');
}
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

// Popup: raise the level, and check the article follows.
const ext = await context.newPage();
await ext.goto(`${origin}/popup.html`);
await ext.setViewportSize({ width: 340, height: 600 });
await ext.waitForFunction(() => document.getElementById('known')?.textContent === '1');
const todaySeen = await ext.evaluate(() => Number(document.getElementById('today-seen')?.textContent));
const weekSeen = await ext.evaluate(() => Number(document.getElementById('week-seen')?.textContent));
const weekKnown = await ext.evaluate(() => document.getElementById('week-known')?.textContent);
const todayBar = await ext.evaluate(() => document.querySelector('#bars .today i')?.getBoundingClientRect().height ?? 0);
if (!(todaySeen >= 1) || !(weekSeen >= todaySeen) || weekKnown !== '1' || !(todayBar > 3)) {
  fail(`popup activity was today ${todaySeen} seen, week ${weekSeen} seen / ${weekKnown} known, today's bar ${todayBar}px`);
} else console.log(`popup activity today ${todaySeen} seen, week ${weekSeen} seen / ${weekKnown} known, today's bar ${todayBar}px`);
const popupWidth = await ext.evaluate(() => parseFloat(getComputedStyle(document.documentElement).width));
if (popupWidth < 339 || popupWidth > 341) fail(`popup html width is ${popupWidth}px, not 340px`);
else console.log(`popup html width ${popupWidth}px`);
const onName = await ext.locator('#enabled').getAttribute('aria-label');
if (onName !== 'wordtide is on') fail(`popup On checkbox aria-label was "${onName}"`);
const statsRole = await ext.locator('.stats').getAttribute('role');
if (statsRole !== 'status') fail(`popup stats role was "${statsRole}"`);
await ext.locator('#pack').evaluate((el) => el.focus({ focusVisible: true }));
const popupFocus = await ext.locator('#pack').evaluate((el) => getComputedStyle(el).outlineColor);
if (popupFocus !== 'rgb(15, 118, 110)') fail(`popup light focus outline was ${popupFocus}, wanted teal`);
await ext.emulateMedia({ colorScheme: 'dark' });
await ext.locator('#pack').evaluate((el) => el.focus({ focusVisible: true }));
const popupFocusDark = await ext.locator('#pack').evaluate((el) => getComputedStyle(el).outlineColor);
if (popupFocusDark !== 'rgb(45, 212, 191)') fail(`popup dark focus outline was ${popupFocusDark}, wanted teal`);
await ext.emulateMedia({ colorScheme: 'light' });
console.log('popup keyboard focus ring and names');
const commandNames = await ext.evaluate(async () => (await chrome.commands.getAll()).map((c) => c.name));
if (!commandNames.includes('toggle')) fail(`toggle command missing; have ${commandNames.join(', ') || 'none'}`);
await ext.check('input[name="level"][value="3"]');
await ext.screenshot({ path: join(outDir, 'popup.png') });
await ext.emulateMedia({ colorScheme: 'dark' });
await ext.screenshot({ path: join(outDir, 'popup-dark.png') });
await ext.emulateMedia({ colorScheme: 'light' });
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
await ext.setViewportSize({ width: 340, height: 600 });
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

// German: nouns keep their capital. There is no kana reading and no Spanish variety.
await ext.selectOption('#pack', 'en-de');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'de', null, { timeout: 5000 }).catch(() => fail('page did not switch to German'));
const de = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}`));
console.log(`german swapped ${de.length}: ${de.join(', ')}`);
if (de.length < 3) fail('expected at least 3 German swaps');
const bareNoun = de.some((line) => /→[A-ZÄÖÜ][a-zäöüß]+$/.test(line));
if (!bareNoun) fail('expected a capitalised German noun');
await ext.locator('#furigana-row').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('furigana switch still shown for German'));
await ext.locator('#variantRow').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('Spanish variety still shown for German'));
await page.getByText('Sample article for testing wordtide').click();
await page.locator('wordtide-card .card').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('a card from the previous language stayed open'));
await ext.setViewportSize({ width: 340, height: 600 });
await ext.screenshot({ path: join(outDir, 'popup-german.png') });
await page.screenshot({ path: join(outDir, 'article-german.png') });

// French: the bare dictionary word. No reading and no Spanish variety.
await ext.selectOption('#pack', 'en-fr');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'fr', null, { timeout: 5000 }).catch(() => fail('page did not switch to French'));
const fr = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}`));
console.log(`french swapped ${fr.length}: ${fr.join(', ')}`);
if (fr.length < 3) fail('expected at least 3 French swaps');
await ext.locator('#furigana-row').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('furigana switch still shown for French'));
await ext.locator('#variantRow').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('Spanish variety still shown for French'));
await page.locator('.wordtide-word').first().click();
await page.waitForTimeout(200);
if (await page.locator('wordtide-card .reading').isVisible()) fail('French card showed a reading');
const frenchTarget = await page.locator('wordtide-card .target').textContent();
const frenchSource = await page.locator('.wordtide-word').first().getAttribute('data-target');
if (frenchTarget !== frenchSource) fail(`French card showed "${frenchTarget}", wanted "${frenchSource}"`);
await ext.setViewportSize({ width: 340, height: 600 });
await ext.screenshot({ path: join(outDir, 'popup-french.png') });
await page.getByText('Sample article for testing wordtide').click();
await page.locator('wordtide-card .card').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('French card stayed open'));
await page.screenshot({ path: join(outDir, 'article-french.png') });

// Italian: the bare dictionary word, like French. No reading and no Spanish variety.
await ext.selectOption('#pack', 'en-it');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'it', null, { timeout: 5000 }).catch(() => fail('page did not switch to Italian'));
const it = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}`));
console.log(`italian swapped ${it.length}: ${it.join(', ')}`);
if (it.length < 3) fail('expected at least 3 Italian swaps');
await ext.locator('#furigana-row').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('furigana switch still shown for Italian'));
await ext.locator('#variantRow').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('Spanish variety still shown for Italian'));
await ext.setViewportSize({ width: 340, height: 600 });
await ext.screenshot({ path: join(outDir, 'popup-italian.png') });
await page.screenshot({ path: join(outDir, 'article-italian.png') });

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

// Dutch: use the popup to switch languages and check the article and card.
await ext.selectOption('#pack', 'en-nl');
await page.waitForFunction(everyLang, 'nl', { timeout: 5000 }).catch(() => fail('page did not switch to Dutch'));
await ext.locator('#variantRow').waitFor({ state: 'hidden', timeout: 5000 });
await page.locator('.wordtide-word').first().click();
await page.locator('wordtide-card .card').waitFor({ state: 'visible', timeout: 5000 });
console.log('Dutch article pronunciation:', (await page.locator('wordtide-card button.speak').isVisible()) ? 'voice available' : 'no voice in this test browser');
await page.keyboard.press('Escape');
await page.locator('wordtide-card .card').waitFor({ state: 'hidden', timeout: 5000 });

// Portuguese: Brazil is the default, Portugal is a choice, and the picker follows the language.
await ext.selectOption('#pack', 'en-pt');
await page.waitForFunction(everyLang, 'pt-BR', { timeout: 5000 }).catch(() => fail('page did not switch to Brazilian Portuguese'));
const pt = await page.$$eval('.wordtide-word', (els) => els.map((el) => `${el.dataset.original}→${el.textContent}`));
console.log(`portuguese swapped ${pt.length}: ${pt.join(', ')}`);
if (pt.length < 3) fail('expected at least 3 Portuguese swaps');
await ext.locator('#furigana-row').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('furigana switch still shown for Portuguese'));
await ext.locator('#variantRow').waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('Portuguese variety hidden for Portuguese'));
const ptChoices = await ext.$$eval('#variant option', (options) => options.map((option) => option.value).join());
if (ptChoices !== 'br,pt') fail(`Portuguese variety offered "${ptChoices}"`);
await ext.selectOption('#variant', 'pt');
await page.waitForFunction(everyLang, 'pt-PT', { timeout: 5000 }).catch(() => fail('Portugal did not tag every swapped word pt-PT'));
await ext.selectOption('#variant', 'br');
await page.waitForFunction(everyLang, 'pt-BR', { timeout: 5000 }).catch(() => fail('Brazil did not tag every swapped word pt-BR'));
await ext.setViewportSize({ width: 340, height: 600 });
await ext.screenshot({ path: join(outDir, 'popup-portuguese.png') });
await page.screenshot({ path: join(outDir, 'article-portuguese.png') });

await ext.selectOption('#pack', 'en-es');
await page.waitForFunction(everyLang, 'es', { timeout: 5000 }).catch(() => fail('page did not switch back to Spanish after Portuguese'));
const esChoices = await ext.$$eval('#variant option', (options) => options.map((option) => option.value).join());
if (esChoices !== ',es,latam') fail(`Spanish variety offered "${esChoices}"`);

// Options page: sites, words, export and import.
const options = await context.newPage();
await options.setViewportSize({ width: 900, height: 1860 });
await options.goto(`${origin}/options.html`);
await options.waitForSelector('#known button');
if (!(await options.locator('#pack option[value=en-nl]').count())) fail('Dutch missing from settings');
const siteDescribed = await options.locator('#site-input').getAttribute('aria-describedby');
if (siteDescribed !== 'sites-hint') fail(`site field aria-describedby was "${siteDescribed}"`);
const knownName = await options.locator('#known button').first().getAttribute('aria-label');
if (!knownName?.startsWith('Take back the mark on')) fail(`known chip aria-label was "${knownName}"`);
await options.locator('#variantRow').waitFor({ state: 'visible', timeout: 5000 }).catch(() => fail('Spanish variety hidden on the settings page'));
if (await options.locator('#sync').isChecked()) fail('sync starts on');
else console.log('sync starts off');
if (!(await options.locator('#sync-marks').isDisabled())) fail('marks sync is enabled before settings sync');
if (await options.locator('#sync-marks').isChecked()) fail('marks sync starts on');
else console.log('marks sync starts off and disabled');
await options.screenshot({ path: join(outDir, 'options.png') });
await options.emulateMedia({ colorScheme: 'dark' });
await options.screenshot({ path: join(outDir, 'options-dark.png') });
await options.emulateMedia({ colorScheme: 'light' });

await options.check('#sync');
await options.waitForFunction(() => document.getElementById('sync-status')?.textContent?.includes('On.'), null, { timeout: 5000 }).catch(() => fail('settings sync did not turn on'));
if (await options.locator('#sync-marks').isDisabled()) fail('marks sync stayed disabled after settings sync on');
await options.check('#sync-marks');
await options.waitForFunction(() => document.getElementById('sync-status')?.textContent?.includes('Word marks'), null, { timeout: 5000 }).catch(() => fail('marks sync did not turn on'));
const syncArea = await ext.evaluate(async () => chrome.storage.sync.get(null));
if (!syncArea.settings) fail('settings were not copied to sync');
if (!Object.keys(syncArea).some((key) => key.startsWith('p:'))) fail(`marks were not copied to sync: ${Object.keys(syncArea).join(', ')}`);
else console.log(`sync keys: ${Object.keys(syncArea).sort().join(', ')}`);
await options.uncheck('#sync-marks');
await options.waitForFunction(() => document.getElementById('sync-status')?.textContent?.includes('Word marks stay'), null, { timeout: 5000 }).catch(() => fail('marks sync did not turn off'));
await options.uncheck('#sync');
await options.waitForFunction(() => document.getElementById('sync-status')?.textContent?.includes('Nothing new is copied'), null, { timeout: 5000 }).catch(() => fail('settings sync did not turn off'));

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

const knownBefore = await options.$$eval('#known li strong', (b) => b.map((x) => x.textContent));
if (!knownBefore.includes(source)) fail(`"${source}" missing from the known list`);
await options.locator('#known li', { hasText: source }).first().getByRole('button').click();
await options.waitForFunction((w) => ![...document.querySelectorAll('#known li strong')].some((b) => b.textContent === w), source, { timeout: 5000 }).catch(() => fail('word mark was not taken back'));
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
await options.locator('#known li', { hasText: w2 }).first().getByRole('button').click();
await page.waitForSelector(`.wordtide-word[data-source="${w2}"]`, { timeout: 5000 }).catch(() => fail(`"${w2}" did not come back on the open page after taking its mark back`));
console.log(`"${w2}" taken back in options: the open page swapped it again`);

// Two settings changed in the same instant both stick.
await options.evaluate(() => {
  const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('change')); };
  set('pack', 'en-ja');
  document.querySelector('input[name="level"][value="4"]').click();
});
await options.waitForTimeout(500);
const quick = await ext.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).storage.local.get('settings')).settings);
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

// Review list: the popup counts due words, and the review page walks through them with the keyboard-reachable buttons.
await ext.reload();
await ext.waitForFunction(() => document.getElementById('due-count')?.textContent === '1' && !document.getElementById('review')?.hidden, null, { timeout: 5000 }).catch(() => fail('popup did not offer 1 word to review'));
await ext.screenshot({ path: join(outDir, 'popup-review.png') });
const review = await context.newPage();
await review.setViewportSize({ width: 900, height: 520 });
await review.goto(`${origin}/review.html`);
await review.waitForSelector('#review .target');
const reviewLang = await review.locator('#review .target').getAttribute('lang');
if (reviewLang !== 'es') fail(`review word lang was "${reviewLang}", not es`);
if (await review.locator('#review .answer').isVisible()) fail('review showed the English before "Show answer"');
await review.screenshot({ path: join(outDir, 'review-front.png') });
await review.locator('#review button', { hasText: 'Show answer' }).click();
if ((await review.locator('#review .answer').textContent()) !== 'dog') fail('review answer was not "dog"');
const focusedGrade = await review.evaluate(() => document.activeElement?.textContent);
if (focusedGrade !== 'Got it') fail(`focus after "Show answer" was "${focusedGrade}", not "Got it"`);
await review.screenshot({ path: join(outDir, 'review.png') });
await review.emulateMedia({ colorScheme: 'dark' });
await review.screenshot({ path: join(outDir, 'review-dark.png') });
await review.emulateMedia({ colorScheme: 'light' });
await review.keyboard.press('Enter');
await review.waitForSelector('#review .summary');
const scheduled = await ext.evaluate(async () => (await chrome.storage.local.get('review:en-es'))['review:en-es']);
if (scheduled?.dog?.box !== 1 || !(scheduled.dog.due > Date.now())) fail(`review did not schedule "dog": ${JSON.stringify(scheduled)}`);
await ext.reload();
await ext.waitForFunction(() => document.getElementById('review')?.hidden === true, null, { timeout: 5000 }).catch(() => fail('popup review button stayed on after the only word was reviewed'));
await review.close();
console.log('review list: popup count, reveal, "Got it" with the keyboard, schedule saved');

// One search filters both lists. A miss shows "No matches"; a hit leaves the take-back button.
const query = options.locator('#word-query');
const labelled = await query.evaluate((input) => input.labels?.[0]?.textContent === 'Search your words');
if (!labelled) fail('the word search box has no label');
await query.focus();
await options.keyboard.type('zzz');
const listsEmpty = () => {
  const empty = (id) => {
    const list = document.getElementById(id);
    return list.children.length === 0 && getComputedStyle(list, '::after').content.includes('No matches');
  };
  // Showing all, the two lists share one message, under the second list.
  return document.getElementById('known').children.length === 0 && empty('learning')
    && document.getElementById('known-count').textContent === '0'
    && document.getElementById('learning-count').textContent === '0';
};
await options.waitForFunction(listsEmpty, null, { timeout: 5000 }).catch(() => fail('a search with no match did not show the empty message'));
for (let i = 0; i < 3; i++) await options.keyboard.press('Backspace');
await options.keyboard.type('do');
await options.waitForFunction(() => {
  const learning = [...document.querySelectorAll('#learning li strong')].map((b) => b.textContent);
  return learning.join() === 'dog'
    && document.querySelectorAll('#known li').length === 0
    && document.getElementById('known-count').textContent === '0'
    && document.getElementById('learning-count').textContent === '1';
}, null, { timeout: 5000 }).catch(() => fail('search did not narrow both word lists'));
await options.screenshot({ path: join(outDir, 'options-search.png') });
await options.emulateMedia({ colorScheme: 'dark' });
await options.screenshot({ path: join(outDir, 'options-search-dark.png') });
await options.emulateMedia({ colorScheme: 'light' });
await options.locator('#learning li', { hasText: 'dog' }).getByRole('button').click();
await options.waitForFunction(() => document.querySelectorAll('#learning li').length === 0, null, { timeout: 5000 }).catch(() => fail('take-back did not work while the list was filtered'));
await query.fill('');
await options.waitForFunction(() => {
  const known = [...document.querySelectorAll('#known li strong')].map((b) => b.textContent);
  return known.includes('house') && document.querySelectorAll('#learning li').length === 0;
}, null, { timeout: 5000 }).catch(() => fail('clearing the search did not bring the remaining words back'));
console.log('word search filters both lists');
const shown = () => options.evaluate(() => ['known', 'learning'].filter((id) => getComputedStyle(document.getElementById(id)).display !== 'none').join());
await options.check('input[name="show"][value="learning"]');
if (await shown() !== 'learning') fail(`the Still learning filter showed ${await shown()}`);
await options.check('input[name="show"][value="known"]');
if (await shown() !== 'known') fail(`the Known filter showed ${await shown()}`);
await options.check('input[name="show"][value="all"]');
if (await shown() !== 'known,learning') fail(`All showed ${await shown()}`);
console.log('filter chips switch between the word lists');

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
  await welcome.locator('#demo .wordtide-word').first().click();
  await welcome.waitForTimeout(200);
  const welcomeSpeak = welcome.locator('wordtide-card button.speak');
  if (!(await welcomeSpeak.isVisible())) fail('pronounce button hidden on the welcome page');
  const welcomeLabel = await welcomeSpeak.getAttribute('aria-label');
  if (!welcomeLabel?.startsWith('Pronounce ')) fail(`welcome pronounce button has no accessible name: ${welcomeLabel}`);
  else console.log(`welcome pronounce button visible (${welcomeLabel})`);
  await welcome.screenshot({ path: join(outDir, 'welcome-card.png') });
  await welcome.locator('h1').click();
  await welcome.locator('wordtide-card .card').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => fail('welcome card stayed open'));
  await welcome.check('input[name="know"][value="3"]');
  await welcome.waitForFunction((before) => [...document.querySelectorAll('#demo .wordtide-word')].map((e) => e.textContent).join() !== before, level1.join());
  await welcome.selectOption('#pack', 'en-ja');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'ja');
  const jaDemo = await demoWords();
  console.log(`welcome demo: ${level1.join(', ')} | level 3 Japanese: ${jaDemo.join(', ')}`);
  if (level1.length < 3 || jaDemo.length < 3) fail('welcome demo has too few swaps');
  await welcome.selectOption('#pack', 'en-de');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'de');
  const deDemo = await demoWords();
  console.log(`welcome demo German: ${deDemo.join(', ')}`);
  if (deDemo.length < 3) fail('welcome demo has too few German swaps');
  await welcome.screenshot({ path: join(outDir, 'welcome-german.png') });
  await welcome.selectOption('#pack', 'en-pt');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'pt-BR');
  const ptDemo = await demoWords();
  console.log(`welcome demo Portuguese: ${ptDemo.join(', ')}`);
  if (ptDemo.length < 3) fail('welcome demo has too few Portuguese swaps');
  await welcome.screenshot({ path: join(outDir, 'welcome-portuguese.png') });
  await welcome.selectOption('#pack', 'en-fr');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'fr');
  const frDemo = await demoWords();
  console.log(`welcome demo French: ${frDemo.join(', ')}`);
  if (frDemo.length < 3) fail('welcome demo has too few French swaps');
  await welcome.screenshot({ path: join(outDir, 'welcome-french.png') });
  await welcome.selectOption('#pack', 'en-it');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'it');
  const itDemo = await demoWords();
  console.log(`welcome demo Italian: ${itDemo.join(', ')}`);
  if (itDemo.length < 3) fail('welcome demo has too few Italian swaps');
  await welcome.screenshot({ path: join(outDir, 'welcome-italian.png') });
  await welcome.selectOption('#pack', 'en-nl');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'nl');
  if ((await demoWords()).length < 3) fail('welcome demo has too few Dutch swaps');
  // The welcome demo shares the voice fixture's world; the article content script does not.
  await welcome.locator('#demo .wordtide-word').first().click();
  await welcomeSpeak.waitFor({ state: 'visible', timeout: 5000 });
  if (!(await welcomeSpeak.getAttribute('aria-label'))?.startsWith('Pronounce ')) fail('Dutch pronounce button has no accessible name');
  await welcome.locator('h1').click();
  await welcome.locator('wordtide-card .card').waitFor({ state: 'hidden', timeout: 5000 });
  await welcome.selectOption('#pack', 'en-ja');
  await welcome.waitForFunction(() => document.querySelector('#demo .wordtide-word')?.lang === 'ja');
  await welcome.locator('#demo .wordtide-word').first().click();
  if (!(await welcome.locator('wordtide-card .card').isVisible())) fail('card did not open on the welcome page');
  if (!(await welcome.locator('wordtide-card button.speak').isVisible())) fail('pronounce button hidden on the Japanese welcome card');
  await welcome.screenshot({ path: join(outDir, 'welcome-japanese.png') });
  const demoSource = await welcome.locator('#demo .wordtide-word').first().getAttribute('data-source');
  await welcome.locator('wordtide-card button.known').click();
  if (await welcome.$(`#demo .wordtide-word[data-source="${demoSource}"]`)) fail('marking a word in the welcome demo changed nothing');
  const demoSaved = await ext.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).storage.local.get('progress:en-ja'))['progress:en-ja']);
  if (demoSaved && Object.keys(demoSaved).length) fail(`a mark in the welcome demo was saved: ${JSON.stringify(demoSaved)}`);
  else console.log('welcome demo: a mark shows in the demo and is not saved');
  const saved = await ext.evaluate(async () => (await (globalThis.browser ?? globalThis.chrome).storage.local.get('settings')).settings);
  if (saved.pack !== 'en-ja' || saved.levels['en-ja'] !== 3) fail(`welcome choices not saved: ${JSON.stringify(saved)}`);
  await Promise.all([welcome.waitForEvent('close', { timeout: 3000 }), welcome.click('#done')]).catch(() => fail('"Start reading" did not close the welcome tab'));
}

// A same-origin frame and an open shadow root get swaps. A closed shadow root and a cross-origin frame do not.
await ext.selectOption('#pack', 'en-es');
await ext.check('input[name="level"][value="1"]');
await ext.check('input[name="density"][value="high"]');
await ext.waitForFunction(async () => {
  const settings = (await (globalThis.browser ?? globalThis.chrome).storage.local.get('settings')).settings;
  return settings.pack === 'en-es' && settings.levels['en-es'] === 1 && settings.density === 'high';
});
const embeddedErrors = [];
const onPageError = (err) => embeddedErrors.push(String(err));
page.on('pageerror', onPageError);
await page.goto(`${url}embedded.html`);
await page.waitForFunction(() => {
  const word = document.getElementById('open-host')?.shadowRoot?.querySelector('.wordtide-word');
  return word?.lang === 'es';
}, null, { timeout: 10_000 }).catch(() => fail('open shadow root was not swapped'));
const shadowFields = await page.evaluate(() => {
  const root = document.getElementById('open-host').shadowRoot;
  return {
    swaps: root.querySelectorAll('.wordtide-word').length,
    code: root.querySelector('code').textContent,
    input: root.querySelector('input').value,
    edit: root.querySelector('#shadow-edit').textContent,
  };
});
if (shadowFields.swaps < 1) fail('open shadow root has no swaps');
if (shadowFields.code !== 'const house = 1') fail(`swapped code inside a shadow root: ${shadowFields.code}`);
if (shadowFields.input !== 'house and garden') fail('changed an input inside a shadow root');
if (shadowFields.edit !== 'house') fail('changed editable text inside a shadow root');
else console.log(`open shadow swaps: ${shadowFields.swaps}`);
const shadowWord = page.locator('#open-host').locator('.wordtide-word').first();
await shadowWord.press('Enter');
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open from the keyboard for a shadow word');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
if (await page.locator('wordtide-card .card').isVisible()) fail('Escape did not close the shadow word card');
await shadowWord.click();
await page.waitForTimeout(200);
if (!(await page.locator('wordtide-card .card').isVisible())) fail('card did not open for a shadow word');
else console.log('card opened for a shadow word from the keyboard and the mouse');

const sameFrame = page.frame({ name: 'same' });
if (!sameFrame) fail('same-origin frame did not load');
else {
  await sameFrame.waitForSelector('.wordtide-word', { timeout: 10_000 }).catch(() => fail('same-origin frame was not swapped'));
  const frameFields = await sameFrame.evaluate(() => ({
    code: document.querySelector('code')?.textContent ?? '',
    input: document.querySelector('input')?.value ?? '',
    edit: document.querySelector('[contenteditable]')?.textContent ?? '',
    swaps: document.querySelectorAll('.wordtide-word').length,
  }));
  if (frameFields.swaps < 1) fail('same-origin frame has no swaps');
  if (frameFields.code !== 'const house = new Room()') fail(`swapped code inside a frame: ${frameFields.code}`);
  if (frameFields.input !== 'house and garden') fail('changed an input inside a frame');
  if (frameFields.edit !== 'house') fail('changed editable text inside a frame');
  else console.log(`same-origin frame swaps: ${frameFields.swaps}`);
  const frameWord = sameFrame.locator('.wordtide-word').first();
  await frameWord.press('Enter');
  await sameFrame.waitForTimeout(200);
  if (!(await sameFrame.locator('wordtide-card .card').isVisible())) fail('card did not open from the keyboard in the frame');
  await sameFrame.locator('wordtide-card .card').press('Escape');
  await sameFrame.waitForTimeout(200);
  if (await sameFrame.locator('wordtide-card .card').isVisible()) fail('Escape did not close the frame card');
  await frameWord.click();
  await sameFrame.waitForTimeout(200);
  if (!(await sameFrame.locator('wordtide-card .card').isVisible())) fail('card did not open in the frame');
  else console.log('card opened in the same-origin frame from the keyboard and the mouse');
}

const closed = await page.evaluate(() => ({
  text: window.__closedRoot.querySelector('#closed-text').textContent,
  swaps: window.__closedRoot.querySelectorAll('.wordtide-word').length,
}));
if (closed.swaps !== 0 || closed.text !== 'The dog slept in the house.') fail(`closed shadow root was changed: ${JSON.stringify(closed)}`);
else console.log('closed shadow root left alone');

const crossFrame = page.frame({ name: 'cross' });
if (!crossFrame) fail('cross-origin frame did not load');
else {
  await crossFrame.waitForSelector('#cross-text', { timeout: 10_000 }).catch(() => fail('cross-origin frame has no text'));
  const crossText = await crossFrame.locator('#cross-text').innerText();
  const crossSwaps = await crossFrame.$$eval('.wordtide-word', (els) => els.length);
  if (crossSwaps !== 0 || crossText !== 'The house across the road.') fail(`cross-origin frame was changed: ${crossSwaps} swaps, text "${crossText}"`);
  else console.log('cross-origin frame left alone');
}
page.off('pageerror', onPageError);
if (embeddedErrors.length) fail(`errors on the embedded page: ${embeddedErrors.join(' | ')}`);
await page.screenshot({ path: join(outDir, 'embedded-swapped.png') });

await ext.uncheck('#enabled');
await page.waitForTimeout(500);
const leftOn = await page.evaluate(() => {
  const shadow = document.getElementById('open-host')?.shadowRoot?.querySelectorAll('.wordtide-word').length ?? 0;
  return shadow + document.querySelectorAll('.wordtide-word').length;
});
const frameLeft = sameFrame ? await sameFrame.$$eval('.wordtide-word', (els) => els.length) : 0;
if (leftOn || frameLeft) fail('words still swapped after turning off');
else console.log('turning off restores the page');

await context.close();
server.close();
crossServer.close();
console.log(process.exitCode ? 'FAILED' : `ok, screenshots in ${outDir}`);
