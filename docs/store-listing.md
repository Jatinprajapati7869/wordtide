# Store listing and privacy

Everything needed to submit wordtide to the Chrome Web Store, Firefox Add-ons (AMO) and Microsoft Edge Add-ons. It describes this version only: English to Spanish, English to French, English to Japanese, English to German, English to Italian, and English to Portuguese, with settings and word marks kept in the browser unless you turn on sync.

Check it against `wxt.config.ts`, `public/_locales/en/messages.json` and `src/lib/store.ts`. File names below are for claims that are easy to miss.

Positioning, used as the first paragraph of the long description:

> wordtide: the free, open-source Toucan alternative. Learn Spanish, French, German, Japanese, Italian or Portuguese on the pages you already read. No account, no tracking, works offline, on Chrome, Firefox and Edge.

## What each store reads from where

Chrome and Edge take the **name** and the **summary** from the manifest, so the dashboards do not let you type them. They come from `public/_locales/en/messages.json`. AMO reads the same fields from the upload, but its listing form lets you edit them.

| Field | Chrome | Edge | Firefox (AMO) |
| --- | --- | --- | --- |
| Name | `extStoreName`: **wordtide: learn Spanish, French, German, Japanese, Italian or Portuguese** (72 of 75 characters) | same, from the manifest | `extName`: **wordtide: learn languages while you browse** (42 of 50 characters). The manifest says `wordtide`; type this in the listing form |
| Summary | `extDescription`, 128 of 132 characters | same, from the manifest | same text, 250 characters allowed |
| Long description | up to 16,000 characters, plain text | 250 to 10,000 characters | up to 15,000 characters |
| Category | Education | pick the closest one in Partner Center (Education if it is listed, otherwise Productivity) | Language Support (and, if it offers a second one, Education) |
| Screenshots | up to 5, 1280×800 | up to 6, 1280×800 | any size; use the same five |
| Small promo tile | 440×280 | 440×280, optional | not used |
| Logo or icon | 128×128 icon comes from the package | 300×300 logo, uploaded separately | icon comes from the package |

Edge reuses the Chrome copy and the Chrome package (`npm run zip:edge` builds the same extension with an Edge file name). There is no separate Edge listing text to write.

## Summary

Use this text. It is the manifest description, so it is already in the zips (128 characters, plain text).

```text
Free, offline, no account. Swap a few words on the pages you read into Spanish, French, German, Japanese, Italian or Portuguese.
```

## Long description

Use this for the Chrome Web Store detailed description, the Edge description and the Firefox description. Copy the text inside the block.

```text
wordtide: the free, open-source Toucan alternative. Learn Spanish, French, German, Japanese, Italian or Portuguese on the pages you already read. No account, no tracking, works offline, on Chrome, Firefox and Edge.

You read an English page as usual. wordtide swaps a few words into Spanish, French, Japanese, German, Italian, or Portuguese. The words it does not swap stay in English. Hover a swapped word to see the English. Click it to see the word and the English, and, for Japanese, the kana reading. A French, Italian, or Portuguese word is the bare dictionary word, without an article. A German noun is the bare word with its capital, such as Haus, without der, die, or das. Mark it "I know it" and that word stops swapping on every site. Mark it "Still learning" and it keeps showing.

From the toolbar icon you pick the language. For Spanish you can choose Spain or Latin America, and for Portuguese Brazil or Portugal: a few everyday words change, and your marks stay on the English word. You turn wordtide on or off, turn it off on this site, set your level, and choose how many words to swap. Press Alt+Shift+W to turn it off or on; change that shortcut in the browser. For Japanese you can turn furigana on. Each language keeps its own level and its own marks. The settings page lists the sites you turned off and the words you marked. You can export or import that as a file, add a file's word marks to the ones already here, or forget the words in one language.

Your level moves up when at least 10 of the words you marked at that level are known, and they are 80% or more of your marks there. It does not move you down on its own. You can change the level yourself.

Words at your level can swap, and so can words you marked as still learning. "A few", "Some", and "Lots" leave about 40, 20, and 10 words between swaps, and stop at 15, 30, and 60 swaps on a page. Code, form fields, editors, and buttons are skipped.

English to Spanish, English to French, English to Japanese, English to German, English to Italian, and English to Portuguese. One meaning per word, so a swap can be off for the sentence. A regular Spanish noun plural swaps too: "house" becomes "casa" and "houses" becomes "casas". Irregular plurals, verbs, and the other languages stay exact. French, Japanese, German, Italian, and Portuguese are nouns and adjectives. French, German, Italian, and Portuguese nouns are shown without an article, so gender is not on the page. German compounds stay one word, and German verbs, including separable verbs, are left out. The six levels are frequency bands. They are not CEFR or JLPT levels. Words that are not in the list stay as they are.

No wordtide account and no analytics. The extension makes no network requests of its own. Settings and word marks stay on your device. You can turn on sync so language, level, words per page, the on/off switch, turned-off sites, the Spanish or Portuguese variety and furigana follow you through your own browser account. A second switch copies word marks too. Both are off until you turn them on. If the marks do not fit, they stay on this browser. The word lists ship inside the extension. The code is MIT. The lists are CC BY-SA 4.0, from FrequencyWords, WikDict, and JMdict. Attribution: https://github.com/Jatinprajapati7869/wordtide/blob/main/NOTICE
```

