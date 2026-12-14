// Makes the store images from the built Chrome extension: five 1280x800 screenshots, a 440x280 small promo tile and a 300x300 logo.
// Each screenshot is a real capture of the extension (the sample article with its card, the popup, the settings page)
// placed on a brand background with a short caption. The files are opaque RGB PNGs, which is what Chrome asks for.
// Run after `npm run build`: node scripts/store-assets.mjs [outDir]   (default: docs/store-assets)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const outDir = resolve(process.argv[2] ?? 'docs/store-assets');
const extension = resolve('output/chrome-mv3');
if (!existsSync(join(extension, 'manifest.json'))) {
  console.error('Build the extension first: npm run build');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const article = readFileSync('scripts/fixtures/article.html');
const icon = `data:image/svg+xml;base64,${readFileSync('assets/icon.svg').toString('base64')}`;
const server = createServer((_, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(article);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://localhost:${server.address().port}/`;

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wordtide-store-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 860, height: 560 },
  deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
const probe = await context.newPage();
await probe.goto('chrome://extensions');
await probe.waitForFunction(async () => (await chrome.management.getAll()).some((e) => e.name.startsWith('wordtide')), null, { timeout: 10_000 });
const id = await probe.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name.startsWith('wordtide'))?.id);
await probe.close();
const origin = `chrome-extension://${id}`;

const page = await context.newPage();
await page.goto(url);
await page.waitForSelector('.wordtide-word', { timeout: 10_000 });
await page.mouse.move(0, 0);

const shots = {};
const word = (n) => page.locator('.wordtide-word').nth(n);
const mark = async (n, state) => {
  await word(n).click();
  await page.locator(`wordtide-card button.${state}`).click();
  await page.waitForTimeout(300);
};

// 1. Spanish swaps in the sample article.
shots.article = await page.screenshot();
// 2. The word card.
await word(2).click();
await page.waitForSelector('wordtide-card .card', { state: 'visible' });
await page.waitForTimeout(300);
shots.card = await page.screenshot();
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// Mark a few words so the counts and the word lists are not empty.
await mark(0, 'known');
await mark(0, 'known');
await mark(0, 'known');
await mark(1, 'learning');
await mark(1, 'learning');

const popup = await context.newPage();
await popup.setViewportSize({ width: 340, height: 700 });
await popup.goto(`${origin}/popup.html`);
await popup.waitForFunction(() => document.getElementById('known')?.textContent !== '0');
await popup.check('input[name="level"][value="2"]');
await popup.waitForTimeout(300);
// Cut the picture to the popup's own height, so the store image has no empty strip under it.
await popup.setViewportSize({ width: 340, height: await popup.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height)) });
shots.popup = await popup.screenshot();

const options = await context.newPage();
await options.setViewportSize({ width: 640, height: 1000 });
await options.goto(`${origin}/options.html`);
await options.waitForSelector('#known button');
// Crop the settings page to "Your words" and "Your data", so the text stays readable at store size.
const span = await options.evaluate(() => {
  const top = document.getElementById('h-words').closest('section').getBoundingClientRect().top + scrollY;
  const bottom = document.getElementById('h-data').closest('section').getBoundingClientRect().bottom + scrollY;
  return { top, bottom };
});
shots.options = await options.screenshot({ fullPage: true, clip: { x: 0, y: span.top - 12, width: 640, height: span.bottom - span.top + 24 } });

// 3. Japanese with the reading above each word.
await popup.check('input[name="level"][value="1"]');
await popup.selectOption('#pack', 'en-ja');
await page.waitForFunction(() => document.querySelector('.wordtide-word')?.lang === 'ja', null, { timeout: 5000 });
await popup.check('#furigana');
await page.waitForFunction(() => document.querySelector('.wordtide-word ruby rt'), null, { timeout: 5000 });
// The card fades in, and a tab in the background does not run animations, so bring the article forward first.
await page.bringToFront();
await word(1).click();
await page.waitForSelector('wordtide-card .reading', { state: 'visible' });
await page.waitForTimeout(300);
shots.japanese = await page.screenshot();

