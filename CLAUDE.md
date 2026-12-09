# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Local dashboard of Claude Code usage: API-price cost of the logs, per plan week / day / folder / model / session, plus
an estimate of the weekly plan cap in dollars. **Code, comments and CLI output are in French**: keep them so.
**Everything git / GitHub is in English**: commit messages, PR titles and descriptions, issues, changelogs, releases.
What the user types or stores has English names (options, files, config keys, `cli.mjs` commands); the old French names
are still accepted, and giving both forms of one name is an error.

## Commands

Node.js 22+, plain ES modules (`.mjs`), no dependency, no build or lint step. `package.json` publishes the npm package
(`npm test` = `node --test`, also run by `prepublishOnly`; the `conso-tokens` command is `cli.mjs`: `update`,
`aggregate`, `export`, `prices`, `serve`, `page`, `help`).

```
node agreger.mjs                 # logs → <data>/donnees.json (+ archive-appels.json)
node exporter.mjs                # donnees.json → <data>/export/*.json (16 tables + _tables.json), CONTRÔLES, DÉPÔT
node servir.mjs [--port <n>] [--no-open]   # offline server on 127.0.0.1: page, export/, POST /api/update
node --test                      # all tests (lib/*.test.mjs and the root ones)
node --test lib/semaine.test.mjs # one file
node --test --test-name-pattern "lireResets" lib/reglages.test.mjs   # one test
node maj-tarifs.mjs              # rewrite tarifs.json from the official Pricing page (refuses on any doubt)
node comparer-ccusage.mjs        # optional, clone only (not in `files`): per-day tokens vs pinned ccusage (npx)
```

`agreger.mjs` options: `--logs <projects dir>` (repeatable, logs from another PC), `--output <file>`,
`--quota-log <sonar quota-log.jsonl>` (old names `--journaux`, `--sortie`, `--journal-quota`).

`<data>` is `data/` (git-ignored; an existing `donnees/` is still used) or `dataDir` from `config.local.json`
(git-ignored; template `config.exemple.json`). For the installed npm package, the base folder is `~/.conso-tokens/`
instead; `CONSO_TOKENS_DIR` replaces it in both cases.

Simulated data, isolated from your real logs and `config.local.json` (`CONSO_TOKENS_DIR` requires an absolute path or
`~/…`; `os.homedir()` reads `USERPROFILE` on Windows and `HOME` on Linux/macOS):
`node demo/generer-demo.mjs ../demo-home`, then run `agreger.mjs` and `exporter.mjs` with `HOME="$PWD/../demo-home"`,
`USERPROFILE="$PWD/../demo-home"` and `CONSO_TOKENS_DIR="$PWD/../demo-home/.conso-tokens"`.

## Pipeline

1. **`agreger.mjs`** reads `~/.claude/projects/**/*.jsonl` (and on Windows, Cowork local sessions for history). It reads
   only `usage` / `model` / `timestamp` / path fields, **never conversation content** (only exception: the rate-limit
   banner of `<synthetic>` messages, to get the reset time): keep it that way. It merges in the
   counter archive (Claude Code deletes old logs; the archive keeps every answer already counted), the sonar quota log
   (`~/.claude/sonar/quota-log.jsonl`), `rate_limit_event` lines, and manual `readings.json` (or `releves.json`). Costs
   use `tarifs.json` (built-in `INTEGRES` / `PALIERS_INTEGRES` are only a fallback). Options and file names are checked
   before anything is written. An unreadable archive stops the run: it must never be overwritten with less; it is
   written to a temp file and then renamed.
2. **`exporter.mjs`** turns `donnees.json` into the dashboard tables: off-PC usage detection (`HORS`), slopes, weekly
   caps, reset segments, plan-change weeks. Tables hold **codes and numbers, never sentences** (e.g. `etat: 'projete'`,
   `type: 'cacheRead'`). It uses one `maintenant` for the whole run. At the end it prints `rapport(controler(...))`
   (`CONTRÔLES : OK` or a list) and, in a clone, a `DÉPÔT` line if the git working tree changed (no such line: nothing
   changed): a data update must not change anything in the repo.
