# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- English to Japanese word list of about 1,900 nouns and adjectives from JMdict, with the kana reading on the card.
- Language picker in the popup. Each language keeps its own level and word marks.
- A line in the popup linking to the data sources and their licenses.

### Changed

- The English to Spanish word list now leaves out words whose meaning depends on the sentence ("staff", "feel", "nut"), picks the most common Spanish word, and drops names and adult terms.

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

[Unreleased]: https://github.com/Jatinprajapati7869/wordtide/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/Jatinprajapati7869/wordtide/releases/tag/v0.1.0
