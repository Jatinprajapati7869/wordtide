// Records assets/demo.gif: the built Chrome extension on a local sample page.
// Page loads, words swap, a click opens the word card, then the popup level control.
// Run after `npm run build`: node scripts/record-demo.mjs [out.gif]
// Needs Playwright Chromium (`npx playwright install chromium`) and ffmpeg.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const outGif = resolve(process.argv[2] ?? 'assets/demo.gif');
const extension = resolve('output/chrome-mv3');
const article = readFileSync('scripts/fixtures/demo.html');
const width = 800;
const height = 520;
const maxBytes = 3 * 1024 * 1024;

if (!existsSync(join(extension, 'manifest.json'))) {
  console.error('Build the extension first: npm run build');
  process.exit(1);
}

const ffmpegOk = await new Promise((resolve) => {
  const child = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
  child.on('error', () => resolve(false));
  child.on('exit', (code) => resolve(code === 0));
});
if (!ffmpegOk) {
  console.error('ffmpeg is required to encode the GIF');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const run = (cmd, args) => new Promise((resolve, reject) => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('error', reject);
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
});

const server = createServer((_, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(article);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const videoDir = mkdtempSync(join(tmpdir(), 'wordtide-demo-'));
const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'wordtide-demo-profile-')), {
  channel: 'chromium',
  headless: true,
  colorScheme: 'light',
  viewport: { width, height },
  recordVideo: { dir: videoDir, size: { width, height } },
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});

const probe = await context.newPage();
await probe.goto('chrome://extensions');
const id = await probe.evaluate(async () => (await chrome.management.getAll()).find((e) => e.name.startsWith('wordtide'))?.id);
if (!id) {
  console.error('wordtide did not load in Chromium');
  process.exit(1);
}
await probe.goto(`chrome-extension://${id}/popup.html`);
await probe.waitForSelector('#enabled');
await probe.uncheck('#enabled');

const page = await context.newPage();
const articleVideo = page.video();
await page.goto(url);
await page.waitForSelector('h1');
await followPointer(page);
await sleep(800);

await probe.check('#enabled');
await page.waitForSelector('.wordtide-word', { timeout: 10_000 });
const swapped = await page.$$eval('.wordtide-word', (els) => els.length);
console.log(`swapped ${swapped} words`);
if (swapped < 3) {
  console.error('expected at least 3 swaps at level 1');
  process.exit(1);
}
await followPointer(page);
await sleep(1200);

const word = page.locator('p .wordtide-word').first();
const source = await word.getAttribute('data-source');
await moveTo(page, word);
await sleep(600);
await word.click();
if (!(await page.locator('wordtide-card .card').isVisible())) {
  console.error('card did not open on click');
  process.exit(1);
}
await sleep(1500);

const known = page.locator('wordtide-card button.known');
await moveTo(page, known);
await sleep(350);
await known.click();
await page.waitForFunction((word) => !document.querySelector(`.wordtide-word[data-source="${word}"]`), source);
await sleep(1100);
await page.close();
const articleWebm = await articleVideo.path();

const popup = await context.newPage();
const popupVideo = popup.video();
await popup.goto(`chrome-extension://${id}/popup.html`);
await popup.addStyleTag({ content: `
  html { height: 100%; background: #e8edf3; display: flex; align-items: center; justify-content: center; }
  body { box-shadow: 0 12px 40px rgba(20, 30, 60, .2); border-radius: 12px; }
` });
await popup.waitForSelector('input[name="level"]');
await sleep(1400);
await popup.check('input[name="level"][value="3"]');
await sleep(2000);
await popup.close();
const popupWebm = await popupVideo.path();

await context.close();
server.close();

const filters = [
  { fps: 10, colors: 128, dither: 'bayer:bayer_scale=4' },
  { fps: 10, colors: 96, dither: 'bayer:bayer_scale=5' },
  { fps: 8, colors: 64, dither: 'none' },
];
let encoded = false;
for (const { fps, colors, dither } of filters) {
  const vf = [
    `[0:v]fps=${fps},scale=800:520:force_original_aspect_ratio=decrease,pad=800:520:(ow-iw)/2:(oh-ih)/2:white,setsar=1[a]`,
    `[1:v]fps=${fps},scale=800:520:force_original_aspect_ratio=decrease,pad=800:520:(ow-iw)/2:(oh-ih)/2:white,setsar=1[p]`,
    `[a][p]concat=n=2:v=1:a=0,split[s0][s1]`,
    `[s0]palettegen=max_colors=${colors}:stats_mode=diff[pal]`,
    `[s1][pal]paletteuse=dither=${dither}:diff_mode=rectangle`,
  ].join(';');
  await run('ffmpeg', ['-y', '-i', articleWebm, '-i', popupWebm, '-filter_complex', vf, '-loop', '0', '-loglevel', 'error', outGif]);
  const bytes = statSync(outGif).size;
  console.log(`${outGif}: ${(bytes / 1024 / 1024).toFixed(2)} MB`);
  if (bytes <= maxBytes) {
    encoded = true;
    break;
  }
  console.log('GIF over 3 MB, trying a smaller palette');
}
if (!encoded) {
  console.error('GIF stayed over 3 MB');
  process.exit(1);
}

const seconds = await durationSeconds(outGif);
console.log(`duration ${seconds.toFixed(1)}s`);
if (seconds < 8 || seconds > 15) {
  console.error('GIF should be 8 to 15 seconds');
  process.exit(1);
}
console.log(`ok ${outGif}`);

async function followPointer(page) {
  await page.evaluate(() => {
    if (document.getElementById('wt-demo-cursor')) return;
    const cursor = document.createElement('div');
    cursor.id = 'wt-demo-cursor';
    cursor.setAttribute('aria-hidden', 'true');
    Object.assign(cursor.style, {
      position: 'fixed',
      zIndex: '2147483646',
      pointerEvents: 'none',
      left: '36px',
      top: '36px',
      width: '18px',
      height: '22px',
    });
    cursor.style.background = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="18" height="22"><path d="M1.2 1.2v17.2l5.1-5.1 3.6 8 2.8-1.3-3.6-7.8h6.9z" fill="#1d2433" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>')}") no-repeat`;
    document.documentElement.append(cursor);
    document.addEventListener('mousemove', (event) => {
      cursor.style.left = `${event.clientX}px`;
      cursor.style.top = `${event.clientY}px`;
    }, true);
  });
}

async function moveTo(page, locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('nothing to move to');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
}

function durationSeconds(file) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const child = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code !== 0) return reject(new Error(`ffprobe exited ${code}`));
      resolve(Number(Buffer.concat(chunks).toString().trim()));
    });
  });
}