3. **`page/`** is a standalone static HTML5 dashboard (`page/index.html`, `theme.css`, `theme-init.js`, `dico.js`,
   `libelles.js`, `donnees.js`, `graphiques.js`, `app.js`, `vendor/d3.v7.min.js`, plus `page/package.json` with
   `{"type":"module"}` so Node tests can import its ES modules directly). Served locally and 100 % offline by
   `conso-tokens serve` (`lib/serveur.mjs`) with strict CSP (`script-src 'self'; style-src 'self'; style-src-attr
   'unsafe-inline'`, no inline `<script>` or `<style>`) and `<meta name="conso-local-api" content="1">` injected before
   `</head>` so the sidebar Refresh button is enabled only on the local server (hidden by construction in static
   hosting). Each table in `<data>/export/` is fetched over relative paths (`./export/<name>.json`). `page/libelles.js`
   turns codes into sentences in French or English (FR / EN buttons; to add a language, see "Adding a language" in
   `README.md`).

## Module boundaries

The scripts at the root (`agreger`, `exporter`, `maj-tarifs`, `servir`, `comparer-ccusage`, `cli`) only parse options,
read and write files, and print. Everything else is in `lib/`; only `config`, `tarifs`, `lecture`, `depot` and `serveur`
touch the disk or run a process. A new module must also be added to `files` in `package.json`, or the npm package
breaks.

- `config.mjs` is the only reader of `config.local.json`. It maps English keys to the old names (`nomsAnciens`), adds
  the `config.local.json : …` prefix to errors and exports `DONNEES`, `REMISE_A_ZERO`, `RESETS`, `RESETS_PRECIS`,
  `FORFAITS`, `TROUS`, `nomProjet`, plus `ici` (the package root, not `lib/`), `MODE` (`clone` or `paquet`), `BASE` and
  the two `tarifs.json` paths.
- `reglages.mjs` holds the pure validators (`lireCycle`, `lireResets`, `lireForfaits`, `choisirBase`,
  `choisirDossierDonnees`, `nomsAnciens`): it imports nothing and reads no file. This is the canonical API;
  `semaine.mjs` re-exports `lireCycle` / `CYCLE_DEFAUT` for older imports.
- `semaine.mjs` is the only module that computes plan-week dates (`fabriquer(cycle)` → `debutSemaine`, `instantDebut`).
  The weekly cycle is in UTC (default Sunday 10:00), while calendar days are always Europe/Paris.
- `temps.mjs`: durations (`JOUR_MS`, `SEMAINE_MS`…), `jourParis`, `parisVersUtc`. Use it instead of writing `864e5` or a
  new Paris-date formatter.
