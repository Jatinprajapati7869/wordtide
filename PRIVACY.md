# Privacy policy

Last updated: December 2026

wordtide is a browser extension. It runs on your device. It has no account and no server of its own.

## What is stored

Settings, word marks, review state, and today/this-week counts stay in this browser (`storage.local`) unless you turn on sync.

- **Settings.** On or off, the language you picked, your level for each language, how many words to swap, sites you turned off (host names only), regional variety (Spain or Latin America, Brazil or Portugal), and furigana on or off.
- **Word marks.** For each language, which English words you marked known or still learning.
- **Review state.** For still-learning words, which review box they are in and when they are next due.
- **Today and this-week counts.** Unique English words you saw (swapped on a page) and marked known, grouped by local calendar day. Kept for about a week.
- **Pack word list.** A copy of the English words in the language you picked, so the toolbar badge can count due words without loading the lists in the background. This is data that already ships in the extension.

The text of a page, its address, and the sentence a word appeared in are not stored. A host name is stored only when you turn wordtide off for that site.

Marks on the welcome-page demo stay on that page and are not written to storage. The language and level you pick there are saved, because those are your settings.

## Sync

Sync is off until you turn it on in settings. Then the browser copies your settings through your own browser account (Chrome, Firefox, or Edge sync). A second switch, also off until you turn it on, copies word marks and review schedules. Today and this-week counts stay on this browser and are not copied.

If the marks do not fit the browser's sync limit, they stay on this browser. Turning sync off stops further copies; it does not delete a copy already in your account.

## What is not sent

wordtide makes no network requests of its own. Nothing is sent to a wordtide server. There is no analytics, advertising, or tracking. The Firefox listing declares that no data collection is required.

The popup, settings page, and word card can open this GitHub project when you click a link. Those clicks do not send your settings or marks. The word card's "Wrong swap?" link opens a GitHub issue form with the English word, the shown word, and its language. The page address and sentence are not included.

## Speech

The speaker button uses the browser's built-in voices. Nothing is sent to a speech service.

## Permissions

The extension asks for `storage` (to save the data above) and `activeTab`. The toolbar popup uses `activeTab` to read the host name of the current tab so "Off on this site" can turn wordtide off there. The host name is saved only if you turn that site off.

The content script runs on the pages you read so it can swap a few English words in that tab. It does not send the page anywhere.

## Backup and export

On the settings page, **Export my data** downloads a JSON file to your computer. It holds your settings, word marks, review schedules, and each language's day counts and streaks (the words seen or marked known on recent days, with the current and best streak). **Export words for Anki** downloads a text file of still-learning words. Import reads a file you choose. Those files are not uploaded.

## How to delete data

- Remove the extension. This browser then deletes everything wordtide stored here.
- On the settings page, **Forget my words in this language** deletes that language's word marks, review schedules, and today/this-week counts. Settings stay until you remove the extension or import a backup that replaces them.

If you turned on sync, also turn it off, and clear wordtide data from your other browsers if you want those copies gone too.

## Children

wordtide does not ask for a name, email, age, or other personal details. It stores only the settings and word marks described above, on the browser that uses it. A parent or guardian can remove the extension to delete that data. The extension is not directed at children under 13.

## Changes

If this policy changes, the date at the top will change. The current version is this file in the repository.

## Contact

Questions about this policy: open a [GitHub issue](https://github.com/Jatinprajapati7869/wordtide/issues).
