# Architecture

wordtide swaps a few words on the page you are reading into the language you are learning. Everything runs in the browser from word lists bundled with the extension. There is no server and no network call.

## How a page gets swapped

```text
page text ──► readableTextNodes (dom.ts)
                    │ one text node at a time
                    ▼
              plan(text) (swap.ts)  ◄── pack (pack.ts), level + density + word marks (store.ts)
                    │ list of Swap { start, end, shown, entry, ... }
                    ▼
              applySwaps (dom.ts)  ──►  <span class="wordtide-word" data-source data-original data-reading>
                    │
                    ▼  click
              card (card.ts) ──► "I know it" / "Still learning" ──► markWord (store.ts) ──► level may go up
```

The content script (`src/entrypoints/content/index.ts`) wires these together. It re-renders whenever the saved settings change, and uses a `MutationObserver` to swap text that the page adds later.

## Module map

| File | Job | Touches the DOM? |
| --- | --- | --- |
| `src/lib/pack.ts` | The `Entry` and `LanguagePack` types, the six frequency levels, and the bundled packs (`PACKS`). Add a language here. | No |
| `src/lib/swap.ts` | Decides which words to swap. `createPlanner` returns a function that turns a text into `Swap`s, keeping the spacing (`DENSITY`) and the per-page cap across calls. `isEligible` says whether an entry shows at your level. `nextLevel` moves you up when you know most of the words you marked. Also keeps the page's capitalisation and skips capitalised mid-sentence words, which are usually names. | No |
| `src/lib/dom.ts` | `readableTextNodes` finds prose and skips code, form fields, editors, scripts and anything marked `translate="no"` or `aria-hidden`. `applySwaps` replaces ranges of a text node with `<span class="wordtide-word">`. `restore` puts the page's own words back. | Yes |
| `src/lib/store.ts` | Reads and writes settings and word marks in `browser.storage.local`. Each pack has its own level (`levels`) and its own marks (`progress:<pack id>`). A level saved by 0.1.0 still applies to Spanish. | No (storage only) |
| `src/entrypoints/content/index.ts` | The content script. Plans and applies swaps, restores the page, watches for new content, opens the card on click. | Yes |
| `src/entrypoints/content/card.ts` | The small card under a clicked word, in a shadow root so page styles do not leak in. Shows the target, its `reading` (kana for Japanese) and the original. | Yes |
| `src/entrypoints/content/style.css` | How swapped words look on the page. | Yes |
| `src/entrypoints/popup/` | The toolbar popup: language, on/off, off on this site, level, words per page, known and learning counts. | Yes |
| `src/packs/*.json` | Generated word lists: `{ source, target, level, reading? }`. Do not edit by hand. | No |
| `scripts/` | Python scripts that build the word lists, their reviewed `*-overrides.json` files, and the Playwright check (`screenshot.mjs`). | No |
| `wxt.config.ts` | Manifest for Chrome and Firefox (MV3). Permissions are only `storage` and `activeTab`. | No |

## Ideas worth keeping in mind

- **`swap.ts` stays pure.** It takes a `LanguagePack` and returns positions. That is why most behavior is tested in jsdom without a browser, and why a new language only needs data plus a word pattern.
- **A pack is data.** `LanguagePack.wordPattern` matches one word of the source language, `entries` maps the lowercase source word to its `Entry`. Entries are one word to one word, so a word whose meaning depends on the sentence is left out of the list rather than guessed.
- **Levels are frequency bands.** Level 1 is the most common words. A word shows when it is at your level or you marked it as learning, and never once you marked it known.
- **Every swap can be undone.** The span keeps the page's text in `data-original`, which is what `restore` and the hover title use.
- **Word marks never leave the browser.** `storage.local` only.

## Tests

| Test | Covers |
| --- | --- |
| `test/swap.test.ts` | The planner and `nextLevel`, with small fake packs |
| `test/dom.test.ts` | Applying and restoring swaps in jsdom, and which nodes are skipped |
| `test/store.test.ts` | Settings, per-language levels, the 0.1.0 migration, word marks (with `browser.storage` mocked) |
| `test/pack.test.ts`, `test/japanese.test.ts` | Properties of the bundled word lists |
| `scripts/screenshot.mjs` | Loads the built extension in headless Chromium and checks a sample article. Run with `npm run verify` |
