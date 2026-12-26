# Releasing store packages

How to build the zips that go to the Chrome Web Store and Firefox Add-ons. Uploading is still done by hand in each store dashboard. This does not publish anything, does not tag a GitHub release, and does not bump the version.

Listing copy, permission text and the per-store checklists are in [store-listing.md](store-listing.md).

## Before you package

1. Package the commit you mean to submit.
2. If this is a new store version, bump `version` in `package.json`. Every upload has to be higher than the last one.
3. Update `CHANGELOG.md` for that version.

## Produce the zips

```sh
npm run package
```

That runs WXT's production zip for Chrome (`wxt zip`) and Firefox (`wxt zip -b firefox`). The Firefox command also writes the sources zip AMO asks for. The three zips are copied into `release/`, and `SHA256SUMS` is written next to them.

You should see:

- `release/wordtide-<version>-chrome.zip`
- `release/wordtide-<version>-firefox.zip`
- `release/wordtide-<version>-sources.zip`
- `release/SHA256SUMS`

Check the hashes from inside that folder:

```sh
cd release
sha256sum -c SHA256SUMS
```

On macOS, `shasum -a 256 -c SHA256SUMS` does the same.

Edge is separate: `npm run zip:edge` writes `output/wordtide-<version>-edge.zip`. That file is not part of `npm run package`.

## Upload

Do this in the store dashboards. Nothing here is submitted for you.

### Chrome Web Store

Upload `wordtide-<version>-chrome.zip` as a new item or a new version. Then follow the Chrome checklist in [store-listing.md](store-listing.md#chrome-web-store).

### Firefox Add-ons (AMO)

Upload `wordtide-<version>-firefox.zip`. When AMO asks for source because the add-on is bundled, answer yes and upload `wordtide-<version>-sources.zip`. Then follow the Firefox checklist in [store-listing.md](store-listing.md#firefox-add-ons-amo).

## What this does not do

- It does not publish to Chrome, Firefox or Edge.
- It does not create a git tag or a GitHub release.
- It does not change `package.json` or `CHANGELOG.md`.


## GitHub release (tag-based)

Pushing a `v*` tag (for example `v1.2.3`) runs the `release` workflow, which packages the same zips as above and attaches them, plus `SHA256SUMS`, to a GitHub Release for that tag. The tag must match the `version` in `package.json`, and the workflow refuses a tag that does not.

```sh
git tag v1.2.3
git push origin v1.2.3
```

This is separate from the store uploads above: the GitHub Release does not submit anything to the Chrome Web Store or Firefox Add-ons, which are still uploaded by hand.
