# Contributing to wordtide

Thanks for helping. wordtide is an early test version, so small, focused changes are the easiest to review.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

Needs Node 20+ and Python 3 (only to rebuild word lists).

```sh
git clone https://github.com/Jatinprajapati7869/wordtide.git
cd wordtide
npm ci
npx playwright install chromium   # only for `npm run verify` and `npm run build:icons`
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run dev:firefox` | Live-reloading dev browser |
| `npm test` | Unit tests (vitest) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build` | Builds `output/chrome-mv3`, `output/firefox-mv3` and both zips |
| `npm run verify` | Builds, loads the extension in headless Chromium and checks a sample article. Saves screenshots to `screenshots/` |
| `npm run build:pack` / `npm run build:pack:ja` | Rebuild the Spanish or Japanese word list (see the README) |
| `npm run build:icons` | Renders `assets/icon.svg` to `public/icons/` |

## Layout

- `src/lib/swap.ts` decides which words to swap. Pure functions, no DOM.
- `src/lib/dom.ts` finds readable text and applies or undoes swaps.
- `src/lib/pack.ts` defines language packs and loads the bundled ones.
- `src/lib/store.ts` reads and writes settings and word marks.
- `src/entrypoints/` holds the content script and popup.
- `src/packs/` holds the generated word lists. Do not edit them by hand.

## Adding a language pack

A pack is a word list plus a pattern that matches one word in the source language.

1. Find openly licensed sources for word frequency and translations. Record them in `NOTICE` with their licenses. Do not invent data.
2. Write a script in `scripts/` that generates `src/packs/<source>-<target>.json` as an array of `{ "source", "target", "level" }`. Levels are 1 to 6. Add `reading` when the target needs one, such as kana. `scripts/build_pack.py` (Spanish) and `scripts/build_pack_ja.py` (Japanese) are the two examples. Keep hand-made fixes in an `*-overrides.json` next to the script, and make the script fail if a fix is not in the source data.
3. Register the pack in `src/lib/pack.ts` with `pack(id, label, targetLang, wordPattern, entries)`. The pattern must use the `g` flag. It then shows up in the popup's language picker.
4. Add tests next to the existing ones in `test/`. Cover behavior a user would see, such as which words swap and how levels move.
5. Update the README's data and license section.

Languages that do not separate words with spaces (Japanese, Chinese) need a segmenter. Open an issue to discuss before building one.

## Reporting a bad swap

Open a "Wrong translation" issue. If you can, include the sentence it appeared in.

## Pull requests

- Branch from `main` and keep each PR to one change.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and PR titles, for example `fix: skip words inside links`. PRs are squash-merged, so the title becomes the commit.
- Checklist before you open it:
  - [ ] `npm run typecheck` and `npm test` pass
  - [ ] `npm run build` works
  - [ ] Behavior changes have a test
  - [ ] User-facing changes are in `CHANGELOG.md` under Unreleased
  - [ ] Any new data has its license in `NOTICE`
