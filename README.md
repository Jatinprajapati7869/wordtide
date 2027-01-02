<p align="center"><img src="assets/icon.svg" width="96" alt="wordtide icon"></p>

# wordtide

[![CI](https://github.com/Jatinprajapati7869/wordtide/actions/workflows/ci.yml/badge.svg)](https://github.com/Jatinprajapati7869/wordtide/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![Word list: CC BY-SA 4.0](https://img.shields.io/badge/word%20list-CC%20BY--SA%204.0-lightgrey.svg)](NOTICE)
[![Release](https://img.shields.io/github/v/release/Jatinprajapati7869/wordtide)](https://github.com/Jatinprajapati7869/wordtide/releases/latest)

wordtide is a browser extension for people learning Spanish, French, German, Japanese, Italian or Portuguese. It swaps a few words on the English pages you already read into the language you're learning, and it runs offline with no account.

<p align="center">
  <img src="assets/demo.gif" width="800" alt="wordtide swapping Spanish words into a short story, opening the word card, then changing the level in the popup">
</p>

Install it from [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mjhndpnahdlgjkpinpminlnlekjeaboh) · [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/wordtide/) · Chrome: [load the zip from Releases](#install)

1. Install it, then open the wordtide popup from the toolbar.
2. Pick the language you're learning and a level.
3. Open any English page. Hover a swapped word to see the English, or click it to mark it known or still learning.

If it's useful, a star helps other people find it.

> **Test version.** This is a one-week experiment to find out whether people keep it switched on.
> It ships English → Spanish, English → French, English → Japanese, English → German, English → Italian and English → Portuguese, the word lists have rough edges, and it is on Microsoft Edge Add-ons and Firefox Add-ons. Chrome is not on a store yet.

## What it does

You read an English page as usual. wordtide swaps a handful of words for the language you
picked, right inside the sentence: "My **padre** told a story about his first job." In
Japanese it is "My **父親** told a story...", and the card shows the reading (ちちおや). Turn on Furigana in the popup or on the settings page to show that reading above the word.

- Hover a swapped word to see the English.
- Click it, or press Enter or Space when it is focused, to see the word, its kana reading for Japanese, and the English. A speaker button reads the word aloud when your browser has a voice for that language. Mark it **I know it** (it stops swapping, on every site) or **Still learning** (it keeps showing, in amber). **Wrong swap?** opens a GitHub report with those two words filled in, not the sentence or the page address. Escape closes the card.
- Words you mark **Still learning** come back for review. The popup's **Time to review** block shows how many are due and opens one word at a time from **Review now**: choose whether to start from the word you are learning or from English (wordtide remembers your last choice), say the other side to yourself, tap **Show answer**, then choose **Got it** or **Again**. A word you get right waits 1, 2, 4, 8 and then 16 days before it is due again, and **Again** sends it back to a one-day wait. After six right answers in a row it is marked known, the same as clicking **I know it**. Each sitting shows at most 20 words.
- Everything runs in your browser. No API key and no wordtide account. The extension makes no network calls of its own. It asks for `storage` and `activeTab` only. Settings and word marks stay in this browser (`storage.local`) unless you turn on sync, which copies them through your browser's own account. Word marks, and when each learning word is next due for review, have their own switch, off until you turn it on. The settings page can export them as a file, import that file (which replaces what is here), or add a file's word marks to the ones you already have.
- To study in Anki (2.1.54 or later), choose a language and click **Settings → Your data → Export words for Anki**. Open the downloaded text file with **File → Import** in Anki and choose a note type with front and back fields, such as Basic. It includes only **Still learning** words, with the displayed translation on the front and English on the back. Japanese exports include a separate kana `Reading` column between `Front` (Japanese) and `Back` (English). To keep the kana, use a note type with three fields and map `Front`, `Reading`, and `Back` to their corresponding fields. With a two-field note type such as Basic, manually map `Front` and `Back` and leave `Reading` unmapped. If multiple English words have the same translation, choose to import duplicates as new notes to keep them all.

The popup has a language picker, an on/off switch, a **Time to review** block (how many words are due, a peek at the next few, and **Review now**), known, learning and seen-today counts, a seven-day bar of unique words seen, how many you marked known this week, your current and best daily streak for that language (a day counts when a word was seen or marked known; streaks stay in this browser and are not copied by sync or backup), your level (kept separately for each language), how many words to swap per page, a per-site switch (turning it off on www.example.com turns it off on example.com too), and, for Japanese, a switch for furigana. For Spanish it also lets you choose Spain or Latin America. A few everyday words then change (computer is ordenador or computadora). For Portuguese you choose Brazil or Portugal (bus is ônibus or autocarro). Your word marks stay on the English word.

Press **Alt+Shift+W** to turn wordtide off or on. The popup's On checkbox follows. Change the shortcut at
`chrome://extensions/shortcuts` (Chrome or Edge), or in Firefox at `about:addons` → the gear next to wordtide →
Manage Extension Shortcuts.

## Features

- English pages into Spanish, French, Japanese, German, Italian or Portuguese, from lists bundled with the extension.
- Six frequency levels. Words at your level swap; easier ones are assumed known; harder ones wait. The level can move up on its own.
- Word card with hover, click or keyboard, a speaker, **I know it** / **Still learning**, and **Wrong swap?**.
- Spaced review of **Still learning** words, at most 20 per sitting.
- Spain or Latin America for Spanish, Brazil or Portugal for Portuguese, furigana for Japanese.
- Per-site off, including subdomains. Keyboard shortcut Alt+Shift+W.
- Offline: no wordtide account, no network calls of its own, permissions `storage` and `activeTab` only.
- Optional browser sync, a backup file (export, import, or add marks), and Anki export of learning words.

## How the levels work

The Spanish list has about 3,800 words, grouped into six levels by how common they are in English. The French, German, Italian and Portuguese lists each have 4,000 nouns and adjectives in those same bands. The Japanese list has about 1,900 of the Spanish list's words, grouped the same way, in the same proportions. The examples are for Spanish:

| Level | Words | Examples |
| --- | --- | --- |
| 1 | 300 most common | time, house, friend, money |
| 2 | next 300 | weather, castle, bread |
| 3 | next 500 | climate, glove, receipt |
| 4 | next 700 | solitude, threshold, infantry |
| 5 | next 900 | latitude, mammal, meticulous |
| 6 | the rest, about 1,100 | multitude, tripod, bloodhound |

These are frequency bands, not official CEFR levels. wordtide swaps words **at** your level,
plus any word you marked as learning. Easier words are assumed known; harder ones wait.

When at least 10 of the words you marked at your level are known, and they make up 80% or
more of your marks there, wordtide moves you up a level. It never moves you down on its own,
since learning words keep showing at any level. You can change the level in the popup.

Swaps are spread out: about one every 40, 20 or 10 words ("A few", "Some", "Lots"),
with at most 15, 30 or 60 per page. It skips code, form fields, editors, buttons, and
capitalised words mid-sentence, which are usually names. It also leaves text alone when
the page or a nearer element labels it as a language other than English.

## Install

Install from [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mjhndpnahdlgjkpinpminlnlekjeaboh) or [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/wordtide/). For Chrome, load it from source below.

Prefer a prebuilt zip? Download it from [Releases](https://github.com/Jatinprajapati7869/wordtide/releases/latest) and load it the same way (unzip it first for Chrome or Edge).

## Local development

Needs Node 22.12 or newer (Node 22.12+, 24 or 26). CI runs Node 22 and `.nvmrc` is 22.

```sh
npm install
npm run dev             # live-reloading Chrome with the extension loaded
npm test                # unit tests (vitest)
npm run typecheck
npm run verify          # build, load it in headless Chromium, check a sample article, save screenshots/
npm run verify:firefox  # the same check in Firefox
npm run build           # writes output/chrome-mv3, output/firefox-mv3, and output/wordtide-<version>-chrome.zip and -firefox.zip
```

`npm run dev:firefox` is the Firefox equivalent of `npm run dev`. Both need the browser installed.

To load a build by hand:

- **Chrome / Edge**: open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, pick `output/chrome-mv3`.
- **Firefox**: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, pick `output/firefox-mv3/manifest.json`.
  Firefox may ask you to allow the extension on all sites before it runs.

Other commands:

```sh
npm run zip:edge     # writes output/wordtide-<version>-edge.zip
npm run record-demo  # rebuild assets/demo.gif (needs ffmpeg)
```

## Data and license

The code is MIT (see `LICENSE`). The word lists in `src/packs/` are CC BY-SA 4.0. The Spanish list
is built by `scripts/build_pack.py` from [FrequencyWords](https://github.com/hermitdave/FrequencyWords)
(OpenSubtitles frequencies, English and Spanish) and [WikDict](https://www.wikdict.com/) (Wiktionary translations).
The French list is built by `scripts/build_pack_fr.py` from the same projects (English and French
frequencies, and WikDict en-fr / fr-en). The German list is built by `scripts/build_pack_de.py` from the same FrequencyWords project (English and German)
and WikDict (English to German). The Italian list is built by `scripts/build_pack_it.py` from the same projects (English and Italian frequencies, and WikDict en-it / it-en). The Portuguese list is built by `scripts/build_pack_pt.py` from the same projects (English, Brazilian Portuguese and Portugal Portuguese frequencies, and WikDict en-pt / pt-en). The Japanese list is built by `scripts/build_pack_ja.py` from [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project)
(© the Electronic Dictionary Research and Development Group, CC BY-SA 4.0).
See `NOTICE` for attribution and what was changed. To rebuild them:

```sh
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-es.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/es-en.sqlite3
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/es/es_50k.txt
npm run build:pack -- en_50k.txt en-es.sqlite3 es-en.sqlite3 es_50k.txt

curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/fr/fr_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-fr.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/fr-en.sqlite3
npm run build:pack:fr -- en_50k.txt en-fr.sqlite3 fr-en.sqlite3 fr_50k.txt

# Japanese reads the Spanish list for its English words, so build that first
curl -LO https://www.edrdg.org/pub/Nihongo/JMdict_e.gz && gunzip JMdict_e.gz
npm run build:pack:ja -- JMdict_e

# German
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-de.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/de-en.sqlite3
npm run build:pack:de -- en_50k.txt en-de.sqlite3 de-en.sqlite3 de_50k.txt

# Italian
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/it/it_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-it.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/it-en.sqlite3
npm run build:pack:it -- en_50k.txt en-it.sqlite3 it-en.sqlite3 it_50k.txt

# Portuguese: Brazil frequency first, then Portugal
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt_br/pt_br_50k.txt
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt/pt_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-pt.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/pt-en.sqlite3
npm run build:pack:pt -- en_50k.txt en-pt.sqlite3 pt-en.sqlite3 pt_br_50k.txt pt_50k.txt
```

## Store listing

The privacy policy for Chrome Web Store, Firefox Add-ons and Edge Add-ons is [PRIVACY.md](PRIVACY.md).
Listing text, permission justifications, the privacy statement and a submission checklist for the Chrome Web Store, Firefox Add-ons and Edge Add-ons are in [docs/store-listing.md](docs/store-listing.md). `npm run store-assets` rebuilds the store screenshots and promo images in `docs/store-assets/`. Chrome and Firefox store zips are built with `npm run package`; the steps are in [docs/releasing.md](docs/releasing.md).

## Roadmap

Next up: Chrome Web Store listing, and a one-time rate and share prompt.
See the [full roadmap](docs/ROADMAP.md) for what has shipped and what comes next, or the [roadmap issue](https://github.com/Jatinprajapati7869/wordtide/issues/22) for ways to help.

## Contributing

Bug reports, bad-swap reports and language packs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Known rough edges

- One meaning per word. Words with several common meanings ("staff", "feel", "nut") are left out, but a few that remain can still be off for the sentence.
- Latin America is one choice. Words that split further inside it (cake, apartment, banana, and others) stay as the list has them. A few of the Latin America words are the widespread one, not every country's.
- French, like Spanish, shows the dictionary word only. Articles and gender agreement are left for later.
- Italian is the same: the bare dictionary word, with no article. An adjective is its masculine singular form ("piccolo"), so it will not agree with the noun it sits next to. The Italian dictionary data is thinner than the others, so the list has had a lighter automatic check and a longer hand-reviewed set of drops (`scripts/en-it-overrides.json`). No native speaker has reviewed it yet.
- Japanese is nouns and adjectives only, and some picks are the formal word rather than the everyday one. The card always shows the kana reading. Furigana above the word stays off until you turn it on in the popup or on the settings page.
- German nouns are shown without their article, so the gender is not on the page ("Haus", not "das Haus"). Compounds stay one word ("Handschuh"). Verbs, including separable verbs, are left out.
- Portuguese is the bare dictionary word, with no article. An adjective is its masculine singular form ("pequeno"), so it will not agree with the noun it sits next to. The list is Brazilian by default, and about 50 words have a Portugal form (`scripts/en-pt-variants.json`). Only single words are listed, so pairs such as "café da manhã" and "pequeno-almoço" are left out, and pairs that differ only in older Portugal spellings (such as arquitectura) are not variants. WikDict is thin for Portuguese, so the list has had a long hand-reviewed set of drops and additions (`scripts/en-pt-overrides.json`). Levels 1 to 3 were read word by word and levels 4 to 6 skimmed. No native speaker has reviewed it yet.
- Regular Spanish noun plurals swap ("houses" becomes "casas"). Irregular plurals, verbs, and the other languages stay exact: "children" does not swap.
- The frequency list comes from film subtitles, so it leans conversational.
