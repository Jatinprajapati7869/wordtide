# Store listing and privacy

Copy for the Chrome Web Store and Firefox Add-ons. It describes this version only: English to Spanish, English to French, English to Japanese, English to German, and English to Portuguese, with settings and word marks kept in the browser unless you turn on sync.

Check it against `wxt.config.ts` and `src/lib/store.ts`. File names below are for claims that are easy to miss.

The name on both stores is **wordtide** (8 characters). Chrome's manifest name limit is 75. Firefox's listing name limit is 50.

## Short description

Use this for the Chrome Web Store summary (132 characters, plain text) and the Firefox Add-ons summary (250 characters).

```text
Swap a few English words on pages you read into Spanish, French, Japanese, German, or Portuguese. No account. Your data stays on your device.
```

129 characters. The extensions page shows a shorter line from `wxt.config.ts`: "Swap a few words on the pages you read into the language you're learning."

## Long description

Use this for the Chrome Web Store detailed description (the dashboard accepts 16,000 characters, as plain text) and the Firefox description (the public docs treat it as unlimited; the addons-server field is 15,000). Copy the text inside the block.

```text
You read an English page as usual. wordtide swaps a few words into Spanish, French, Japanese, German, or Portuguese. The words it does not swap stay in English. Hover a swapped word to see the English. Click it to see the word and the English, and, for Japanese, the kana reading. A French word is the bare dictionary word, without an article. A German noun is the bare word with its capital, such as Haus, without der, die, or das. Mark it "I know it" and that word stops swapping on every site. Mark it "Still learning" and it keeps showing.

From the toolbar icon you pick the language. For Spanish you can choose Spain or Latin America, and for Portuguese Brazil or Portugal: a few everyday words change, and your marks stay on the English word. You turn wordtide on or off, turn it off on this site, set your level, and choose how many words to swap. Press Alt+Shift+W to turn it off or on; change that shortcut in the browser. For Japanese you can turn furigana on. Each language keeps its own level and its own marks. The settings page lists the sites you turned off and the words you marked. You can export or import that as a file, add a file's word marks to the ones already here, or forget the words in one language.

Your level moves up when at least 10 of the words you marked at that level are known, and they are 80% or more of your marks there. It does not move you down on its own. You can change the level yourself.

Words at your level can swap, and so can words you marked as still learning. "A few", "Some", and "Lots" leave about 40, 20, and 10 words between swaps, and stop at 15, 30, and 60 swaps on a page. Code, form fields, editors, and buttons are skipped.

English to Spanish, English to French, English to Japanese, English to German, and English to Portuguese. One meaning per word, so a swap can be off for the sentence. A regular Spanish noun plural swaps too: "house" becomes "casa" and "houses" becomes "casas". Irregular plurals, verbs, and the other languages stay exact. French, Japanese, German, and Portuguese are nouns and adjectives. French, German, and Portuguese words are shown without an article, so gender is not on the page. German compounds stay one word, and German verbs, including separable verbs, are left out. The six levels are frequency bands. They are not CEFR or JLPT levels. Words that are not in the list stay as they are.

No wordtide account and no analytics. The extension makes no network requests of its own. Settings and word marks stay on your device. You can turn on sync so language, level, words per page, the on/off switch, turned-off sites, the Spanish or Portuguese variety and furigana follow you through your own browser account. A second switch copies word marks too. Both are off until you turn them on. If the marks do not fit, they stay on this browser. The word lists ship inside the extension. The code is MIT. The lists are CC BY-SA 4.0, from FrequencyWords, WikDict, and JMdict. Attribution: https://github.com/Jatinprajapati7869/wordtide/blob/main/NOTICE
```

2,875 characters, under both limits.

## Permissions

`wxt.config.ts` declares `storage` and `activeTab` only. There is no separate host-permission list there. The content script match is what browsers treat as access to every site.

- **storage.** Saves your level and word marks, plus the rest of your settings: language, regional variety, furigana, how many words to swap, on or off, and sites you turned off. When you turn sync on, the same data can be copied through the browser's own account. See `src/lib/store.ts`.
- **activeTab.** The popup reads the current site's host name for "Off on this site". See `src/entrypoints/popup/main.ts`, which takes the host name from the active tab's URL. The host name is saved only when you turn that site off.
- **Pages, from the content script.** The content script swaps words in the text you are reading, including open shadow roots and same-origin frames. `src/entrypoints/content/index.ts` sets `matches: ['<all_urls>']`, `allFrames: true`, and `matchAboutBlank: true`. Chrome shows that as "Read and change all your data on all websites". Firefox shows it as "Access your data for all websites", and may ask you to allow the extension on sites before it runs. The script reads the page text in that tab, swaps words from the bundled list, and does not send the page anywhere. It does not run on the browser's own pages. A cross-origin frame is left alone. You can turn it off for a site.

## Privacy

wordtide has no server and no analytics. The extension makes no network requests of its own. Nothing in `src/` calls `fetch`, `XMLHttpRequest`, `WebSocket`, or `sendBeacon`. The popup and the settings page link to this project on GitHub. Those pages open only when you click the link, and the click does not send your settings or word marks.

What is stored in `browser.storage.local` (`src/lib/store.ts` and `src/lib/settings-sync.ts`):

