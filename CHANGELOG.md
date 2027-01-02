# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A local, one-time rate and share prompt in the popup after 25 known words across all languages. (#325)

- The review page can show English first so you recall the word you are learning, and it remembers which way you last chose.
- Current and best daily streaks in the toolbar popup, per language. A day counts when a word was seen or marked known. Streaks stay in this browser with activity and are not copied by sync.
- The toolbar icon shows how many words are due for review in the current language, and hides the badge when none are due or when wordtide is off. (#152)
- The welcome page puts language and starting level beside the live demo, and shows one swapped word as English → the translation, so a first run can set up without scrolling.
- Skip swapping on a built-in list of editors, webmail, banking and login or checkout pages, where changing the text would get in the way. Documentation sites stay on. The per-site switch still follows only the sites you turned off.
- Expand the built-in skip list with more webmail, banking and wallet hosts. (#181)
- The settings page shows the browser’s assigned on/off keyboard shortcut beside the master switch, and hides it when there is no assignment. (#302)
- The settings page’s Words per page choices show the page cap (15, 30 or 60) and how far apart swaps sit.
- A "Wrong swap?" link on the word card opens the GitHub report form with the two words and their language filled in. It does not include the sentence or page address. (#105, #229)
- Export the current language’s Still learning words as Anki cards from the settings page. Each note has a stable id so importing again updates it, tags for the language and Still learning, and a separate reading field when the pack has one (kana for Japanese).
- Each word in Settings → Your words shows its translated word (and reading when the pack has one) alongside the English word, and search matches both. (#119)
- An “I know it” action on Still learning words in the settings page, so you can mark a word known without finding it again on an article. (#108)

### Changed

- Long articles and infinite-scroll feeds stay lighter: the page scan stops once the word cap is used, and the live watcher detaches until the address changes.
- Extension pages now ship a strict content security policy (`script-src 'self'`, no plugins, connect only to the extension itself), and the Firefox add-on names Gecko 140 as its minimum so `data_collection_permissions` is understood. Permissions stay `storage` and `activeTab`.

### Fixed

- IPv6 addresses (such as `[::1]`) can be paused in Settings and are preserved when importing a backup or syncing settings, just as when paused from the popup. (#324)

- Record a word graduated by review on the review’s local day, keeping known counts and streaks on that day. (#297)

- Close the word card when the page or a scrolling panel moves, or the window is resized, so its arrow no longer points at unrelated text. (#301)
- A backup file now includes each language's day counts and streaks, so moving to a new browser or profile keeps the streak and this week's counts. Older backup files without them still import, and adding a file's marks combines the days and keeps the higher best streak. (#300)

- Removing a Still learning word in settings keeps keyboard focus on the same action in the next or previous row. (#289)
- Clearing a known word now removes it from stored activity so weekly known counts stay accurate, while preserving the streak (including on older records without an explicit streak). (#286)
- Backup imports and sync keep the first 2,000 distinct valid turned-off sites, even when the list contains duplicates or invalid entries. (#298)

- Localize the "No matches" empty-search message in Settings → Your words across all supported UI locales. (#290)
- URLs and file paths wrapped in parentheses, quotes or angle brackets (and Markdown links) are left as written instead of having words inside them swapped. (#237)

- The toolbar due-count badge reads marks from storage instead of loading the word lists into the background script. Words that are no longer in the pack do not count, matching the review page.
- Keep swapped words visible in forced-colors (high contrast) mode. (#110)
- French UI includes the skip-page popup note (`popupSkipNote`).
- The popup now says when the page is on a built-in skip host or path (webmail, banks, editors, sign-in or checkout) and disables the per-site switch, which would otherwise do nothing. (#188)
- A capitalised word that starts a text node in the middle of a sentence, such as `Grace` in `My sister <b>Grace</b> called me.`, is no longer treated as a sentence start and swapped; the first word of a paragraph, heading or list item still swaps. (#185)
- Leave text inside elements with the `hidden` attribute untouched, so hidden panels and templates are not swapped and do not use up the page word cap. (#183)
- Leave words inside links unchanged so clicks and Enter still follow the link. (#186)
- Leave hyphenated compounds such as `father-in-law` intact instead of translating individual parts. (#138)
- Tab stays on the open word card and cycles its actions, so a keyboard or screen reader can pronounce or mark a word without falling into the page. The card is a modal dialog; Escape still returns focus to the word.
- Importing a backup while word-mark sync is on no longer loses the imported marks to a later copy on another browser. (#159)
- Pronunciation waits for the browser’s voices to finish loading, prefers a local voice that matches the word’s language, and cancels speech already in progress before starting the next word. When the engine is present but has no voices (Firefox on some Linux setups) the speaker button stays hidden.
- Skip a malformed word-list row when a pack loads, instead of taking the content script down. A repeated English word keeps the first row; empty targets, levels outside 1–6, readings on non-Japanese lists, and regional varieties the pack does not offer are dropped.
- Text inside SVG and MathML is left alone, including nested `text` and `tspan`. Those elements keep lowercase tag names, so they used to miss the skip list and HTML spans landed in diagrams and formulas.
- Missing or empty UI translations fall back to English, then to the message key.

- Leave prose labelled with a non-English language unchanged, including quotes inside English pages. (#137)

- Possessives and contractions written with a curly apostrophe (`’`, U+2019) or modifier apostrophe (`ʼ`, U+02BC), such as `friend’s`, stay as one token so the base word is no longer swapped separately. (#106)

## [0.2.0] - 2026-12-10

### Added

- English to Portuguese word list of 4,000 nouns and adjectives in the same six frequency levels as Spanish, built from FrequencyWords and WikDict. The list is Brazilian by default, and the popup and settings page offer Brazil or Portugal: about 50 everyday words (bus is ônibus or autocarro, juice is suco or sumo) change. The swap is the bare word, without an article or gender agreement.
- A review list for words you marked "Still learning". The popup shows "Review N due" and opens a page that shows one word at a time: reveal the English, then "Got it" or "Again". A right answer waits 1, 2, 4, 8, then 16 days; "Again" goes back to 1 day; six right answers in a row mark the word known. The schedule is saved with your marks, in backups, and in word-mark sync (a few bytes per learning word).
- English to Italian word list of 4,000 nouns and adjectives, in the same six frequency levels as Spanish, built from FrequencyWords and WikDict. The swap is the bare word, without an article or gender agreement.
- Store submission kit for Chrome, Firefox and Edge: five 1280×800 store screenshots, a 440×280 promo tile and a 300×300 logo in `docs/store-assets/` (rebuilt with `npm run store-assets`), per-store listing text, permission justifications and a submission checklist in `docs/store-listing.md`, and `npm run zip:edge` for the Edge package.
- A Furigana switch on the settings page, in the Reading section. Like the popup's switch, it only shows when Japanese is chosen.

### Fixed

- On the settings page, a word search that matches nothing now says "No matches" instead of "None yet". The sites list still says "None yet" when it is empty.

### Changed

- A new look on every screen, with the same behaviour. The toolbar popup opens with a "Time to review" block (words due, the next few words, "Review now"), then large known, learning and seen-today counts with a 7-day bar chart, and buttons for level and words per page. The word card reads like a dictionary entry, with a large word, a speaker button and two filled actions; swapped words on a page have a tinted background and a thicker underline. The review page is a flashcard with a progress bar, stage chips, a very large word, the answer in its own box, and Again and Got it along the bottom. The settings page has a sidebar for its sections and shows your words as filterable rows tagged Known or Still learning. The welcome page has a headline beside a live demo window and three numbered setup steps. Words you are still learning are marked in yellow; the brand teal is kept for actions. The screens share one `tokens.css`. (#97 to #102)
- The store screenshots are made again from the new look. The popup picture is cut to the popup's own height, and the Japanese picture waits for the card to finish fading in.
- The store name and summary say what wordtide does. Chrome and Edge show "wordtide: learn Spanish, Japanese, French and German while you browse"; Firefox keeps "wordtide". The summary now starts with "Free, offline, no account."
- New extension icon: a green rounded square with an open cream book and a teal wave. The 16, 32, 48 and 128 px icons and the README logo use it.

## [0.1.1] - 2026-12-08

### Added

- Chrome strings (popup, settings, welcome, word card, and the store name) live in `public/_locales/en/messages.json`, so a later UI language is a copied catalog rather than a code change. English is unchanged. (#77)
- Add marks from a file on the settings page. It keeps your settings and the words already marked here; if both marked the same word, the file's mark is kept. Importing still replaces everything. (#74)
- Today's and this week's unique words seen and marked known, in the toolbar popup. Counts stay in this browser (`storage.local`) and are not copied by sync or backup. (#75)
- A keyboard focus ring on the toolbar popup, matching the settings page and the word card, in light and dark. The popup paints an explicit white background in light mode so the contrast already tested is what you see. (#71)
- Accessible names on settings chips so a screen reader hears that a word mark will be taken back, or that wordtide will turn back on at a site. The site field is described by the existing hint. The popup On checkbox is named "wordtide is on", and the known/learning counts are a live region. (#71)
- A speaker button on the word card. It pronounces the shown word with the browser's own speech synthesis, in Spanish, Japanese, German or French, and stays hidden when the computer has no voice for that language. Japanese uses the kana reading when the list has one. (#58)
- Keyboard access for swapped words. Tab to one, Enter or Space opens the card, Escape closes it and puts focus back on the word. The card is named for screen readers, and a focused word shows a ring. (#60)
- A keyboard shortcut (Alt+Shift+W) to turn wordtide on or off. Change it at chrome://extensions/shortcuts, or in Firefox under Manage Extension Shortcuts. (#59)
- A demo GIF in the README of swapped words, the word card, and the popup. (#57)
- Dark color scheme for the word card, the toolbar popup, and the swapped-word highlight, following the OS setting. Light mode is unchanged. (#56)
- Regular Spanish noun plurals. "houses" becomes "casas", and marking it marks "house". Irregulars, verbs, and the other languages stay as they are. (#47)
- English to French word list of 4,000 nouns and adjectives from FrequencyWords and WikDict. The swap is the bare word, without an article or gender agreement. (#38)
- English to German word list of 4,000 nouns and adjectives, in the same six frequency levels as Spanish. Nouns are shown bare and capitalised ("Haus", not "das Haus"). (#37)
- Optional sync of language, level, words per page, the on/off switch, turned-off sites, the Spanish variety and furigana across browsers, through the browser's own account. Off unless you turn it on. Word marks have a second switch, also off until you turn it on. Marks that do not fit stay on this browser. (#39, #62)
- Swaps inside open shadow roots and same-origin frames, sharing one page of spacing and one cap. Closed shadow roots and cross-origin frames are left alone. (#41)
- A Spanish variety in the popup and on the settings page: Spain or Latin America. Words that differ (such as computer, car and potato) follow the one you pick, and the page is tagged `es-ES` or `es-419`. Until you pick, the word list stays as it was. Word marks stay on the English word. (#35)
- Furigana above Japanese words, turned on from the popup. The page updates without a reload. (#33)
- Search on the settings page. It filters Known and Still learning as you type, and the counts match what is on screen. (#34)
- English to Japanese word list of about 1,900 nouns and adjectives from JMdict, with the kana reading on the card. (#9)
- Language picker in the popup. Each language keeps its own level and word marks. (#9)
- A line in the popup linking to the data sources and their licenses. (#9)
- A settings page: language, level and density, the sites where wordtide is off (add or remove), and the words you marked, where one click takes a mark back. (#25)
- Export and import of your settings and word marks as a file, and a button to forget the words in one language. (#25)
- A welcome page on first install, with a live demo and a choice of language and starting level. (#25)
- The browser check can run in Firefox (`npm run verify:firefox`). (#63)

### Changed

- Turning off a site now also turns it off on its subdomains. (#25)
- On a page that has used its swaps, the live watcher stops walking new nodes until the address changes, and a large burst of additions is scanned in short slices instead of one long turn. (#76)
- The Spanish word for toilet is now inodoro. retrete is old-fashioned in Spain and in Latin America. (#35)

### Fixed

- Single-page apps keep getting swaps as you move between views. Before, a page's swaps were used up after a few views and never came back. (#26)
- Text a page changes in place, such as a headline or a counter, is now swapped. Changes are gathered and handled together, so a page that updates constantly costs one pass. (#26)
- An error while swapping can no longer reach the page. After repeated errors wordtide stops on that page. (#26)
- The English to Spanish word list now leaves out words whose meaning depends on the sentence ("staff", "feel", "nut"), picks the most common Spanish word, and drops names and adult terms. (#9)
- The English to Japanese list, levels 4 to 6, replaces clearly wrong or unnatural matches (for example "tool" is 道具, "distinction" is 区別, "physiology" is 生理学) and drops words whose only match was a different sense or an adult term. (#36)
- Turning a site off from the popup on www.example.com now turns it off on example.com and its other subdomains, not only on www. A host that is only www plus a TLD (www.com) stays that host, so other .com sites keep swapping. The settings page does the same, and does not add a host that is already covered. (#72)
- The toolbar popup sets its width on `html` as well as `body`, so Firefox sizes the panel to 280px. (#63)
- Turning on settings sync and word-mark sync still works in Firefox, which does not expose `storage.sync` quota constants. (#63)
- Same-origin frames that finish loading before the page watcher starts, or that fire `load` on a document already being watched, are still swapped. Firefox often hits this; Chromium often does not. (#63)

## [0.1.0] - 2026-11-28

First test version. English to Spanish only.

### Added

- Manifest V3 extension for Chrome and Firefox, built with WXT.
- Swaps a few words on pages you read into Spanish, at your level, with the original shown on hover.
- Click a swapped word to mark it "I know it" or "Still learning".
- Level moves up when most of the words you marked at your level are known.
- Popup with on/off, per-site off, level, words per page, and known/learning counts.
- Offline word list of 4,000 nouns and adjectives in six frequency levels, built from
  FrequencyWords and WikDict (CC BY-SA 4.0).
- Language pack interface so more languages can be added.
- Extension icon.

[Unreleased]: https://github.com/Jatinprajapati7869/wordtide/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Jatinprajapati7869/wordtide/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/Jatinprajapati7869/wordtide/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/Jatinprajapati7869/wordtide/releases/tag/v0.1.0
