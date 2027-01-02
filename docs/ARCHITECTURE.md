# Architecture

wordtide swaps a few words on the page you are reading into the language you are learning. Everything runs in the browser from word lists bundled with the extension. There is no wordtide server and the extension makes no network call of its own. Settings can be copied through the browser's own sync when that is turned on.

## How a page gets swapped

```text
page text ──► readableTextNodes (dom.ts)   // also open shadow roots and same-origin frames
                    │ one text node at a time
                    ▼
              plan(text) (swap.ts)  ◄── pack (pack.ts), level + density + word marks (store.ts)
                    │ list of Swap { start, end, shown, entry, ... }
                    ▼
              applySwaps (dom.ts)  ──►  <span class="wordtide-word" role="button" aria-haspopup="dialog" data-source data-original data-target data-reading>
                    │
                    ▼  click / Enter / Space
              card (card.ts) ──► "I know it" / "Still learning" ──► markWord (store.ts) ──► level may go up
                                 "Wrong swap?" ──► GitHub issue form (the two words only)
```

The content script (`src/entrypoints/content/index.ts`) wires these together. It re-renders whenever the saved settings change, and uses a `MutationObserver` to swap text that the page adds later. The script is injected into every frame so each one gets the highlight stylesheet. Only the top frame swaps: it walks same-origin frames and open shadow roots with one planner, so the spacing and the page cap stay one page's worth. A cross-origin frame returns without editing its text. Each frame document has its own card, because a click inside a frame does not reach the parent.

## Module map

