# Security policy

## Supported versions

Only the latest release gets security fixes.

## Reporting a vulnerability

Please report vulnerabilities through GitHub's private vulnerability reporting:
[Report a vulnerability](https://github.com/Jatinprajapati7869/wordtide/security/advisories/new).
Do not open a public issue for a security problem.

Include the browser and version, the wordtide version, and steps to reproduce.
You can expect a first reply within a week. This is a solo-maintained project, so
fixes are made on a best-effort basis.

## Scope

wordtide runs entirely in the browser. It makes no network requests of its own and collects no
data for itself. It reads and rewrites page text, and stores your word marks and settings in
`storage.local`. Sync is off unless you turn it on. Then the browser copies your settings through
your own browser account, and your word marks too if you turn that on. wordtide has no server.
Reports about the content script (for example, a way for a page to read your marks or break out
of the swap logic) are in scope.