- `tarifs.mjs`: built-in prices, `chargerTarifs` (reads `tarifs.json`), `couts(appel)`.
- `lecture.mjs` is everything `agreger.mjs` reads: logs (`lireJournaux`, the only code that opens them, so the "never
  conversation content" rule lives there), archive (`lireArchive` / `ecrireArchive`), the readings file
  (`choisirFichierReleves`, `lireRelevesManuels`), the sonar log.
  `appelsDeLaLigne` (pure) turns one log line into answers: the main model's (top-level `usage`), then one per advisor
  step (`usage.iterations` of type `advisor_message`, own model, key `<id>:advisor:<n>`, as ccusage does); `message`
  steps are already in the top-level counters. At equal output, a known answer takes the counters of the line read
  but keeps its time, folder, session and sub-agent flag (a resumed session copies the original's messages); an
  advisor step follows its main answer.
- `agregats.mjs` is pure: answers, limits and readings → the fields of `donnees.json` (`agreger`). It works on copies.
- `hebdo.mjs` is pure: off-PC detection, slopes, the weekly-cap row of each week (`analyserHebdo`) and optional Fable
  weekly-cap rows (`analyserFable`): an `etat` code plus fields (`pct`, `fourchette…`, `coupee…`, `indicatif…`,
  `resetNote`), the same columns in every row. It never modifies `donnees`.
- `tables.mjs` is pure: `donnees.json` → the 16 tables (`construireTables`), with `GROUPES` and `formatAncien`.
- `controles.mjs` is pure (no disk access, `maintenant` passed in). There are two levels: `anomalie` (a certain bug in
  agreger/exporter) and `aVerifier` (implausible but possibly true). It owns `ETATS_HEBDO` (the list of weekly states,
  same list as `ETATS` in the page) and `forfaitDe` (same rule as in the page).
- `depot.mjs`: the `DÉPÔT` lines (`etatDepot`, runs `git status`).
- `serveur.mjs`: local `node:http` server (`creerServeur`, `127.0.0.1` only), strict `Host`/`Origin`/`Content-Type`
  checks, `POST /api/update` RW lock + `X-Conso-Gen` generation header, strict CSP (`script-src 'self'`), explicit
  static asset whitelist (never serves `page/package.json` or `page/vendor/d3.LICENSE`), and `injecterApiLocale`
  inserting `<meta name="conso-local-api" content="1">` before `</head>` for static-mode safety.
- `page/` is a standalone modular ES frontend, bilingual (FR / EN) and 100 % offline:
  - `index.html`: full HTML5 document with no inline `<script>` or `<style>` and no `<meta name="conso-local-api">` on
    disk; fixed texts carry every language (`<span lang="fr">…</span><span lang="en">…</span>`, dollars / tokens
    variants in `cc-usd` / `cc-jet`), toggled by classes on `.cc` (`cc-lang-xx`, `cc-jetons`) read by `theme.css`.
  - `theme.css` + `theme-init.js`: design tokens, layout/component styles and early theme initialization.
  - `dico.js`: `LANGUES`, `LANGUE_PAR_DEFAUT`, `DICO`, `tr`, `jourSemaine` (UI strings and `aria-label`s).
  - `libelles.js`: `PHRASES` and code-to-sentence formatters (`ETATS`, `types`, `tranches`, `causes`, `fils`).
  - `donnees.js`: fetches `./export/*.json` (and triggers `POST /api/update` when `<meta name="conso-local-api"
    content="1">` is present).
  - `graphiques.js`: D3.js v7 chart renderers (bundled in `vendor/d3.v7.min.js`).
  - `app.js`: UI orchestration, filters, language/unit/theme switches and redraws.
  - `package.json` (`{"type":"module"}`): allows `node --test` to import `page/*.js` as ES modules; never served by
    `lib/serveur.mjs`.

## Code style

These rules apply to new or modified code: older code may still break them (a nested ternary in `reglages.mjs`, short
names); fix it when you touch it, in a change of its own if it is more than formatting.

- Comments say **why**, not what: the reason for a rule, a trap, a source; the code already says what it does.
- **120 characters per line at most**, comments included (counted in characters, not bytes). A string literal
  (an error message, a test title) that cannot be split without changing it may stay longer. Some files not yet
  realigned still have longer lines: shorten them when you touch them.
- **One level of ternary** at most: beyond that, an `if`, a small function or a lookup table.
- **Readable names**, in French like the rest of the code (`debutSemaine`, not `ds`); short names only for a loop index
  or a one-line callback.
- **One module, one role**: see "Module boundaries" above; a new role gets its own module in `lib/`.

## Tests

- GitHub Actions (`.github/workflows/ci.yml`) runs `node --test` on every PR and on `main` (Ubuntu and Windows,
  Node 22 / 24 / 26), on demo data (asserted non-empty so `controles` cannot skip), then fails if the working tree
  changed or if git-ignored `data/` or `donnees/` appeared.
- `paquet.test.mjs` checks that `files` in `package.json` lists every file the command reaches (`tarifs.json`
  included), every `lib/` module and every page asset the server serves (`ASSETS_STATIQUES`, verified against the
  `page/index.html` and `page/*.js` graph). `style.test.mjs` is a ratchet on lines over 120 characters: per-file
  ceilings (`PLAFONDS`) that may only go down; lower a ceiling when you shorten lines.

- `agregats`, `hebdo` and `tables` tests are pure: small hand-written answers or readings, with expected values worked
  out by hand (e.g. 50,000 Opus 5.5 output tokens = $1). Add a case there when you change a rule.
- `libelles.test.mjs` (root) imports `page/libelles.js` and `page/dico.js` directly as ES modules: each code must give
  the exact sentence expected, each state of `ETATS_HEBDO` must have one, and every language in `LANGUES` must cover
  every phrase, `DICO` entry and fixed HTML text.
- `semaine`, `reglages` and `maj-tarifs` tests are pure. `maj-tarifs.test.mjs` breaks a saved copy of the Pricing page
  (`tests-pricing-20261113.md`) in one way per test.
- `lib/controles.test.mjs` runs on **your real exported data** (`<data>/donnees.json` + `export/`) and breaks one thing
  per test. Without data every test is skipped, and a test needing more history than you have is skipped, not failed.
  Run `agreger` and then `exporter` first; `CONSO_TOKENS_DIR=<folder> node --test` points it at other data (e.g. demo).
  The check of the unbroken real data fails only on an `anomalie`; `aVerifier` items may be true, so they are printed
  as test diagnostics (and by `exporter`), never turned into a failure.

## Cross-file changes

- New model or price: run `node maj-tarifs.mjs`. To give the model its own chart series, add it to `GROUPES` in
  `lib/tables.mjs`; unknown models already get an automatic series key that the page displays. Fable and Mythos stay
  out of `GROUPES` on purpose: one series per version.
- New or renamed table: update `lib/tables.mjs`, the page, `lib/controles.mjs` if it is checked, and the table
  count/list in **both** `README.md` and `README.fr.md`. The two READMEs are kept in sync.
- New weekly state or field: `lib/hebdo.mjs`, `ETATS_HEBDO` in `lib/controles.mjs`, `ETATS` and its sentence in each
  language in `page/libelles.js`, and a case in `libelles.test.mjs`.
- New `config.local.json` key: add the validator in `lib/reglages.mjs`, read it in `lib/config.mjs`, add an example to
  `config.exemple.json` and a row to both READMEs.
- New module in `lib/`: add it to `files` in `package.json`.

## Releasing

1. A PR that bumps `version` in `package.json` and moves the `[Unreleased]` entries of `CHANGELOG.md` under a new
   `## [1.2.3] - YYYY-MM-DD` heading (English, Keep a Changelog). It also updates the compare links at the bottom:
   `[Unreleased]` compares from `v1.2.3`, and a new `[1.2.3]` link compares the previous tag with `v1.2.3`. Merge it on
   "ok merge".
2. Tag `main` and push the tag: `git tag v1.2.3 <merge commit>`, then `git push origin v1.2.3`.
   `.github/workflows/publish.yml` checks that the tag matches `package.json`, runs the tests on demo data and
   publishes with npm trusted publishing (no token on any PC, provenance attached). If it fails on an external setting
   before publishing (e.g. trusted publisher not set up on npmjs.com), fix that setting and use "Re-run jobs" on that
   run ("Re-run" reuses the tagged commit's workflow and files); never move a published tag. Any fix to a tracked file
   (workflow, tests, `package.json`, code) means a new version.
3. Copy the version's CHANGELOG section (without its heading) to a file in the scratchpad, append an `## Update`
   block (`npm install -g conso-tokens@1.2.3`, refresh data, and restart `conso-tokens serve` if running), then run
   `gh release create v1.2.3 --title "v1.2.3 — <summary>" --notes-file <that file>`.
Do not publish from a PC: a local `npm publish` needs a one-time password, attaches no provenance, and can stop
half-way without anyone noticing. Always verify publication with `npm view conso-tokens dist-tags.latest`.
