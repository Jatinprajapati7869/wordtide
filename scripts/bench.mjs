// Measures what wordtide costs a page, with the built extension loaded in headless Chromium.
// Run with `npm run bench` (it builds first), or `node scripts/bench.mjs [--json]` after `npm run build`.
//
// Pages: a very long static one, a page that keeps adding text (including after the swap cap),
// a single-page app that swaps its content on navigation, and text rewritten in place.
// For each it reports how long the main thread was blocked (long tasks, > 50 ms) and whether
// words still get swapped.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const asJson = process.argv.includes('--json');
const extension = resolve('output/chrome-mv3');
const article = readFileSync('scripts/fixtures/article.html', 'utf8');
const paragraphs = [...article.matchAll(/<p>([^<]*(?:<(?!\/p>)[^<]*)*)<\/p>/g)].map((m) => m[1]).filter((p) => !p.includes('<code>') && p.length > 100);

const paragraph = (i) => `<p>${paragraphs[i % paragraphs.length]}</p>`;
const page = (body, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>bench</title></head><body>${body}<script>${script}</script></body></html>`;

const routes = {
  '/big': (n) => page(Array.from({ length: n }, (_, i) => paragraph(i)).join('\n')),
  '/storm': () => page(`<div id="feed">${paragraph(0)}</div>`),
  '/spa': () =>
    page('<div id="app"></div>', `
      let view = 0;
      const paras = ${JSON.stringify(paragraphs)};
      window.go = () => {
        view++;
        history.pushState({}, '', '/spa/' + view);
        document.getElementById('app').innerHTML = '<h1>View ' + view + '</h1>' + paras.map((p) => '<p>' + p + '</p>').join('');
      };
      window.go();
    `),
};
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const name = '/' + url.pathname.split('/')[1];
  res.setHeader('content-type', 'text/html');
  res.end((routes[name] ?? routes['/big'])(Number(url.searchParams.get('n') ?? 50)));
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wordtide-bench-')), {
  channel: 'chromium',
  headless: true,
  viewport: { width: 900, height: 900 },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
await context.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  window.__firstSwap = null;
  new MutationObserver(() => {
    if (window.__firstSwap === null && document.querySelector('.wordtide-word')) window.__firstSwap = performance.now();
  }).observe(document, { childList: true, subtree: true });
});

const results = {};
async function blocking(page) {
  const long = await page.evaluate(() => window.__long);
  return { longestMs: Math.round(Math.max(0, ...long)), blockedMs: Math.round(long.reduce((sum, d) => sum + Math.max(0, d - 50), 0)) };
}
const swaps = (page) => page.$$eval('.wordtide-word', (els) => els.length);
const settle = async (page, ms = 800) => {
  let last = -1;
  for (let stable = 0; stable < 3; ) {
    const now = await swaps(page);
    stable = now === last ? stable + 1 : 0;
    last = now;
    await page.waitForTimeout(ms / 3);
  }
  return last;
};

for (const n of [3000, 15000]) {
  const p = await context.newPage();
  await p.goto(`${base}/big?n=${n}`, { waitUntil: 'load' });
  await p.waitForSelector('.wordtide-word', { timeout: 60_000 });
  const first = await p.evaluate(() => Math.round(window.__firstSwap));
  const count = await settle(p);
  results[`long page, ${n} paragraphs`] = { words: n * 50, firstSwapMs: first, swaps: count, ...(await blocking(p)) };
  await p.close();
}

{
  const p = await context.newPage();
  await p.goto(`${base}/storm`);
  await p.waitForSelector('.wordtide-word');
  await settle(p);
  await p.evaluate(() => (window.__long.length = 0));
  // A feed that adds 1,500 posts, one at a time, as fast as the page can.
  const append1500 = await p.evaluate(async () => {
    const started = performance.now();
    const feed = document.getElementById('feed');
    for (let i = 0; i < 1500; i++) {
      const el = document.createElement('p');
      el.textContent = 'My father found a book about the family and the river near the village, and the dog slept all day. '.repeat(3);
      feed.append(el);
      if (i % 25 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return Math.round(performance.now() - started);
  });
  await p.waitForTimeout(1500);
  results['feed adding 1500 posts'] = { swaps: await swaps(p), appendMs: append1500, ...(await blocking(p)) };
  await p.close();
}

{
  const p = await context.newPage();
  await p.goto(`${base}/storm`);
  await p.waitForSelector('.wordtide-word');
  await settle(p);
  await p.evaluate(() => (window.__long.length = 0));
  // The page cap is already spent. Keep appending, the way infinite scroll does.
  const append4000 = await p.evaluate(async () => {
    const started = performance.now();
    const feed = document.getElementById('feed');
    for (let i = 0; i < 4000; i++) {
      const el = document.createElement('p');
      el.innerHTML = '<span>My father found a book about the family and the river near the village.</span>';
      feed.append(el);
      if (i % 25 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return Math.round(performance.now() - started);
  });
  await p.waitForTimeout(1500);
  results['feed adding 4000 posts after cap'] = { swaps: await swaps(p), appendMs: append4000, ...(await blocking(p)) };
  await p.close();
}

{
  const p = await context.newPage();
  await p.goto(`${base}/spa`);
  await p.waitForSelector('.wordtide-word');
  const perView = await settle(p);
  for (let i = 0; i < 9; i++) {
    await p.evaluate(() => window.go());
    await p.waitForTimeout(400);
  }
  await settle(p);
  results['app navigating 10 times'] = { swapsOnFirstView: perView, swapsOnTenthView: await swaps(p), ...(await blocking(p)) };
  await p.close();
}

{
  const p = await context.newPage();
  await p.goto(`${base}/storm`);
  await p.waitForSelector('.wordtide-word');
  await settle(p);
  // The page rewrites one element's text over and over, the way a counter or a live headline does.
  const before = await swaps(p);
  await p.evaluate(async () => {
    const el = document.createElement('h2');
    el.id = 'live';
    document.body.append(el);
    for (let i = 0; i < 10; i++) {
      el.textContent = 'Update ' + i + ': the family moved to a village near the river, and my father read a book about music and the dog.';
      await new Promise((r) => setTimeout(r, 300));
    }
  });
  const text = await p.$eval('#live', (el) => el.querySelectorAll('.wordtide-word').length);
  results['text rewritten in place'] = { swapsInRewrittenText: text, swapsBefore: before };
  await p.close();
}

{
  // A word marked "I know it" on one view of a single-page app must stay out of the next view.
  const p = await context.newPage();
  await p.goto(`${base}/spa`);
  await p.waitForSelector('.wordtide-word');
  await settle(p);
  const source = await p.locator('.wordtide-word').first().getAttribute('data-source');
  await p.locator('.wordtide-word').first().click();
  await p.locator('wordtide-card button.known').click();
  await p.waitForTimeout(300);
  await p.evaluate(() => window.go());
  await p.waitForTimeout(500);
  await settle(p);
  results['known word on the next view'] = { source, swappedAgain: await p.$$eval(`.wordtide-word[data-source="${source}"]`, (els) => els.length) };
  await p.close();
}

await context.close();
server.close();
if (asJson) console.log(JSON.stringify(results, null, 2));
else for (const [name, r] of Object.entries(results)) console.log(`${name.padEnd(28)} ${Object.entries(r).map(([k, v]) => `${k}=${v}`).join('  ')}`);

// Guards: these are bugs, not slow numbers, so they fail the run.
const spa = results['app navigating 10 times'];
if (spa.swapsOnTenthView === 0) { console.error('FAIL a single-page app stopped getting swaps after a few navigations'); process.exitCode = 1; }
if (results['text rewritten in place'].swapsInRewrittenText === 0) { console.error('FAIL text rewritten in place was never swapped'); process.exitCode = 1; }
if (results['known word on the next view'].swappedAgain > 0) { console.error('FAIL a word marked known came back on the next view of a single-page app'); process.exitCode = 1; }
for (const [name, r] of Object.entries(results)) {
  if (r.longestMs > 250) { console.error(`FAIL ${name}: the main thread was blocked for ${r.longestMs} ms at once`); process.exitCode = 1; }
}