3,121 characters, under every limit above.

## Search terms, tags and category

- **Chrome:** category **Education**. The Chrome dashboard has no keyword field; the name and description carry them.
- **Edge search terms** (at most 7 terms, 30 characters each): `language learning`, `learn Spanish`, `learn Japanese`, `learn French`, `learn German`, `learn Italian`, `learn Portuguese`.
- **AMO tags:** `language learning`, `Japanese`, `Spanish`, `French`, `German`, `Italian`, `Portuguese`, `vocabulary`, `immersion`, `education`.
- **AMO license:** MIT. **Homepage and support site:** https://github.com/Jatinprajapati7869/wordtide and its Issues page.
- **Privacy policy URL**, where a store asks for one: https://github.com/Jatinprajapati7869/wordtide/blob/main/docs/store-listing.md#privacy (it works once this file is on `main`).

## Single purpose

wordtide helps you learn vocabulary in Spanish, French, German, Japanese, Italian or Portuguese. It swaps a few English words on the pages you read for words in the language you are learning, shows the English on a card, and lets you mark each word as known or still learning.

## Permissions

`wxt.config.ts` declares `storage` and `activeTab` only. There is no separate host-permission list there. The content script match is what browsers treat as access to every site.

- **storage.** Saves your level and word marks, plus the rest of your settings: language, regional variety, furigana, how many words to swap, on or off, and sites you turned off. When you turn sync on, the same data can be copied through the browser's own account. See `src/lib/store.ts`.
- **activeTab.** The popup reads the current site's host name for "Off on this site". See `src/entrypoints/popup/main.ts`, which takes the host name from the active tab's URL. The host name is saved only when you turn that site off.
- **Pages, from the content script.** The content script swaps words in the text you are reading, including open shadow roots and same-origin frames. `src/entrypoints/content/index.ts` sets `matches: ['<all_urls>']`, `allFrames: true`, and `matchAboutBlank: true`. Chrome shows that as "Read and change all your data on all websites". Firefox shows it as "Access your data for all websites", and may ask you to allow the extension on sites before it runs. The script reads the page text in that tab, swaps words from the bundled list, and does not send the page anywhere. It does not run on the browser's own pages. A cross-origin frame is left alone. You can turn it off for a site.

### Text to paste into the Chrome and Edge permission boxes

- **storage:** Saves your language, level, words per page, on/off switch, the sites you turned off, and the words you marked as known or still learning. Optional sync copies settings through the user's own browser account.
- **activeTab:** The toolbar popup reads the host name of the current tab so "Off on this site" can turn wordtide off for that site. The host name is saved only when the user turns that site off.
- **Host permission (all sites):** The content script has to run on the pages you read, in all frames, to find English words in the page text and swap a few of them. It reads the text in that tab and changes it in place. Nothing from the page is sent anywhere, and the user can turn wordtide off for any site or entirely.
- **Remote code:** No. All code and word lists ship inside the package.
- **Data usage:** wordtide collects and transmits no user data, so tick none of the data categories and tick all three certifications. The page text is read in the tab only and is never stored or sent. If a form asks, the answer for "sold", "used for unrelated purposes" and "used for creditworthiness" is no.

## Privacy

wordtide has no server and no analytics. The extension makes no network requests of its own. Nothing in `src/` calls `fetch`, `XMLHttpRequest`, `WebSocket`, or `sendBeacon`. The popup and the settings page link to this project on GitHub. Those pages open only when you click the link, and the click does not send your settings or word marks.

What is stored in `browser.storage.local` (`src/lib/store.ts` and `src/lib/settings-sync.ts`):

