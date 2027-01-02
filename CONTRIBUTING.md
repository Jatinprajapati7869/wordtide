# Contributing to wordtide

Thanks for helping. wordtide is an early test version, so small, focused changes are the easiest to review.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

If you enjoyed working on wordtide, a star on the repo helps other people find it.

## Quick start

You need [Node.js](https://nodejs.org/) 22.12 or newer (Node 22.12+, 24 or 26; CI runs Node 22 and `.nvmrc` is there if you use nvm) and Git. Python 3 is only needed to rebuild word lists. A [dev container](.devcontainer/devcontainer.json) with Node 22 is included if you would rather not install anything.

```sh
git clone https://github.com/Jatinprajapati7869/wordtide.git
cd wordtide
npm ci
npm run dev         # live-reloading Chrome; npm run dev:firefox for Firefox
npm test            # unit tests (vitest)
npm run typecheck   # strict TypeScript
npm run verify      # build, load it in headless Chromium, check a sample article
npm run verify:firefox
npm run build       # builds output/chrome-mv3 and output/firefox-mv3, plus zips
```

If `npm test`, `npm run typecheck` and `npm run build` pass, your setup works. `verify` and `verify:firefox` need the browsers described below.

### Run it in a browser

- **Live reload:** `npm run dev` opens Chrome with the extension loaded and reloads it when you save. `npm run dev:firefox` does the same in Firefox. Both need the browser installed.
- **Load a build by hand:**
  - Chrome or Edge: open `chrome://extensions`, turn on Developer mode, choose *Load unpacked* and pick `output/chrome-mv3`.
  - Firefox: open `about:debugging#/runtime/this-firefox`, choose *Load Temporary Add-on* and pick `output/firefox-mv3/manifest.json`.
- Open any English article and click a highlighted word. Use the toolbar popup to change language, level and density.

### Checks before a pull request

```sh
npm run typecheck
npm run lint
npm test
npm run build
npx web-ext lint -s output/firefox-mv3   # what the `ci` job runs against the Firefox build
```

The `verify` job installs Chromium (`npx playwright install --with-deps chromium`), runs `npm run verify`, and uploads the screenshots. The `verify-firefox` job downloads Firefox and geckodriver, then runs `npm run verify:firefox`. A failed check sets the script's exit code, so the job fails. Locally the Chromium check is optional and slower: `npx playwright install chromium` once, then `npm run verify`. It builds, loads the extension in headless Chromium, swaps a sample article, opens the card, marks a word and saves screenshots to `screenshots/`. The Firefox check needs a real Firefox binary and [geckodriver](https://github.com/mozilla/geckodriver/releases) (Playwright cannot open `moz-extension://` pages). Set `FIREFOX_PATH` and `GECKODRIVER` if they are not on your PATH, then `npm run verify:firefox`.

### Your first pull request

1. **Pick an issue.** Look for [good first issues](https://github.com/Jatinprajapati7869/wordtide/labels/good%20first%20issue) and [help wanted](https://github.com/Jatinprajapati7869/wordtide/labels/help%20wanted). The [roadmap](docs/ROADMAP.md) shows where each one fits. Comment on the issue to say you are taking it. If you want to work on something that has no issue, open one first so we can agree on the shape of the change.
2. **Set up.** Fork the repository, clone your fork, and run the [quick start](#quick-start) above.
3. **Branch and change.** Create a branch from `main` (`git switch -c fix/short-description`) and keep the change to one thing. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the pieces fit.
4. **Check.** Run the checks above and add a test if behavior changed.
5. **Open the pull request.** Push your branch and open a pull request against `main`. Fill in the template and link the issue.

No code to write? You can still help by reviewing a word list in a language you know ([how word lists are built](#how-word-lists-are-built)), [reporting a bad swap](#reporting-or-fixing-a-bad-swap), or [translating the UI](#translating-the-ui).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:firefox` | Live-reloading dev browser |
| `npm test` | Unit tests (vitest) |
| `npm run test:coverage` | Unit test coverage table for `src/lib/` |
| `npm run typecheck` | Strict TypeScript check |
| `npm run lint` | Runs Biome linter (`biome lint .`), excluding `src/packs/`. Run `npx biome lint --write .` to apply safe fixes |
| `npm run format` / `npm run format:check` | Formats or checks formatting with Biome (`biome.json`) |
| `npm run lint:words` | Lints every bundled word list in `src/packs/`; fails on duplicate sources, empty fields, surrounding spaces, non-lowercase sources, levels outside 1–6, or unknown parts of speech |
| `npm run build` | Builds `output/chrome-mv3`, `output/firefox-mv3` and both zips |
| `npm run size-budget` | Checks Chrome and Firefox build sizes after `npm run build`; fails if any entry exceeds `scripts/size-budget.json` |
| `npm run package` | Runs `scripts/package.mjs` after a build and writes the store zips plus `SHA256SUMS` into `release/`. See [docs/releasing.md](docs/releasing.md) |
| `npm run verify` | Builds, loads the extension in headless Chromium and checks a sample article. Saves screenshots to `screenshots/` |
| `npm run verify:firefox` | The same kind of check in real Firefox, via geckodriver |
| `npm run record-demo` | Builds, records the sample page in Chromium, and writes `assets/demo.gif`. Needs ffmpeg |
| `npm run zip:edge` | Builds `output/wordtide-<version>-edge.zip` |
| `npm run store-assets` | Rebuilds the store screenshots and promo images in `docs/store-assets/` |
| `npm run bench` | Builds, then times a large page and a few live-page cases |
| `npm run build:pack` / `npm run build:pack:fr` / `npm run build:pack:ja` / `npm run build:pack:de` / `npm run build:pack:it` / `npm run build:pack:pt` | Rebuild the Spanish, French, Japanese, German, Italian or Portuguese word list |
| `npm run build:icons` | Renders `assets/icon.svg` to `public/icons/` |

`npm install` runs `wxt prepare` through the `postinstall` hook.

Both `npm run verify` and `npm run verify:firefox` also run the accessibility check (`axe`), whose allowlist lives in `ALLOWLIST` inside `scripts/axe-check.mjs`.

## How word lists are built

The lists in `src/packs/` are generated, not written by hand. Each one goes through the same steps:

1. **Frequency list.** [FrequencyWords](https://github.com/hermitdave/FrequencyWords) gives the English words, ordered by how often they appear in film subtitles, and how common each target word is.
2. **Dictionary.** [WikDict](https://www.wikdict.com/) (Spanish, French, German, Italian, Portuguese) or [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) (Japanese) gives the translations.
3. **Build script.** `scripts/build_pack*.py` keeps English nouns and adjectives whose translation fits most of the word's senses, drops names, adult words and words whose meaning depends on the sentence, and splits the result into six levels. The Japanese script takes its English words from the Spanish list.
4. **Overrides JSON.** Reviewed fixes sit next to each script in `scripts/<source>-<target>-overrides.json`: `fix` picks a better word, `drop` removes a word.
5. **Native review.** Speakers go through the list level by level and add what they find to the overrides file. See the open [language pack](https://github.com/Jatinprajapati7869/wordtide/labels/language%20pack) issues.
6. **CI.** `npm test` checks the shape of every file in `src/packs/` (`test/pack-shape.test.ts`) and language-specific rules such as German capitals and Japanese readings.

## Rebuilding a word list

To change a list, change the script, its `*-overrides.json`, `scripts/en-es-variants.json` (Spain and Latin America) or `scripts/en-pt-variants.json` (Brazil and Portugal) and rebuild. Review the diff, since it can be large. Run the commands from the repository root. The downloads are large, so keep them outside the repository.

```sh
mkdir -p ../wordtide-data && cd ../wordtide-data
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/es/es_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-es.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/es-en.sqlite3
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/fr/fr_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-fr.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/fr-en.sqlite3
curl -LO https://www.edrdg.org/pub/Nihongo/JMdict_e.gz && gunzip JMdict_e.gz
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/de/de_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-de.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/de-en.sqlite3
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/it/it_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-it.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/it-en.sqlite3
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt_br/pt_br_50k.txt
curl -LO https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/pt/pt_50k.txt
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/en-pt.sqlite3
curl -LO https://download.wikdict.com/dictionaries/sqlite/2/pt-en.sqlite3
cd ../wordtide

npm run build:pack -- ../wordtide-data/en_50k.txt ../wordtide-data/en-es.sqlite3 ../wordtide-data/es-en.sqlite3 ../wordtide-data/es_50k.txt
npm run build:pack:fr -- ../wordtide-data/en_50k.txt ../wordtide-data/en-fr.sqlite3 ../wordtide-data/fr-en.sqlite3 ../wordtide-data/fr_50k.txt

npm run build:pack:ja -- ../wordtide-data/JMdict_e   # reads src/packs/en-es.json, so build Spanish first
npm run build:pack:de -- ../wordtide-data/en_50k.txt ../wordtide-data/en-de.sqlite3 ../wordtide-data/de-en.sqlite3 ../wordtide-data/de_50k.txt
npm run build:pack:it -- ../wordtide-data/en_50k.txt ../wordtide-data/en-it.sqlite3 ../wordtide-data/it-en.sqlite3 ../wordtide-data/it_50k.txt
npm run build:pack:pt -- ../wordtide-data/en_50k.txt ../wordtide-data/en-pt.sqlite3 ../wordtide-data/pt-en.sqlite3 ../wordtide-data/pt_br_50k.txt ../wordtide-data/pt_50k.txt
```

The scripts print how many entries they wrote. The tests in `test/pack.test.ts`, `test/french.test.ts`, `test/japanese.test.ts`, `test/german.test.ts`, `test/italian.test.ts` and `test/portuguese.test.ts` check the result. To fix one wrong word, add it to the matching overrides file. The script stops with an error if your fix is not a translation in the source data, and it does the same for a word in `scripts/en-es-variants.json`, so the lists never contain words nobody checked.

## Layout

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the longer version.

- `src/lib/swap.ts` decides which words to swap. Pure functions, no DOM.
- `src/lib/dom.ts` finds readable text and applies or undoes swaps.
- `src/lib/pack.ts` defines language packs and loads the bundled ones.
- `src/lib/store.ts` reads and writes settings and word marks.
- `src/lib/review.ts` and `src/lib/anki.ts` are the review schedule and the Anki export.
- `src/entrypoints/` holds the content script, popup, settings, welcome page and review page.
- `src/packs/` holds the generated word lists. Do not edit them by hand.

## Adding a language pack

A pack is a word list plus a pattern that matches one word in the source language.

Open an [Add a language](https://github.com/Jatinprajapati7869/wordtide/issues/new?template=add_language.yml) issue first, so the data sources and reviewers are agreed before you build.

1. Find openly licensed sources for word frequency and translations. Record them in `NOTICE` with their licenses. Do not invent data.
2. Write a script in `scripts/` that generates `src/packs/<source>-<target>.json` as an array of `{ "source", "target", "level", "partOfSpeech" }`. Levels are 1 to 6. `partOfSpeech` is `noun` or `adjective` and describes the English source word. Add `reading` when the target needs one, such as kana. `scripts/build_pack.py` (Spanish), `scripts/build_pack_fr.py` (French), `scripts/build_pack_ja.py` (Japanese), `scripts/build_pack_de.py` (German), `scripts/build_pack_it.py` (Italian) and `scripts/build_pack_pt.py` (Portuguese, with Brazil and Portugal variants) are the examples. Keep hand-made fixes in an `*-overrides.json` next to the script, and make the script fail if a fix is not in the source data.
3. Register the pack in `src/lib/pack.ts` with `pack(id, label, targetLang, wordPattern, entries)`, and add its id to `PACK_IDS` in `src/lib/pack-ids.ts` (sync recognises a language from that list). Add `pack_<source>_<target>` to `public/_locales/en/messages.json` and a case in `packLabel` in `src/lib/i18n.ts`. The pattern must use the `g` flag. It then shows up in the popup's language picker.
4. Add tests next to the existing ones in `test/`. Cover behavior a user would see, such as which words swap and how levels move.
5. Update the README's data and license section.

Languages that do not separate words with spaces (Japanese, Chinese) need a segmenter. Open an issue to discuss before building one.

## Translating the UI

The popup, settings page, welcome page, review page, word card, and the store name live in `public/_locales/`. English (`en`) is the default. The browser language picks the locale; there is no in-extension language picker.

To add a language, copy `public/_locales/en/messages.json` to `public/_locales/<locale>/messages.json` (for example `es` or `ja`). Translate every `"message"` value. Leave keys, `"description"`, and `"placeholders"` as they are. Keys whose English message contains HTML should keep the same tags and attributes.

HTML uses `data-i18n` (and `data-i18n-placeholder`, `data-i18n-title`, `data-i18n-aria-label`, `data-i18n-html`). JS strings go through `t()` in `src/lib/i18n.ts`. A new locale should not need TypeScript changes. `npm test` fails if a key used in source is missing from English.

## Reporting or fixing a bad swap

To report one, open a [Wrong translation](https://github.com/Jatinprajapati7869/wordtide/issues/new?template=wrong_translation.yml) issue with the English word, what wordtide showed and the sentence it appeared in.

To fix one yourself:

1. Open the overrides file for that language, for example `scripts/en-fr-overrides.json`. Look at the entries already there for the format.
2. For a better word, add it under `fix`, for example `"area": "zone"`. If no single word fits, add the English word under `drop` so it is no longer swapped.
3. Rebuild that list ([steps above](#rebuilding-a-word-list)). The script stops with an error if your fix is not a translation in the source dictionary, so a typo cannot slip in.
4. Commit the overrides file and the regenerated file in `src/packs/`, and list the changed words in the pull request.

## Pull requests

- Branch from `main` and keep each PR to one change.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and PR titles, for example `fix: skip words inside links`. PRs are squash-merged, so the title becomes the commit.
- Checklist before you open it:
  - [ ] `npm run typecheck` and `npm test` pass
  - [ ] `npm run build` works
  - [ ] Behavior changes have a test
  - [ ] User-facing changes are in `CHANGELOG.md` under Unreleased
  - [ ] Any new data has its license in `NOTICE`