| File | Job | Touches the DOM? |
| --- | --- | --- |
| `src/lib/pack-ids.ts` | The language ids, the six levels, and the regional variety check (Spain and Latin America for Spanish, Brazil and Portugal for Portuguese), without the word lists. Sync uses it so the background page does not load the lists. A new language is added here and in `pack.ts`. | No |
| `src/lib/pack-keys.ts` | The `storage.local` key (`keys:<pack>`) for a pack's English sources. Pages that load `PACKS` write it; the toolbar badge reads it. | No (storage only) |
| `src/lib/pack.ts` | The `Entry` and `LanguagePack` types and the bundled packs (`PACKS`). Add a language here and in `pack-ids.ts`. | No |
| `src/lib/swap.ts` | Decides which words to swap. `createPlanner` returns a function that turns a text into `Swap`s, keeping the spacing (`DENSITY`) and the per-page cap across calls. `isEligible` says whether an entry shows at your level. `nextLevel` moves you up when you know most of the words you marked. Also keeps the page's capitalisation and skips capitalised mid-sentence words, which are usually names. Possessives and contractions with a curly or modifier apostrophe stay one token. For Spanish, a variety picks `entry.variants` and sets the language tag to `es-ES` or `es-419`. A regular noun plural uses the singular entry, so marking "houses" marks "house". | No |
| `src/lib/dom.ts` | `readableTextNodes` finds prose and skips code, form fields, editors, scripts and anything marked `translate="no"` or `aria-hidden`. It also walks open shadow roots and same-origin frames. The closest `lang` declaration decides whether to skip non-English prose; missing, empty, malformed and `und` values do not block swaps. Each frame uses its own document language. Closed shadow roots and cross-origin frames are skipped. `applySwaps` replaces ranges of a text node with `<span class="wordtide-word">`, and with furigana on wraps a word that has a reading in `<ruby>`. `restore` puts the page's own words back, including inside those trees. | Yes |
| `src/lib/review.ts` | The review schedule, as pure functions with the time passed in: `grade` (Leitner boxes 1 to 5, waits of 1, 2, 4, 8 and 16 days, graduate after the sixth pass), `dueCount`, `dueWords`, `pruneReview`, `readSchedule`. A word's schedule is `{ box, due }` in `review:<pack>` in `storage.local`; a learning word with none is due now. `dueCount` takes the pack's source keys so a mark whose word left the list is not counted. It does not import the word lists. The toolbar badge applies the same rule without importing this module. | No |
| `src/lib/anki.ts` | Tab-separated Anki text for the current language's Still learning words. Front is the shown translation (plus kana for Japanese when the entry has a reading), back is the English word, tags are `wordtide <pack>`. Regional variety picks the front the same way a page does. Null when there is nothing to export. | No |
| `src/lib/sync.ts` | The sync rules: settings (the later stamp wins; a tie keeps the local copy) and word marks (merge by word, later stamp, "still learning" on a tie, keeping the review schedule when only one side has one). Byte limits, compact chunks under 8 KB. A learning row may carry two more numbers, the box and the due time in hours after the chunk's base stamp. | No |
| `src/lib/settings-sync.ts` | Saves settings in `storage.local` and, when sync is on, copies them to `storage.sync`. The background page imports this and not the word lists. | No (storage only) |
| `src/lib/progress-sync.ts` | Word marks in `storage.sync` when that switch is on: compact chunks, merge, and a local-only fallback when they do not fit. Also imported by the background page, without the word lists. | No (storage only) |
| `src/lib/activity.ts` | Unique words seen and marked known, by local calendar day, in `storage.local` (`activity:<pack>`). Keeps about a week. Not synced and not in the backup file. | No (storage only) |
| `src/lib/badge.ts` | Paints the toolbar due-count badge. Counts learning words from storage that are still in the pack. Pages that already load `PACKS` write the English sources to `keys:<pack>`; the badge reads that key. Must not import `PACKS`, `reviewCards`, or `i18n`, so the background page does not load the word lists or the UI catalog. | No (toolbar only) |
| `src/lib/store.ts` | Word marks in `storage.local`, plus the settings functions above. Each pack has its own level (`levels`) and its own marks (`progress:<pack id>`). A level saved by 0.1.0 still applies to Spanish. `variants` holds the regional variety of each language (Spain or Latin America for Spanish, Brazil or Portugal for Portuguese), so choosing in one does not change another. An older save has one `variant` instead, which is read as the Spanish choice (or the Portuguese one when it is `br` or `pt`), and it is kept in step with the Spanish entry. A language without a choice keeps the list's own words. Marking a word known records it in `activity.ts` and drops its review schedule. `reviewWord` saves one review and, on the sixth pass in a row, marks the word known through the same code as "I know it". | No (storage only) |
| `src/lib/live.ts` | `createLive` keeps a page swapped while it changes. It gathers added nodes and text changes for 100 ms, scans them in short slices, and once the page has used its swaps it ignores further mutations until the address changes. It starts a new budget when the address changes (single-page apps), ignores its own edits, and stops after repeated errors so a bug never breaks the page. It also watches open shadow roots and same-origin frame documents, which a single observer cannot see, including frames that already finished loading. | No (watches it) |
| `src/lib/speech.ts` | Picks a `speechSynthesis` voice for a swapped word. Returns null when none match. Japanese speaks the kana reading when the entry has one. | No |
| `src/lib/variant-picker.ts` | Fills the popup's and the settings page's variety picker for the chosen language and hides it when the language has none. Spanish keeps "the word list"; Portuguese has only Brazil and Portugal, and shows Brazil until the reader picks. | Yes |
| `src/lib/tokens.css` | Shared colours, type and spacing. `:root, :host` so the word card's shadow root reads the same values. Follows the OS light or dark color scheme. | No |
| `src/lib/controls.css` | Shared switches, segmented controls and the wordmark, used by the popup and the full-page screens. | Yes |
| `src/lib/page.css` | Shared look for the welcome, settings and review pages. Imports `tokens.css`, `controls.css` and the page highlight sheet. | Yes |
| `src/lib/i18n.ts` | Chrome strings: `t()` and `applyI18n()`. Uses `browser.i18n` when it exists, otherwise the English catalog. | No |
| `src/lib/sites.ts` | `normalizeHost` turns what a person types into a host name. `isSiteDisabled` matches a site and its subdomains. `SKIP_HOSTS` and `isBuiltInSkip` keep editors, webmail, sign-in and payment pages untouched; `siteToDisable`, `sitesWith` and `sitesWithout` manage the saved list. | No |
| `src/lib/site-access.ts` | Detects Firefox and checks whether `<all_urls>` access is granted, so the popup and welcome page can show the site-access note. Returns false on Chrome or an unavailable permission API. | No (permissions only) |
| `src/lib/backup.ts` | The backup file: `createBackup`, and `parseBackup`, which refuses files that are not wordtide backups and drops what it does not recognise inside real ones. A file may carry an optional `review` map (box and due time per learning word); files without it still import, and those words are simply due. | No |
| `src/entrypoints/content/index.ts` | The content script. Runs in every frame. The top frame plans and applies swaps for the page and its same-origin frames, restores the page, watches for new content, and gives each frame document a card. Other frames do nothing. | Yes |
| `src/entrypoints/content/card.ts` | The small card under a clicked or focused word, in a shadow root so page styles do not leak in. Shows the target, its `reading` (kana for Japanese) and the original, a speaker button when a voice exists, and a "Wrong swap?" link that opens the GitHub report form with the two words, never the sentence or page address. Focus moves to the first button; Escape closes it and puts focus back on the word. Follows the OS light or dark color scheme. | Yes |
| `src/entrypoints/content/style.css` | How swapped words look on the page: a teal underline, amber when the word is still learning. Fixed colours so the highlight stays readable on both light and dark pages. | Yes |
| `src/entrypoints/content/word-css.ts` | The same highlight rules as `style.css`, for open shadow roots which do not receive the injected sheet. Keep the two copies in lockstep. | Yes |
| `src/entrypoints/background.ts` | Opens the welcome page on a fresh install, applies settings and word marks that arrive through browser sync, watches settings and progress sync, refreshes the due-count toolbar badge, and turns wordtide on or off from the keyboard shortcut. | No |
| `src/entrypoints/options/` | The settings page: language, regional variety, level, density, furigana when the pack has readings, sites where wordtide is off, your marked words (search them, click one to take the mark back), export, Anki export, import, add marks from a file, reset, and the sync switches. `words.ts` filters the two lists. | Yes |
| `src/entrypoints/welcome/` | The page shown once after install, with a live demo built from the real planner and DOM code. `demo.ts` holds the demo text, which `test/welcome.test.ts` checks swaps at the starting levels of every pack. | Yes |
| `src/entrypoints/popup/` | The toolbar popup: language, on/off, a "Time to review" block (due count, a peek at the next words, "Review now"), known, learning and seen-today counts, a seven-day bar of unique words seen, this week's known count, regional variety, level, words per page, furigana when the pack has readings, and off on this site. Follows the OS light or dark color scheme. `activeTab` is how it knows the current tab's host. | Yes |
| `src/entrypoints/review/` | The review page (`review.html`, opened from the popup). `cards.ts` turns the due words into cards, using the regional variety like a page does. `view.ts` shows one card at a time: word (with its reading for Japanese), a speaker when a voice exists, Show answer, then Got it or Again (keys 1 and 2 after the answer is shown). `main.ts` saves each answer with `reviewWord` in `store.ts`, which also marks a graduated word known, so the level can go up as it does after "I know it". At most 20 words per sitting. | Yes |
| `src/packs/*.json` | Generated word lists: `{ source, target, level, partOfSpeech, reading?, variants? }`. English to Spanish, French, Japanese, German, Italian and Portuguese. Do not edit by hand. | No |
| `public/_locales/` | WebExtension locale files. English (`en`) is the default. Copy `en/messages.json` to add a UI language. | No |
| `scripts/` | Python scripts that build the word lists, their reviewed `*-overrides.json`, `en-es-variants.json` and `en-pt-variants.json` files, the Playwright check (`screenshot.mjs`), Firefox via geckodriver (`screenshot-firefox.mjs`, `firefox-webdriver.mjs`), `bench.mjs`, `record-demo.mjs` and `store-assets.mjs`. | No |
| `wxt.config.ts` | Manifest for Chrome and Firefox (MV3). Permissions are only `storage` and `activeTab`. A `toggle` command (Alt+Shift+W) turns swaps on or off. Name, description and the command text come from `_locales`. | No |