- `settings`: on or off, the sites you turned off (host names), how many words to swap (`low`, `medium`, or `high`), the language (`en-es`, `en-fr`, `en-ja`, `en-de`, or `en-pt`), the regional variety of each language in `variants` when you set one (`es` for Spain or `latam` for Latin America in Spanish, `br` for Brazil or `pt` for Portugal in Portuguese; left unset keeps the list's own words, which are Brazilian for Portuguese). An older save has one `variant` for Spanish, which is still read. Also saved: furigana on or off, and the level for each language. A level saved by version 0.1.0 is still read for Spanish.
- `syncEnabled`: whether this browser copies settings. Off until you turn it on.
- `syncMarksEnabled`: whether this browser also copies word marks. Off until you turn it on, and it only copies while settings sync is on.
- `progress:en-es`, `progress:en-fr`, `progress:en-ja`, and `progress:en-de`: the English word, and `known` or `learning`.
- `progressMeta:<pack>`: stamps and tombstones used to merge marks. Only written when mark sync is on.
- `activity:<pack>`: unique English words seen (swapped on a page) and marked known, grouped by local calendar day, for the popup's today and this-week counts. Kept for about a week. Not copied to `storage.sync` and not written into a backup.

Sync is off on each browser until you turn it on. While it is off, nothing is written to `browser.storage.sync`. Turning it on copies the current settings through your own browser account (Chrome sync or Firefox sync). A later save of that whole settings object wins. Word marks copy only after you turn that on too: compact chunks under the 8 KB item limit, merged by word (later stamp wins; "still learning" wins on a tie). If they do not fit in the 100 KB total, they stay in `storage.local` and settings still copy. Turning sync off stops further writes and leaves the copy already there. See `src/lib/sync.ts`, `src/lib/settings-sync.ts`, and `src/lib/progress-sync.ts`.

The text of a page, its address, and the sentence a word appeared in are not stored. The content script uses the text in the tab and does not write it (`src/entrypoints/content/index.ts`). A host name is stored only when you turn wordtide off for that site.

Export writes a JSON file you choose to save. Import reads a file you choose. The file is not uploaded (`src/lib/backup.ts`).

Marks on the welcome-page demo stay on that page and are not written to storage. The language and level you pick there are saved, because those are your settings (`src/entrypoints/welcome/main.ts`).

The background script opens the welcome page on a fresh install, applies settings and word marks that arrive through browser sync, and turns wordtide on or off from the keyboard shortcut (`src/entrypoints/background.ts`).

The Firefox manifest declares `data_collection_permissions: { required: ['none'] }` in `wxt.config.ts`.

## Word list licenses

The code is MIT ([LICENSE](../LICENSE)). The word lists in `src/packs/en-es.json`, `src/packs/en-fr.json`, `src/packs/en-ja.json`, `src/packs/en-de.json`, and `src/packs/en-pt.json` are not. They are CC BY-SA 4.0. Sources, owners, and what was changed are in [NOTICE](../NOTICE).

- English to Spanish is built by `scripts/build_pack.py` from FrequencyWords (Hermit Dave, OpenSubtitles 2018) and WikDict (Wiktionary via DBnary).
- English to French is built by `scripts/build_pack_fr.py` from FrequencyWords and WikDict en-fr / fr-en. The swap is the bare word, with no article.
- English to Japanese is built by `scripts/build_pack_ja.py` from JMdict, copyright the Electronic Dictionary Research and Development Group.
- English to German is built by `scripts/build_pack_de.py` from FrequencyWords and WikDict en-de / de-en. Nouns are stored bare and capitalised.
- English to Portuguese is built by `scripts/build_pack_pt.py` from FrequencyWords (Brazilian and Portugal Portuguese) and WikDict en-pt / pt-en.

The popup links to `NOTICE`. A modified word list has to stay under CC BY-SA 4.0.

## Screenshots

`npm run verify` builds the extension, loads it in headless Chromium, and writes these files under `screenshots/`. The script is `scripts/screenshot.mjs`.

Chrome needs 1280×800 or 640×400 pixels, PNG or JPEG, square corners, no padding, and at most 5 screenshots. The files below are smaller (the article and cards are 900×900, the popup is 300×400, settings is 900×1680, welcome is 900×1000). Resize or recapture them before upload. Firefox's Developer Hub has its own size check; confirm it there before upload.

Upload these five, after they fit the store:

- [ ] `screenshots/article-swapped.png` — Spanish words swapped into the sample article.
- [ ] `screenshots/word-card.png` — the card, with the English and "I know it" / "Still learning".
- [ ] `screenshots/popup.png` — language, regional variety, on/off, off on this site, level, words per page, and counts.
- [ ] `screenshots/word-card-japanese.png` — the same card with the kana reading.
- [ ] `screenshots/options.png` — sites you turned off, marked words, export, and import.

The script also writes these. They are for checking the build, not for the five store slots:

- [ ] `screenshots/article-japanese.png` — the sample article in Japanese. Use it instead of the Japanese card if that card is hard to read at store size.
- [ ] `screenshots/popup-japanese.png` — the popup after switching to Japanese.
- [ ] `screenshots/options-dark.png` — settings in the dark color scheme.
- [ ] `screenshots/word-card-dark.png` — the word card in the dark color scheme.
- [ ] `screenshots/popup-dark.png` — the popup in the dark color scheme.
- [ ] `screenshots/article-swapped-dark.png` — swapped words on the sample article in the dark color scheme.
- [ ] `screenshots/options-imported.png` — settings after a backup was imported.
- [ ] `screenshots/welcome.png` — the welcome page and its demo.
- [ ] `screenshots/welcome-japanese.png` — the welcome demo in Japanese, with the card open.
- [ ] `screenshots/article-german.png` — the sample article in German.
- [ ] `screenshots/popup-german.png` — the popup after switching to German.
- [ ] `screenshots/welcome-german.png` — the welcome demo in German.
- [ ] `screenshots/article-french.png` — the sample article in French.
- [ ] `screenshots/popup-french.png` — the popup after switching to French.
- [ ] `screenshots/welcome-french.png` — the welcome demo in French.
