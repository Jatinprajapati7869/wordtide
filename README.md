<p align="center"><img src="assets/icon.svg" width="96" alt="wordtide icon"></p>

# wordtide

[![CI](https://github.com/Jatinprajapati7869/wordtide/actions/workflows/ci.yml/badge.svg)](https://github.com/Jatinprajapati7869/wordtide/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![Word list: CC BY-SA 4.0](https://img.shields.io/badge/word%20list-CC%20BY--SA%204.0-lightgrey.svg)](NOTICE)
[![Release](https://img.shields.io/github/v/release/Jatinprajapati7869/wordtide)](https://github.com/Jatinprajapati7869/wordtide/releases/latest)

Swap a few words on the pages you already read into the language you're learning. Offline, adaptive, no account.

> **Demo GIF goes here.** Record one with `npm run dev`, a real article, and a click on a swapped word.

> **Test version.** This is a one-week experiment to find out whether people keep it switched on.
> It ships English → Spanish only, the word list has rough edges, and nothing is on a store yet.

## What it does

You read an English page as usual. wordtide swaps a handful of words for their Spanish
version, right inside the sentence: "My **padre** told a story about his first job."

- Hover a swapped word to see the English.
- Click it to mark **I know it** (it stops swapping, on every site) or **Still learning** (it keeps showing, in amber).
- Everything runs in your browser. No API key, no sign-in, no network calls. Your marks stay in `chrome.storage.local`.

The popup has an on/off switch, a per-site switch, your level, how many words to swap
per page, and how many words you know and are learning.

## How the levels work

The 3,800 or so words are grouped into six levels by how common they are in English:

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
capitalised words mid-sentence, which are usually names.

## Install from source

Needs Node 20+.

```sh
npm install
npm run build        # writes output/wordtide-<version>-chrome.zip and -firefox.zip
```

Prefer a prebuilt zip? Download it from [Releases](https://github.com/Jatinprajapati7869/wordtide/releases/latest) and load it the same way (unzip it first for Chrome).

- **Chrome / Edge**: open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, pick `output/chrome-mv3`.
- **Firefox**: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, pick `output/firefox-mv3/manifest.json`.
  Firefox may ask you to allow the extension on all sites before it runs.

Other commands:

```sh
npm test             # unit tests (vitest)
npm run typecheck
npm run verify       # build, load it in headless Chromium, check a sample article, save screenshots/
npm run dev          # live-reloading dev browser
```

## Data and license

The code is MIT (see `LICENSE`). The word list `src/packs/en-es.json` is CC BY-SA 4.0, built
by `scripts/build_pack.py` from [FrequencyWords](https://github.com/hermitdave/FrequencyWords)
(OpenSubtitles frequencies, English and Spanish) and [WikDict](https://www.wikdict.com/) (Wiktionary translations).
See `NOTICE` for attribution and what was changed. To rebuild it:

```sh
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-es.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/es-en.sqlite3
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/es/es_50k.txt
npm run build:pack -- en_50k.txt en-es.sqlite3 es-en.sqlite3 es_50k.txt
```

## Roadmap

1. **Japanese** next (English → Japanese, with kana readings). Language packs are a word list
   plus a word pattern (`src/lib/pack.ts`), and entries already have an optional `reading`.
2. Better grammar fit: plurals, and articles that match the Spanish noun's gender.
3. A review list of the words you're learning.
4. More languages, chosen by whoever turns up to help.

## Contributing

Bug reports, bad-swap reports and language packs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Known rough edges

- One meaning per word. Words with several common meanings ("staff", "feel", "nut") are left out, but a few that remain can still be off for the sentence.
- Only exact word forms swap: "house" does, "houses" doesn't.
- The frequency list comes from film subtitles, so it leans conversational.