## Ideas worth keeping in mind

- **`swap.ts` stays pure.** It takes a `LanguagePack` and returns positions. That is why most behavior is tested in jsdom without a browser, and why a new language only needs data plus a word pattern.
- **A pack is data.** `LanguagePack.wordPattern` matches one word of the source language, `entries` maps the lowercase source word to its `Entry`. Entries are one word to one word, so a word whose meaning depends on the sentence is left out of the list rather than guessed.
- **Levels are frequency bands.** Level 1 is the most common words. A word shows when it is at your level or you marked it as learning, and never once you marked it known.
- **Every swap can be undone.** The span keeps the page's text in `data-original`, which is what `restore` and the hover title use.
- **Nothing leaves through a wordtide server.** Settings leave `storage.local` only when sync is on, through the browser's own account. Word marks do the same, only after a second switch, and they carry each learning word's review schedule. If they do not fit, they stay in `storage.local`.

## Word lists

The files in `src/packs/` are generated. Their sources and the CC BY-SA 4.0 terms are in `NOTICE`, next to each other. Every entry has `partOfSpeech` for the English source word, `noun` or `adjective`.

| Pack | Script | Sources |
| --- | --- | --- |
| `en-es` | `scripts/build_pack.py` | FrequencyWords English and Spanish, WikDict en-es and es-en |
| `en-fr` | `scripts/build_pack_fr.py` | FrequencyWords English and French, WikDict en-fr and fr-en |
| `en-ja` | `scripts/build_pack_ja.py` | JMdict, using the English words of the Spanish list |
| `en-de` | `scripts/build_pack_de.py` | FrequencyWords English and German, WikDict en-de and de-en |
| `en-it` | `scripts/build_pack_it.py` | FrequencyWords English and Italian, WikDict en-it and it-en |
| `en-pt` | `scripts/build_pack_pt.py` | FrequencyWords English, Brazilian (`pt_br`) and Portugal (`pt`) Portuguese, WikDict en-pt and pt-en |

