# Architecture

Detailed map of the modules and of the dashboard files, for contributors and coding agents. The short rules (what may
touch the disk, what must stay pure, cross-file checklists) are in `AGENTS.md`; this file holds the per-module detail.

## Pipeline: what `exporter.mjs` computes

`exporter.mjs` turns `donnees.json` into the dashboard tables: off-PC usage detection (`HORS`), slopes, weekly caps,
reset segments, plan-change weeks.

## Pipeline: the dashboard page

**`page/`** is a standalone static HTML5 dashboard (`page/index.html`, `theme.css`, `theme-init.js`, `dico.js`,
   `libelles.js`, `donnees.js`, `graphiques.js`, `app.js`, `vendor/d3.v7.min.js`, plus `page/package.json` with
   `{"type":"module"}` so Node tests can import its ES modules directly). Served locally and 100 % offline by
   `conso-tokens serve` (`lib/serveur.mjs`) with strict CSP (`script-src 'self'; style-src 'self'; style-src-attr
   'unsafe-inline'`, no inline `<script>` or `<style>`) and `<meta name="conso-local-api" content="1">` injected before
   `</head>` so the sidebar Refresh button is enabled only on the local server (hidden by construction in static
   hosting). Each table in `<data>/export/` is fetched over relative paths (`./export/<name>.json`). `page/libelles.js`
   turns codes into sentences in French or English (FR / EN buttons; to add a language, see "Adding a language" in
   `README.md`).

## Module boundaries

## Module boundaries

The scripts at the root (`agreger`, `exporter`, `maj-tarifs`, `servir`, `comparer-ccusage`, `cli`) only parse options,
read and write files, and print. Everything else is in `lib/`; only `config`, `tarifs`, `lecture`, `fichiers`, `depot`
and `serveur` touch the disk or run a process. A new module must also be added to `files` in `package.json`, or the npm
package breaks.

- `config.mjs` is the only reader of `config.local.json`. It maps English keys to the old names (`nomsAnciens`), adds
  the `config.local.json : …` prefix to errors and exports `DONNEES`, `REMISE_A_ZERO`, `RESETS`, `RESETS_PRECIS`,
  `FORFAITS`, `TROUS`, `FUSEAU`, `nomProjet`, plus `ici` (the package root, not `lib/`), `MODE` (`clone` or `paquet`),
  `BASE` and the two `tarifs.json` paths.
- `reglages.mjs` holds the pure validators (`lireCycle`, `lireResets`, `lireForfaits`, `lireFuseau`, `choisirBase`,
  `choisirDossierDonnees`, `nomsAnciens`): it imports nothing and reads no file. This is the canonical API;
  `semaine.mjs` re-exports `lireCycle` / `CYCLE_DEFAUT` for older imports.
- `semaine.mjs` is the only module that computes plan-week dates (`fabriquer(cycle)` → `debutSemaine`, `instantDebut`).
  The weekly cycle is in UTC (default Sunday 10:00), while calendar days use the configured `timeZone` (default
  `Europe/Paris`).
- `temps.mjs`: durations (`JOUR_MS`, `SEMAINE_MS`…), `jourParis`, `parisVersUtc`, `dateHeureParisVersUtc`
  (parameterized by `fuseau = 'Europe/Paris'`). Use it instead of writing `864e5` or a new date formatter.
- `tarifs.mjs`: built-in prices, `chargerTarifs` (reads `tarifs.json`), `couts(appel)`.
- `lecture.mjs` is everything `agreger.mjs` reads: logs (`lireJournaux`, the only code that opens them, so the "never
  conversation content" rule lives there), archive (`lireArchive` / `ecrireArchive`), the readings file
  (`choisirFichierReleves`, `lireRelevesManuels`), the sonar log.
  `appelsDeLaLigne` (pure) turns one log line into answers: the main model's (top-level `usage`), then one per advisor
  step (`usage.iterations` of type `advisor_message`, own model, key `<id>:advisor:<n>`, as ccusage does); `message`
  steps are already in the top-level counters. At equal output, a known answer takes the counters of the line read
  but keeps its time, folder, session and sub-agent flag (a resumed session copies the original's messages); an
  advisor step follows its main answer. `archive-appels.json` also stores an optional `fichiers` incremental index
  (`taille`, `mtimeMs`, `lignes`, `illisibles` keyed by resolved path): unchanged cold files are skipped (with a ±2 s
  hot-file guard to avoid racing active writes), vanished file entries are pruned without dropping archived counters,
  `lireJournaux` reports `modifiee` so `agreger.mjs` skips rewriting the archive when unchanged, and `--full` forces a
  complete re-read and rewrite.
- `fichiers.mjs`: shared atomic writes (`ecrireAtomique`, unique temp file + `renameSync`) and exclusive data-directory
  locking (`acquerirVerrou` / `avecVerrou`, `wx` lock file with PID + timestamp and stale-lock recovery).
- `agregats.mjs` is pure: answers, limits and readings → the fields of `donnees.json` (`agreger`). It works on copies,
  sorts all inputs canonically so `donnees.json` is byte-for-byte deterministic regardless of archive Map iteration
  order, and precomputes exact picodollar `BigInt` / `Float64Array` prefix sums in `indexer` so `cumulEntre` answers
  interval sums in `O(log N)` without `slice`.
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

