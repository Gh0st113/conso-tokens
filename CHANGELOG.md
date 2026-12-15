# Changelog

All notable changes to `conso-tokens` are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/)
(0.x: a minor version may change behaviour).

## [Unreleased]

### Changed

- Agent guidance moved from `CLAUDE.md` to `AGENTS.md` (read by Codex, Gemini and other agents; `CLAUDE.md` now only
  imports it) and slimmed down: per-module detail moved to `docs/ARCHITECTURE.md`, the release procedure to
  `docs/RELEASING.md`. Documentation only: the npm package is unchanged.

### Fixed

- Export checks apply the rounding difference from the original costs, so legitimate row rounding does not hide a
  cost mismatch. Invalid slope dates are reported without stopping the checks, and reset detection no longer scans
  the preceding readings for every candidate.

## [0.6.1] - 2026-12-10

### Fixed

- The dashboard Refresh button failed with "Délai dépassé (aggregate)" once enough history had built up: summing the
  answers of each sonar reading's window scanned every answer and re-parsed its date, so `aggregate` grew as
  readings × answers (about 100 s for 2,800 readings and 35,000 answers, against the server's 120 s limit). Dates are
  now parsed once and window bounds found by binary search; on real data `aggregate` went from 109 s to 13 s with
  byte-identical output.

## [0.6.0] - 2026-12-09

### Added

- Continuous integration on GitHub Actions: tests on Ubuntu and Windows with Node 22, 24 and 26, on demo data.
- Tests that guard the npm file list and the 120-character line rule.
- Releases are published to npm from GitHub Actions (trusted publishing, with provenance), no token on a PC.
- This changelog.

### Changed

- **Breaking:** Node.js 22 or later is required (`engines` `>=22`); Node 20 is end-of-life and no longer tested.
- The real-data check fails only on anomalies; "to check" items are shown, not counted as failures.

### Fixed

- Claude Desktop scratch folders are grouped only under the app's data folders (`AppData`, `Application Support`,
  `.config`, `.local/share`), so user folders under `~/Documents/claude/…` or `~/.claude/…` with `scratch-workspaces`
  in their path stay separate (#86).
- Chart loading skeletons clear once data has loaded, even when the selected period has no rows (#86).
- The undeclared Fable reset check formats the window start date in the `Europe/Paris` timezone (#86).

## [0.5.0] - 2026-12-09

### Added

- Fable weekly cap and Fable resets (#6): `"type": "fable"` in `resets` cuts the 5-hour window and the Fable weekly
  window, never the all-models weekly window. Fable readings come from `rate_limit_event`, the sonar log,
  `readings.json` and limit banners. New table `plafondsFable`, a Fable reset marker on the daily chart, and a Fable cap
  card that stays hidden while there is no Fable data.
- Monthly view and one global period filter (#68): new table `mois` (Europe/Paris calendar months), a
  `Weeks | Months` toggle, one period filter in the top bar (7 d, 30 d, 90 d, 1 yr, all, plus a calendar year when the
  data covers two years or more), and the year on time axes when the range spans two years.
- Claude Desktop scratch folders grouped under `Claude Desktop (scratch)` (#69), retroactively on the archive (raw
  folder key kept, display name re-evaluated at aggregation).

### Changed

- Long folder names are shortened in the middle (start…end) instead of at the end (#69).
- The export has 16 tables.

## [0.4.1] - 2026-12-08

### Fixed

- Long folder names in "By working folder" are cut cleanly (#67): the label column is capped at 42 % of the width
  (96 px minimum), only overflowing labels get "…", and the full name shows on hover.

## [0.4.0] - 2026-12-07

### Added

- Local offline server (`conso-tokens serve`, `127.0.0.1:8421` by default, `--port`, `--no-open`): no claude.ai artifact
  or cloud account needed. D3.js v7 is bundled; one-click update from the page (`POST /api/update`) with a
  read/write lock and strict `Host`, `Origin`, `Content-Type` and `Sec-Fetch-Site` checks.
- Cockpit layout with a fixed sidebar, dark and light themes, and foldable method notes.
- Static hosting support (sub-path, no 404, Refresh card hidden without the local server).

### Changed

- The page is split into ES modules (`page/*.js`) with no inline script or style, under a strict CSP.
- Shorter READMEs (EN/FR) with new screenshots.

### Removed

- The old claude.ai artifact flow (`page/shim-dash.js`).

## Earlier versions

0.1.0 to 0.3.2 (2026-11-17 to 2026-11-24): first npm releases (installable `conso-tokens` command, English names,
advisor tokens counted from 0.3.1). See the git history for details.

[Unreleased]: https://github.com/Gh0st113/conso-tokens/compare/v0.6.1...HEAD
[0.6.1]: https://github.com/Gh0st113/conso-tokens/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/Gh0st113/conso-tokens/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Gh0st113/conso-tokens/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/Gh0st113/conso-tokens/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/Gh0st113/conso-tokens/releases/tag/v0.4.0