French swaps are the bare dictionary word, with no article and no gender agreement. Hand-reviewed fixes are in `scripts/en-fr-overrides.json`, and the script refuses a fix WikDict does not list.

Portuguese swaps are the bare dictionary word, in lowercase with its accents. The list word is the Brazilian one, and `variants` holds `{ br, pt }` for the words that differ between the countries (`scripts/en-pt-variants.json`). `build_pack_pt.py` stops unless both are WikDict translations and the Brazilian and Portugal frequency lists show each word at home at least twice as often as abroad. Hand-reviewed drops, fixes and additions are in `scripts/en-pt-overrides.json`; the script refuses a fix or addition WikDict does not list.

German nouns are stored bare and capitalised (`Haus`, not `das Haus`). Adjectives stay lowercase. A compound is one unhyphenated word (`Handschuh`); phrases and hyphenated forms are left out. Verbs, including separable verbs, are left out. Hand-reviewed fixes are in `scripts/en-de-overrides.json`, and the script refuses a fix WikDict does not list.

Italian swaps are the bare dictionary word, in lowercase with its accents, and an adjective is its masculine singular form. The selection is `best_translation` in `scripts/build_pack.py`, called from `scripts/build_pack_it.py` with the Italian word pattern, a vulgar-word list and `unlisted_ok`. WikDict's it-en file has no entry of its own for many common Italian words (`mondo`, `piccolo`, `amico`), so the round-trip check is skipped for those and the other checks (frequency, sense coverage, part of speech) still apply. That makes the hand-reviewed drops and fixes in `scripts/en-it-overrides.json` carry more weight than for the other packs, and the script refuses a fix WikDict does not list.

## Tests