- `settings`: on or off, the sites you turned off (host names), how many words to swap (`low`, `medium`, or `high`), the language (`en-es`, `en-fr`, `en-ja`, `en-de`, `en-it`, or `en-pt`), the regional variety of each language in `variants` when you set one (`es` for Spain or `latam` for Latin America in Spanish, `br` for Brazil or `pt` for Portugal in Portuguese; left unset keeps the list's own words, which are Brazilian for Portuguese). An older save has one `variant` for Spanish, which is still read. Also saved: furigana on or off, and the level for each language. A level saved by version 0.1.0 is still read for Spanish.
- `syncEnabled`: whether this browser copies settings. Off until you turn it on.
- `syncMarksEnabled`: whether this browser also copies word marks. Off until you turn it on, and it only copies while settings sync is on.
- `progress:en-es`, `progress:en-fr`, `progress:en-ja`, `progress:en-de`, `progress:en-it`, and `progress:en-pt`: the English word, and `known` or `learning`.
- `review:<pack>`: for each word marked still learning, its review box (1 to 5) and the time it is next due. Copied with the word marks when mark sync is on, and written into a backup.
- `progressMeta:<pack>`: stamps and tombstones used to merge marks. Only written when mark sync is on.
- `activity:<pack>`: unique English words seen (swapped on a page) and marked known, grouped by local calendar day, for the popup's today and this-week counts. Kept for about a week. Not copied to `storage.sync` and not written into a backup.
- `keys:<pack>`: each English source word of the current language's list, written when a page that already loads the lists reads settings. The toolbar badge uses this so it can skip marks whose word left the list, without loading the lists in the background. `keys:<pack>#` is a short stamp so a later read can skip rewriting the list. Not copied to `storage.sync` and not written into a backup.

Sync is off on each browser until you turn it on. While it is off, nothing is written to `browser.storage.sync`. Turning it on copies the current settings through your own browser account (Chrome sync or Firefox sync). A later save of that whole settings object wins. Word marks copy only after you turn that on too: compact chunks under the 8 KB item limit, merged by word (later stamp wins; "still learning" wins on a tie). If they do not fit in the 100 KB total, they stay in `storage.local` and settings still copy. Turning sync off stops further writes and leaves the copy already there. See `src/lib/sync.ts`, `src/lib/settings-sync.ts`, and `src/lib/progress-sync.ts`.

The text of a page, its address, and the sentence a word appeared in are not stored. The content script uses the text in the tab and does not write it (`src/entrypoints/content/index.ts`). A host name is stored only when you turn wordtide off for that site.

Export writes a JSON file you choose to save. Import reads a file you choose. The file is not uploaded (`src/lib/backup.ts`).

Marks on the welcome-page demo stay on that page and are not written to storage. The language and level you pick there are saved, because those are your settings (`src/entrypoints/welcome/main.ts`).

The background script opens the welcome page on a fresh install, applies settings and word marks that arrive through browser sync, and turns wordtide on or off from the keyboard shortcut (`src/entrypoints/background.ts`).

The Firefox manifest declares `data_collection_permissions: { required: ['none'] }` in `wxt.config.ts`.

## Word list licenses

The code is MIT ([LICENSE](../LICENSE)). The word lists in `src/packs/en-es.json`, `src/packs/en-fr.json`, `src/packs/en-ja.json`, `src/packs/en-de.json`, `src/packs/en-it.json`, and `src/packs/en-pt.json` are not. They are CC BY-SA 4.0. Sources, owners, and what was changed are in [NOTICE](../NOTICE).

- English to Spanish is built by `scripts/build_pack.py` from FrequencyWords (Hermit Dave, OpenSubtitles 2018) and WikDict (Wiktionary via DBnary).
- English to French is built by `scripts/build_pack_fr.py` from FrequencyWords and WikDict en-fr / fr-en. The swap is the bare word, with no article.
- English to Japanese is built by `scripts/build_pack_ja.py` from JMdict, copyright the Electronic Dictionary Research and Development Group.
- English to German is built by `scripts/build_pack_de.py` from FrequencyWords and WikDict en-de / de-en. Nouns are stored bare and capitalised.
- English to Italian is built by `scripts/build_pack_it.py` from FrequencyWords and WikDict en-it / it-en. The swap is the bare word, without an article.
- English to Portuguese is built by `scripts/build_pack_pt.py` from FrequencyWords (Brazilian and Portugal Portuguese) and WikDict en-pt / pt-en.

The popup links to `NOTICE`. A modified word list has to stay under CC BY-SA 4.0.


## Release zips

`npm run build` writes the Chrome zip, the Firefox zip and the Firefox sources zip to `output/`. `npm run zip:edge` writes the Edge zip. Tagging a release (`v*`) builds and attaches all four zips to the GitHub release. The zips are not committed; build them from the commit you submit.

| Store | File | Notes |
| --- | --- | --- |
| Chrome | `output/wordtide-<version>-chrome.zip` | upload as is |
| Edge | `output/wordtide-<version>-edge.zip` | same files as the Chrome zip |
| Firefox | `output/wordtide-<version>-firefox.zip` | the add-on |
| Firefox | `output/wordtide-<version>-sources.zip` | AMO asks for it because the add-on is bundled. It leaves out the store screenshots |

Every upload needs a version higher than the one before it. Bump `version` in `package.json` and update `CHANGELOG.md` before the next submission.

## Screenshots and promo images

`npm run store-assets` builds the extension, loads it in headless Chromium, and writes these files to `docs/store-assets/`. The script is `scripts/store-assets.mjs`. Each screenshot is a real capture of the extension (the sample article, the word card, the popup, the settings page) on a brand background, with a caption. They are 1280×800, 24-bit PNG with no alpha.

1. `docs/store-assets/01-swap-words.png`: "Learn a language on the pages you read", Spanish swaps in the sample article.
2. `docs/store-assets/02-word-card.png`: "Click a word to see the English", the card with "I know it" and "Still learning".
3. `docs/store-assets/03-japanese-furigana.png`: "Japanese with the reading above each word", furigana and the kana reading on the card.
4. `docs/store-assets/04-popup.png`: "Pick your language and level", the toolbar popup.
5. `docs/store-assets/05-free-offline-private.png`: "Free, offline, no account", your words and your data on the settings page.

Also in that folder:

- `docs/store-assets/promo-small-440x280.png`: the small promo tile for Chrome and Edge.
- `docs/store-assets/logo-300x300.png`: the Edge store logo, with a transparent background.

`npm run verify` still writes the unframed test screenshots to `screenshots/` for checking the build. Do not upload those.

## Submission checklists

Do these in order. Nothing here is submitted for you.

### Chrome Web Store

Cost: a one-time $5 developer registration fee.

- [ ] Open https://chrome.google.com/webstore/devconsole and sign in with the Google account that will own the listing. Turn on 2-step verification for it first; the dashboard requires it.
- [ ] Pay the $5 registration fee and fill in the developer name and contact email. Declare whether you are a trader or a non-trader (the EU asks). The contact email is shown on the listing.
- [ ] Choose **New item** and upload `wordtide-<version>-chrome.zip`.
- [ ] **Store listing:** paste the long description. Category **Education**. Language English. Upload the five screenshots and the small promo tile. The name and summary show from the manifest.
- [ ] **Privacy practices:** paste the single purpose and the permission texts above, set remote code to **No**, tick no data categories, tick the three certifications, and enter the privacy policy URL.
- [ ] **Distribution:** Public, all regions, free.
- [ ] Submit for review. Reviews often take a few days; broad host access can add time.

### Firefox Add-ons (AMO)

Cost: free.

- [ ] Sign in at https://addons.mozilla.org/developers/ with a Mozilla account.
- [ ] **Submit a new add-on**, then **On this site** (listed). Upload `wordtide-<version>-firefox.zip`.
- [ ] When asked whether the add-on uses a compiler or minifier, answer **yes** and upload `wordtide-<version>-sources.zip`.
- [ ] In the notes for reviewers, paste: "Needs Node 22 or newer. Run `npm ci`, then `npm run build`. The add-on is output/wordtide-<version>-firefox.zip. The word lists in src/packs are checked in; the Python scripts in scripts/ only rebuild them and are not needed for the build."
- [ ] **Listing:** name `wordtide: learn languages while you browse`, add-on URL `wordtide`, summary, long description, categories, tags, license MIT, homepage and support site, and the five screenshots. The manifest sets `data_collection_permissions` to none, so no data consent screen shows.
- [ ] Add the support email you want to show, or leave it empty.
- [ ] Submit. A new listed add-on goes to review before it is public; automatic checks may pass it quickly, and a human may look later.

### Microsoft Edge Add-ons

Cost: free.

- [ ] Sign in at https://partner.microsoft.com/dashboard/microsoftedge/ with a Microsoft account and register as an Edge extension developer (individual, no fee).
- [ ] **Create new extension** and upload `wordtide-<version>-edge.zip`.
- [ ] **Availability:** Public, all markets.
- [ ] **Properties:** choose the category, add the website (https://github.com/Jatinprajapati7869/wordtide) and a support URL or email.
- [ ] **Privacy:** paste the single purpose and the permission texts above, remote code **No**, certify the data usage statements, and enter the privacy policy URL.
- [ ] **Store listing (English):** paste the long description, upload `logo-300x300.png`, the five screenshots and the small promo tile, and enter the search terms. The name and short description come from the manifest.
- [ ] In the notes for certification, say that wordtide needs no account, sign-in or test data: open any article, and swapped words show with a dotted underline.
- [ ] Publish.

