// Firefox half of the browser check. Playwright cannot open moz-extension pages,
// so this drives a real Firefox through geckodriver.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkFirefoxA11y, logAxeTiming } from './axe-check.mjs';
import { startFirefoxSession } from './firefox-webdriver.mjs';

const GECKO_UUID = 'd1e7a6c0-4b2f-4e0a-9f11-7c8b3d2a1e09';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function localDayKey(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** True when progress and today's activity both record `source` as known. */
export function wordKnownInStorage(stored, source, today = localDayKey()) {
  const pack = stored.settings?.pack ?? 'en-es';
  const progress = stored[`progress:${pack}`] ?? {};
  if (progress[source] !== 'known') return false;
  const known = stored[`activity:${pack}`]?.days?.[today]?.known;
  return Array.isArray(known) && known.includes(source);
}

export async function runFirefoxCheck({ outDir, extension, url }) {
  mkdirSync(outDir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8'));
  const geckoId = manifest.browser_specific_settings?.gecko?.id;
  if (!geckoId) throw new Error('Firefox build is missing browser_specific_settings.gecko.id');

  const { session, firefox, close } = await startFirefoxSession({ extension, geckoId, uuid: GECKO_UUID });
  const fail = (msg) => { console.error(`FAIL ${msg}`); process.exitCode = 1; };
  const shot = async (name) => writeFileSync(join(outDir, name), await session.screenshot());
  const articlePage = (href) => {
    try {
      const parsed = new URL(href);
      return parsed.origin === new URL(url).origin && (parsed.pathname === '/' || parsed.pathname === '');
    } catch {
      return false;
    }
  };

  try {
    console.log(`firefox ${firefox}`);
    console.log(await session.eval('return navigator.userAgent'));
    await session.goto(url);
    const swapsScript = `
      const words = [...document.querySelectorAll('.wordtide-word')].map((el) => el.dataset.original + '→' + el.textContent);
      return words.length >= 3 ? words : null;
    `;
    let words;
    try {
      words = await session.wait(swapsScript, 20_000);
    } catch {
      await session.session('POST', '/refresh');
      words = await session.wait(swapsScript, 20_000);
    }
    console.log(`swapped ${words.length}: ${words.join(', ')}`);
    const skipped = await session.eval(`return {
      code: document.querySelectorAll('code .wordtide-word').length,
      input: document.querySelector('input')?.value ?? '',
    };`);
    if (skipped.code) fail('swapped inside <code>');
    if (skipped.input !== 'house and garden') fail('changed an input');
    await shot('article-swapped.png');

    const sourcesBefore = await session.eval(`return [...document.querySelectorAll('.wordtide-word')].map((el) => el.dataset.source)`);
    const source = sourcesBefore[0];
    await session.eval(`document.querySelector('.wordtide-word').click()`);
    await session.wait(`{
      const card = document.querySelector('wordtide-card')?.shadowRoot?.querySelector('.card');
      return card && !card.hidden;
    }`);
    await checkFirefoxA11y(session, 'word-card', fail, { include: 'wordtide-card' });
    await shot('word-card.png');
    const speakLabel = await session.eval(`{
      const btn = document.querySelector('wordtide-card')?.shadowRoot?.querySelector('button.speak');
      if (!btn || btn.hidden || getComputedStyle(btn).display === 'none') return null;
      return btn.getAttribute('aria-label');
    }`);
    if (speakLabel) {
      if (!speakLabel.startsWith('Pronounce ')) fail(`pronounce button has no accessible name: ${speakLabel}`);
      await session.eval(`document.querySelector('wordtide-card').shadowRoot.querySelector('button.speak').click()`);
      console.log(`pronounce button visible (${speakLabel})`);
    } else {
      console.log('pronounce button hidden (this browser has no matching voice)');
    }
    await session.eval(`document.querySelector('wordtide-card').shadowRoot.querySelector('button.known').click()`);
    await session.wait(`return !document.querySelector('.wordtide-word[data-source="' + arguments[0] + '"]')`, 10_000, source);
    const sourcesAfter = await session.eval(`return [...document.querySelectorAll('.wordtide-word')].map((el) => el.dataset.source)`);
    if (sourcesAfter.join() !== sourcesBefore.filter((word) => word !== source).join()) {
      fail(`marking "${source}" changed the other swaps: ${sourcesBefore.join()} -> ${sourcesAfter.join()}`);
    }
    // The page restores the word as soon as you click, then markWord writes storage.
    // Reloading before that write finishes swaps the word again and leaves popup counts at 0.
    await session.openExtension('/popup.html');
    await session.waitStorage((stored) => wordKnownInStorage(stored, source));
    await session.switchToUrl(articlePage);
    await session.goto(url);
    await session.wait(`return !!document.querySelector('.wordtide-word')`);
    if (await session.eval(`return !!document.querySelector('.wordtide-word[data-source="' + arguments[0] + '"]')`, source)) {
      fail(`"${source}" swapped again after reload`);
    } else console.log(`marked "${source}" known; it stays unswapped after reload`);

    await session.switchToUrl('/welcome.html');
    await session.wait(`return !!document.querySelector('#demo .wordtide-word')`);
    await checkFirefoxA11y(session, 'welcome', fail);
    const demo = await session.eval(`return [...document.querySelectorAll('#demo .wordtide-word')].map((el) => el.textContent)`);
    console.log(`welcome demo: ${demo.join(', ')}`);
    if (demo.length < 3) fail('welcome demo has too few swaps');
    await shot('welcome.png');

    await session.switchToUrl('/popup.html');
    // known (marks) can paint before recordKnown finishes writing activity.
    await session.wait(`return document.getElementById('known')?.textContent === '1' && document.getElementById('week-known')?.textContent === '1'`);
    const todaySeen = await session.eval(`return Number(document.getElementById('today-seen')?.textContent)`);
    const weekSeen = await session.eval(`return Number(document.getElementById('week-seen')?.textContent)`);
    const weekKnown = await session.eval(`return document.getElementById('week-known')?.textContent`);
    if (!(todaySeen >= 1) || !(weekSeen >= todaySeen) || weekKnown !== '1') {
      fail(`popup activity was today ${todaySeen} seen, week ${weekSeen} seen / ${weekKnown} known`);
    } else console.log(`popup activity today ${todaySeen} seen, week ${weekSeen} seen / ${weekKnown} known`);
    const onName = await session.eval(`return document.getElementById('enabled')?.getAttribute('aria-label')`);
    if (onName !== 'wordtide is on') fail(`popup On checkbox aria-label was "${onName}"`);
    await checkFirefoxA11y(session, 'popup', fail);
    const statsRole = await session.eval(`return document.querySelector('.stats')?.getAttribute('role')`);
    if (statsRole !== 'status') fail(`popup stats role was "${statsRole}"`);
    const popupWidth = await session.eval(`return parseFloat(getComputedStyle(document.documentElement).width)`);
    if (popupWidth < 339 || popupWidth > 341) fail(`popup html width is ${popupWidth}px, not 340px`);
    else console.log(`popup html width ${popupWidth}px`);
    if (!await session.eval(`return document.getElementById('review')?.hidden`)) fail('popup review button is on with no word to review');
    await session.eval(`
      document.querySelector('input[name="level"][value="3"]').click();
    `);
    await shot('popup.png');
    await session.openExtension('/review.html');
    await session.wait(`return !!document.querySelector('#review .summary')`);
    await checkFirefoxA11y(session, 'review', fail);
    console.log('review page opens and says nothing is due');
    await session.switchToUrl(articlePage);
    await sleep(500);
    const level3 = await session.eval(`return [...document.querySelectorAll('.wordtide-word')].map((el) => el.dataset.source)`);
    console.log(`level 3 swaps: ${level3.join(', ') || '(none)'}`);
    if (level3.some((word) => words.some((line) => line.startsWith(`${word}→`)))) fail('level 1 words still swapped at level 3');

    await session.openExtension('/options.html');
    await session.wait(`return !!document.getElementById('sync')`);
    await checkFirefoxA11y(session, 'options', fail);
    const siteDescribed = await session.eval(`return document.getElementById('site-input')?.getAttribute('aria-describedby')`);
    if (siteDescribed !== 'sites-hint') fail(`site field aria-describedby was "${siteDescribed}"`);
    if (await session.eval(`return document.getElementById('sync').checked`)) fail('sync starts on');
    else console.log('sync starts off');
    if (!await session.eval(`return document.getElementById('sync-marks')?.disabled`)) fail('marks sync is enabled before settings sync');
    if (await session.eval(`return document.getElementById('sync-marks')?.checked`)) fail('marks sync starts on');
    else console.log('marks sync starts off and disabled');
    await session.eval(`document.getElementById('sync').click()`);
    await session.wait(`return document.getElementById('sync').checked === true || document.getElementById('sync-status')?.classList.contains('error')`);
    if (!await session.eval(`return document.getElementById('sync').checked`)) {
      fail(`turning sync on failed: ${await session.eval(`return document.getElementById('sync-status')?.textContent ?? ''`)}`);
    } else console.log('sync turned on');
    await session.eval(`
      document.getElementById('site-input').value = arguments[0];
      document.getElementById('add-site').requestSubmit();
    `, url);
    await session.wait(`return !!document.querySelector('#sites button')`);
    await session.switchToUrl(articlePage);
    await session.wait(`return !document.querySelector('.wordtide-word')`);
    console.log('site turned off in options: page restored');
    await session.switchToUrl('/options.html');
    await session.eval(`document.querySelector('#sites button').click()`);
    await session.switchToUrl(articlePage);
    await session.wait(`return !!document.querySelector('.wordtide-word')`);
    console.log('site removed in options: swaps are back');

    await session.switchToUrl('/options.html');
    const known = await session.eval(`return [...document.querySelectorAll('#known li strong')].map((b) => b.textContent)`);
    if (!known.includes(source)) fail(`"${source}" missing from the known list`);
    await session.eval(`
      const query = document.getElementById('word-query');
      query.value = arguments[0];
      query.dispatchEvent(new Event('input'));
    `, source);
    await session.wait(`return [...document.querySelectorAll('#known li strong')].some((b) => b.textContent === arguments[0])`, 5_000, source);
    await shot('options-search.png');
    await session.eval(`[...document.querySelectorAll('#known li')].find((li) => li.querySelector('strong').textContent === arguments[0]).querySelector('button').click()`, source);
    await session.eval(`
      const query = document.getElementById('word-query');
      query.value = '';
      query.dispatchEvent(new Event('input'));
    `);
    await session.wait(`return ![...document.querySelectorAll('#known li strong')].some((b) => b.textContent === arguments[0])`, 5_000, source);
    console.log(`"${source}" taken back in options`);

    await session.switchToUrl('/popup.html');
    await session.eval(`
      const el = document.getElementById('pack');
      el.value = 'en-ja';
      el.dispatchEvent(new Event('change'));
    `);
    await session.switchToUrl(articlePage);
    await session.wait(`return document.querySelector('.wordtide-word')?.lang === 'ja'`);
    const ja = await session.eval(`return [...document.querySelectorAll('.wordtide-word')].map((el) => el.dataset.original + '→' + el.textContent)`);
    console.log(`japanese swapped ${ja.length}: ${ja.join(', ')}`);
    if (ja.length < 3) fail('expected at least 3 Japanese swaps at level 1');
    await shot('article-japanese.png');

    await session.switchToUrl('/popup.html');
    await session.eval(`
      const pack = document.getElementById('pack');
      pack.value = 'en-es';
      pack.dispatchEvent(new Event('change'));
    `);
    // Changing the language redraws the popup, so pick the level and density after that has finished.
    await session.wait(`return document.getElementById('pack-code')?.textContent === 'ES'`);
    await session.eval(`
      document.querySelector('input[name="level"][value="1"]').click();
      document.querySelector('input[name="density"][value="high"]').click();
    `);
    await session.wait(`return document.querySelector('input[name="level"][value="1"]')?.checked && document.querySelector('input[name="density"][value="high"]')?.checked`);
    await session.switchToUrl(articlePage);
    await session.goto(`${new URL(url).origin}/embedded.html`);
    await session.wait(`return !!document.getElementById('open-host')?.shadowRoot?.querySelector('.wordtide-word')`);
    const shadow = await session.eval(`return {
      swaps: document.getElementById('open-host').shadowRoot.querySelectorAll('.wordtide-word').length,
      code: document.getElementById('open-host').shadowRoot.querySelector('code').textContent,
      input: document.getElementById('open-host').shadowRoot.querySelector('input').value,
    };`);
    if (shadow.swaps < 1) fail('open shadow root has no swaps');
    if (shadow.code !== 'const house = 1') fail(`swapped code inside a shadow root: ${shadow.code}`);
    if (shadow.input !== 'house and garden') fail('changed an input inside a shadow root');
    else console.log(`open shadow swaps: ${shadow.swaps}`);
    await session.wait(`return (document.querySelector('iframe[name="same"]')?.contentDocument?.querySelectorAll('.wordtide-word').length ?? 0) > 0`);
    const frame = await session.eval(`{
      const doc = document.querySelector('iframe[name="same"]').contentDocument;
      return {
        swaps: doc.querySelectorAll('.wordtide-word').length,
        code: doc.querySelector('code')?.textContent ?? '',
        input: doc.querySelector('input')?.value ?? '',
      };
    }`);
    if (frame.swaps < 1) fail('same-origin frame has no swaps');
    if (frame.code !== 'const house = new Room()') fail(`swapped code inside a frame: ${frame.code}`);
    if (frame.input !== 'house and garden') fail('changed an input inside a frame');
    else console.log(`same-origin frame swaps: ${frame.swaps}`);
    const closed = await session.eval(`return {
      text: window.__closedRoot.querySelector('#closed-text').textContent,
      swaps: window.__closedRoot.querySelectorAll('.wordtide-word').length,
    };`);
    if (closed.swaps !== 0 || closed.text !== 'The dog slept in the house.') fail(`closed shadow root was changed: ${JSON.stringify(closed)}`);
    else console.log('closed shadow root left alone');
    const cross = await session.eval(`{
      const doc = document.querySelector('iframe[name="cross"]').contentDocument;
      if (!doc) return { swaps: 0, text: 'The house across the road.', unreachable: true };
      return { swaps: doc.querySelectorAll('.wordtide-word').length, text: doc.querySelector('#cross-text')?.innerText ?? '' };
    }`);
    if (cross.swaps !== 0 || (cross.text && cross.text !== 'The house across the road.' && !cross.unreachable)) {
      fail(`cross-origin frame was changed: ${JSON.stringify(cross)}`);
    } else console.log('cross-origin frame left alone');
    await shot('embedded-swapped.png');
    logAxeTiming();
  } finally {
    await close();
  }
  console.log(process.exitCode ? 'FAILED' : `ok, screenshots in ${outDir}`);
}