| Test | Covers |
| --- | --- |
| `test/swap.test.ts` | The planner and `nextLevel`, with small fake packs |
| `test/dom.test.ts` | Applying and restoring swaps in jsdom, which nodes are skipped, and shadow roots and frames |
| `test/card.test.ts` | The word card: content, marks, the pronounce button, the Wrong swap? link, keyboard open and Escape, focus return, and words inside frames and shadow roots |
| `test/store.test.ts` | Settings, per-language levels, the 0.1.0 migration, word marks (with `browser.storage` mocked), and toggling on/off |
| `test/activity.test.ts` | Daily unique words seen and marked known, week totals, pruning, per-language storage, and that activity stays out of the backup |
| `test/sync.test.ts` | Which synced copy wins, the 8 KB and 100 KB limits, mark merge and chunking, that sync stays empty until it is turned on, and that flipping on/off is copied |
| `test/sites.test.ts`, `test/backup.test.ts`, `test/store-data.test.ts` | Host names and subdomains, reading and refusing backup files, un-marking words, export then import |
| `test/speech.test.ts` | Voice picking for each pack language, Spanish varieties, Japanese readings, and no matching voice |
| `test/review.test.ts`, `test/review-view.test.ts` | The schedule (boxes, waits, graduation, due order and count), the review cards, and the review screen: reveal, focus, answers, the summary. Saving, export/import and sync of schedules are in `test/store-data.test.ts`, `test/backup.test.ts` and `test/sync.test.ts` |
| `test/badge.test.ts` | Toolbar due-count badge: the painted count, colours, hiding when off or nothing is due, refresh on storage and tab activity, and that the background does not import the word lists |
| `test/anki.test.ts` | Anki export: learning words only, sort order, regional varieties, Japanese readings, HTML escaping, empty export |
| `test/welcome.test.ts` | The welcome demo has swaps at the starting levels of every pack |
| `test/i18n.test.ts` | English catalog keys, `t()` substitutions, `applyI18n`, and that source keys exist in the catalog |
| `test/options-words.test.ts` | Search on the settings page filters Known and Still learning, updates the counts, and still takes a mark back |
| `test/options-focus.test.ts` | Focus moves to the next or previous row after removing sites and word marks, and back to the appropriate input when the list empties. |
| `test/options-furigana.test.ts` | The settings page Furigana row shows only when the pack has readings (Japanese) and saves the same setting the popup uses |
| `test/popup-options-a11y.test.ts` | Accessible names on the popup On switch, review button, settings chips, and the site field |
| `test/theme.test.ts` | Card, popup and page CSS follow the OS color scheme through `tokens.css`, the shadow copy matches `style.css`, and named color pairs meet WCAG AA. Page highlights use fixed colours. |
| `test/pack.test.ts`, `test/pack-shape.test.ts`, `test/french.test.ts`, `test/japanese.test.ts`, `test/german.test.ts`, `test/italian.test.ts`, `test/portuguese.test.ts` | Properties of the bundled word lists; `pack-shape.test.ts` checks the shape of every file in `src/packs/` |
| `test/portuguese-build.test.ts` | The Portuguese build script refuses a regional word the frequency lists do not back, a phrase, and an added word WikDict does not list |
| `test/variant-picker.test.ts` | The settings page's variety picker for Spanish and Portuguese, and that it follows the language |
| `test/variant-storage.test.ts` | The saved variety of each language: older saves with one variety, switching between Spanish and Portuguese, and sync and export |
| `test/live.test.ts` | Text set in place, bare text nodes, bursts, sliced flushes, the page budget, pausing after the cap, navigation, errors, shadow roots and frames |
| `test/activity-edges.test.ts` | Empty inputs, long and accented or CJK words, cleanup, duplicate days, and week-window boundaries |
| `test/axe-check.test.ts` | Accessibility allowlist coverage, selector matching, and which findings fail the check |
| `test/dom-edges.test.ts` | Empty and Unicode text, selector escaping, non-content elements, and nested frames and shadow roots |
| `test/lint-wordlists.test.ts` | Word-list row validation for duplicates, whitespace, casing, levels, parts of speech and variants |
| `test/live-edges.test.ts` | Nested frames, blocked frame access, late frame or shadow content, and empty pages |
| `test/manifest.test.ts` | Generated Chrome and Firefox permissions and Firefox-specific manifest fields |
| `test/options-pace.test.ts` | The settings page's words-per-page labels, caps, saved choice and spacing hint |
| `test/options-settings.test.ts` | The settings page's sync toggles, site-list form and removal, backup/Anki export, import validation and merge/replace, and reset confirmation |
| `test/overrides.test.ts` | Override file shape and consistency of drops, fixes and additions with generated packs |
| `test/package.test.ts` | Checksum packaging writes GNU sha256sum lines with file basenames |
| `test/size-budget.test.ts` | Raw and gzip size-budget comparisons, missing measurements and report formatting |
| `test/background.test.ts` | Service-worker boot watchers and catch-up, welcome tab on fresh install, and the toggle command |
| `test/content-script.test.ts` | Content-script rendering, settings and progress updates, built-in skip paths, live swap tracking, and render ordering |
| `test/popup-skip-note.test.ts` | Popup skip notice and disabled site switch on built-in skip hosts, sign-in paths, ordinary pages, and non-HTTP tabs |
| `test/site-access.test.ts` | Firefox permission detection, granted and withheld site access, error fallback, and the popup's Firefox access note. |
| `test/de-article.test.ts` | German noun articles in word-list loading, cards and Anki export; swaps themselves stay article-free. |
| `test/privacy.test.ts` | Privacy guards: `wxt.config.ts` permissions and `connect-src 'self'` CSP, and no network calls in `src/` |
| `test/screenshot-firefox.test.ts` | `wordKnownInStorage` helper checks for current-pack progress and today's activity |
| `scripts/bench.mjs` | `npm run bench` (builds first): a 750,000-word page, a feed that keeps adding posts (including after the swap cap), a single-page app that navigates, text rewritten in place. Fails on a main-thread block over 250 ms and on the two dynamic-page bugs |
| `scripts/screenshot.mjs` | Loads the built extension in headless Chromium, or real Firefox with `--firefox`, and checks a sample article. Run with `npm run verify` or `npm run verify:firefox` |
| `scripts/record-demo.mjs` | Records `assets/demo.gif` from the built Chrome extension on `scripts/fixtures/demo.html`. Run with `npm run record-demo` (needs ffmpeg) |