// Composed at 1x so the files come out at exactly 1280x800 and 440x280.
const composer = await chromium.launch({ channel: 'chromium' });
const data = (buf) => `data:image/png;base64,${buf.toString('base64')}`;
const css = `
  * { box-sizing: border-box; margin: 0; }
  body { width: 1280px; height: 800px; overflow: hidden; position: relative; color: #fff;
    font-family: system-ui, 'Segoe UI', Helvetica, Arial, sans-serif;
    background: radial-gradient(circle at 12% 0%, #14b8a6 0%, #0f766e 38%, #134e4a 100%); }
  h1 { font-size: 50px; line-height: 1.12; font-weight: 800; letter-spacing: -0.02em; }
  p.sub { font-size: 24px; line-height: 1.4; margin-top: 14px; opacity: 0.92; }
  .brand { position: absolute; display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 22px; }
  .brand img { width: 36px; height: 36px; border-radius: 8px; }
  .win { position: absolute; background: #fff; border-radius: 14px 14px 0 0; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.4); }
  .win .bar { height: 34px; background: #e7ecef; display: flex; align-items: center; gap: 8px; padding-left: 14px; }
  .win .bar i { width: 12px; height: 12px; border-radius: 50%; background: #b9c3c9; }
  .win img { display: block; width: 100%; }
  .tall { position: absolute; border-radius: 14px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.4); background: #fff; }
  .tall img { display: block; width: 100%; }
`;

async function compose(name, html) {
  const stage = await composer.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await stage.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style><body>${html}</body>`);
  await stage.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await stage.screenshot({ path: join(outDir, name), type: 'png' });
  await stage.close();
  console.log(`wrote ${name}`);
}

const brand = `<div class="brand" style="left:70px;top:44px"><img src="${icon}">wordtide</div>`;
const wide = (head, sub, img) => `${brand}
  <div style="position:absolute;left:70px;top:112px;width:1140px"><h1>${head}</h1><p class="sub">${sub}</p></div>
  <div class="win" style="left:150px;top:262px;width:980px"><div class="bar"><i></i><i></i><i></i></div><img src="${data(img)}"></div>`;

await compose('01-swap-words.png', wide('Learn a language on the pages you read', 'wordtide swaps a few words into Spanish, French, German, Japanese, Italian or Portuguese. The rest stays English.', shots.article));
await compose('02-word-card.png', wide('Click a word to see the English', 'Mark it &ldquo;I know it&rdquo; and it stops swapping. Mark it &ldquo;Still learning&rdquo; and it stays.', shots.card));
await compose('03-japanese-furigana.png', wide('Japanese with the reading above each word', 'Turn on furigana, and click a word for its kana reading.', shots.japanese));
await compose('04-popup.png', `${brand}
  <div style="position:absolute;left:70px;top:230px;width:600px"><h1>Pick your language and level</h1><p class="sub">Choose how many words show per page, Spain or Latin America for Spanish, Brazil or Portugal for Portuguese, and turn wordtide off on any site. Alt+Shift+W switches it on or off.</p></div>
  <div class="tall" style="left:800px;top:50px;width:380px"><img src="${data(shots.popup)}"></div>`);
await compose('05-free-offline-private.png', `${brand}
  <div style="position:absolute;left:70px;top:230px;width:590px"><h1>Free, offline, no account</h1><p class="sub">No tracking and no network requests. Your word marks stay on your device, and you can export or import them.</p></div>
  <div class="tall" style="left:700px;top:100px;width:520px"><img src="${data(shots.options)}"></div>`);

const promo = await composer.newPage({ viewport: { width: 440, height: 280 }, deviceScaleFactor: 1 });
await promo.setContent(`<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 440px; height: 280px; overflow: hidden; color: #fff; font-family: system-ui, 'Segoe UI', Helvetica, Arial, sans-serif;
    background: radial-gradient(circle at 12% 0%, #14b8a6 0%, #0f766e 40%, #134e4a 100%);
    display: flex; flex-direction: column; justify-content: center; padding: 0 34px; }
  img { width: 76px; height: 76px; border-radius: 16px; }
  h1 { font-size: 46px; font-weight: 800; letter-spacing: -0.02em; margin-top: 14px; }
  p { font-size: 20px; line-height: 1.3; margin-top: 6px; opacity: 0.94; }
</style><body><img src="${icon}"><h1>wordtide</h1><p>Learn a language while you browse.<br>Free and offline.</p></body>`);
await promo.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
await promo.screenshot({ path: join(outDir, 'promo-small-440x280.png'), type: 'png' });
console.log('wrote promo-small-440x280.png');

// Edge asks for a square 300x300 logo. This one keeps the icon's own rounded corners on a transparent background.
const logo = await composer.newPage({ viewport: { width: 300, height: 300 }, deviceScaleFactor: 1 });
await logo.setContent(`<!doctype html><meta charset="utf-8"><style>* { margin: 0; } img { display: block; width: 300px; height: 300px; }</style><img src="${icon}">`);
await logo.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
await logo.screenshot({ path: join(outDir, 'logo-300x300.png'), type: 'png', omitBackground: true });
console.log('wrote logo-300x300.png');

await composer.close();
await context.close();
server.close();
