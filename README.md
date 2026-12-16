# conso-tokens

**English** · [Français](README.fr.md)

A **100 % local, offline** dashboard for your Claude Code usage: API-equivalent cost by plan week, calendar month, day,
folder, model and session, cache rebuilds, context size, and an estimate of your **weekly plan cap** in dollars.

It reads only token counters and timestamps from `~/.claude/projects` (and, on Windows, local Cowork history if present), **never your conversation content** (except `<synthetic>` limit banners to date hit limits). Zero npm dependencies, no cloud account, bilingual **EN / FR** UI with **dark and light** themes.

![conso-tokens dashboard in dark mode: sidebar, overview tiles and weekly cap](docs/apercu-cockpit-en.png)

<sub>Screenshots generated from **simulated data** (`demo/generer-demo.mjs`), not real usage.</sub>

## Quick start

**Requirements**: Node.js 22+ (zero dependencies) and Claude Code logs in `~/.claude/projects`.

### With npm (recommended)

```bash
npm install -g conso-tokens
conso-tokens update     # reads your logs → ~/.conso-tokens/data/export/
conso-tokens serve      # opens the dashboard on http://127.0.0.1:8421/
```

No configuration is required. Afterwards `conso-tokens serve` alone is enough: the **Refresh** button in the sidebar runs `update` in one click (even on a first launch) and shows duration and `CHECKS: OK`.

> On Windows, if PowerShell blocks `.ps1` scripts, run `conso-tokens.cmd`.

### From a GitHub clone

```bash
git clone https://github.com/Gh0st113/conso-tokens
cd conso-tokens
node cli.mjs update
node cli.mjs serve
```

*(Optional: `npm link` inside the clone adds `conso-tokens` to your PATH while keeping data in the clone.)*

### Updating

- **npm**: stop `conso-tokens serve` if running, run `npm install -g conso-tokens@latest`, then start
  `conso-tokens serve` again and click **Refresh** (or run `conso-tokens update`).
- **GitHub clone**: stop `node cli.mjs serve` if running, run `git pull` and `node cli.mjs update`, then start
  `node cli.mjs serve` again.

## What you get

- **Weekly cap, Fable cap & 5-hour windows**: price of 100 % of the plan (reached, projected or range), week-by-week
  history, slopes between readings, **off-PC usage** detection (claude.ai, phone, remote Cowork), plus a **Fable weekly
  cap** card shown automatically whenever the logs, sonar or `readings.json` report Fable weekly limits.
- **Cost & tokens**: per plan week or calendar month (stacked by model, advisor tokens included), per day, per work
  folder (click a folder bar to filter sessions; **Hide folders** toggle in the sidebar for anonymized screenshots), per
  model (with explicit `no price` badge on unpriced models across legend, chart and sessions), and top 30 costliest
  sessions (searchable and filterable by folder/model, with a **Subagents** token column) — **dollars / tokens** toggle,
  global **7 d / 30 d / 90 d / 1 yr / year / all / custom date range (`Dates…`)** period filter, and offline **⬇ CSV**
  export on weekly cap, Fable cap and filtered sessions tables.
- **Context & cache health**: volume vs cost split (cache read/write, output, input), share of calls > 150k tokens (configurable goal), and **cache rebuild** causes (compaction, pause, model or tool changes).
- **Consistency checks**: run automatically after every export (`CONTRÔLES : OK` or exact list of items to check).

> **Quota `%` readings**: with the companion mod [**sonar**](https://github.com/Gh0st113/sonar) (`~/.claude/sonar/quota-log.jsonl`), weekly cap estimation is automatic and accurate. Without sonar, the dashboard uses limit events from Claude Code logs (plus optional manual entries in `readings.json`).

![Trends in light mode: weekly cost stacked by model and daily cost](docs/apercu-tendances-en.png)

## CLI commands

| Command | Purpose |
|---|---|
| `conso-tokens update` | Aggregates logs then exports the 16 tables + `_tables.json` and consistency checks (`--full` to re-read all logs) |
| `conso-tokens serve` | Starts the local server on `127.0.0.1:8421` (`--port <n>`, `--no-open`, `--update-timeout <seconds>`, `--demo`) |
| `conso-tokens aggregate` | Reads logs → `donnees.json` (`--logs <dir>`, `--output <file>`, `--quota-log <file>`, `--full`) |
| `conso-tokens export` | Generates `export/*.json` from `donnees.json` + checks |
| `conso-tokens prices` | Updates `tarifs.json` from Anthropic's official Pricing page (`--page <file>`) |
| `conso-tokens page` | Prints the paths to `page/` (standalone static site) and `export/` |
| `conso-tokens --version` | Prints the installed version (`conso-tokens help` for full usage) |

<sub>Legacy French command/option names (`maj`, `servir`, `agreger`, `exporter`, `tarifs`, `aide`, `--journaux`, `--sortie`, `--sans-ouvrir`) remain accepted.</sub>

## Static hosting (nginx / Caddy / TrueNAS)

`page/` is a standalone HTML5 site (ES modules + bundled D3.js v7, relative paths `./export/*.json`). Serve `page/` (excluding `page/package.json` in a clone) alongside `export/` from any static HTTP server. Without the local Node server, the **Refresh** card stays hidden automatically.

---

## Detailed documentation

<details>
<summary><strong>Run automatically in the background on Windows</strong> (no open terminal window)</summary>

Running `conso-tokens serve` in a normal terminal keeps that window open (closing it stops `http://127.0.0.1:8421/`).
On Windows 10/11, `conhost.exe --headless` runs the local server silently with no window or taskbar icon:

1. Press `Win + R`, type `shell:startup` and press **Enter** (opens your personal Windows *Startup* folder).
2. Right-click inside the folder → **New** → **Shortcut**.
3. Paste this command as the location (for the global npm install):
   ```text
   C:\Windows\System32\conhost.exe --headless cmd.exe /c conso-tokens.cmd serve --no-open
   ```
   *(For a GitHub clone, replace `conso-tokens.cmd serve --no-open` with
   `node "C:\path\to\conso-tokens\cli.mjs" serve --no-open`.)*
4. Name it `conso-tokens serve`, click **Finish**, and double-click it once to start it right away — then open
   `http://127.0.0.1:8421/`.

To stop the background server before an update (stops only the `node` process listening on port `8421`), run in
PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 8421 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue } |
  Where-Object ProcessName -eq 'node' | Stop-Process
```

After updating, double-click the shortcut in `shell:startup` again.

</details>

<details>
<summary><strong>Optional configuration</strong> — <code>config.local.json</code>, resets, plan changes and manual readings</summary>

Copy `config.exemple.json` to `config.local.json` (in `~/.conso-tokens/` for the npm package, or at the repo root for a clone).

| Key *(legacy French alias)* | Purpose |
|---|---|
| `dataDir` *(dossierDonnees)* | Data folder (default `data/`, or existing `donnees/`; `~/…` supported) |
| `projectPattern` *(motifProjet)* | Regex whose group 1 extracts a short folder name from log paths |
| `renameProjects` *(renommerProjets)* | `[[regex, name], …]` applied first (e.g. mask sensitive folder names) |
| `weeklyReset` *(remiseAZero)* | Weekly reset day & UTC time: `{ "day": "monday", "hourUTC": "08:00" }` (default: Sunday 10:00 UTC) |
| `timeZone` | Calendar time zone (IANA name, e.g. `"America/New_York"`, `"Asia/Tokyo"`; default `"Europe/Paris"`) |
| `resets` | Used resets: `{ "YYYY-MM-DD": "note" }` or `[{ "when": "…Z", "type": "weekly" \| "fable" }]` |
| `gaps` *(trous)* | Known missing-log periods: `[["YYYY-MM-DD", "YYYY-MM-DD", "reason"]]` |
| `plans` *(forfaits)* | Manual plan changes: `{ "2026-01-04": "Pro", "2026-01-13": "Max 5x" }` (label shown on the page; transition week marked indicative) |
| `cache` | Cache rebuild rules for `main` and `subagents`: `{ "main": { "ttl": "auto", "minWrite": 20000 }, "subagents": { "ttl": "auto", "minWrite": 10000 } }` (`ttl`: `auto`, `5m` or `1h`) |
| `contextGoal` | Target max share of calls > 150k: `{ "maxShare": 0.4 }` (default `0.5`, between `0.01` and `1`) |
| `updateTimeoutSeconds` | Max duration per step (`aggregate`, then `export`) for the Refresh button (`POST /api/update`): integer `5`–`3600` s (default `120`; overridden by `--update-timeout`) |

Use either the English key **or** its legacy French alias, never both.

**Folder names**: Claude Desktop scratch folders (`…-Claude-…-scratch-workspaces-…` under `AppData`,
`Application Support` or `.config` / `.local/share`, and `…-Temp-claude-…-scratchpad`) are grouped under
`Claude Desktop (scratch)` by default. `renameProjects` and then `projectPattern` are applied first, so a
rule of yours can rename them or keep them apart. These rules are applied again at each update to the whole history,
archived answers included, without rewriting the archive. Long folder names are shortened in the middle (start…end);
hover a name to see it in full. For sharing screenshots, the **Hide folders** toggle in the sidebar replaces every
folder name with a deterministic label (`Folder 1`, `Folder 2`…) across charts, session table, filters and CSV exports.

**Reset types (`resets`)**: in list form (`[{ "when": "YYYY-MM-DDTHH:MMZ", "type": "…", "note": "…" }]`), `"weekly"`
(or `"hebdo"`) splits the all-models weekly window into segments, whereas `"fable"` splits the **5-hour session window**
and the **Fable weekly window** without cutting the all-models weekly cap. On the daily chart, declared `"fable"` resets
are drawn with a separate dashed accent rule.

**Manual readings (`readings.json` / `releves.json`)** in the data folder (optional, without sonar; `< 10 %` ignored;
`fable` and `fableReset` optional):

```json
[
  {
    "ts": "2026-01-07T18:30:00Z",
    "hebdo": 42, "hebdoReset": "2026-01-11T10:00:00Z",
    "cinqH": 15, "cinqHReset": "2026-01-07T21:00:00Z",
    "fable": 25, "fableReset": "2026-01-11T10:00:00Z"
  }
]
```

</details>

<details>
<summary><strong>Data folder, multi-PC logs, clone → package migration & tests</strong></summary>

- **Data location**: `data/` inside a clone (or existing `donnees/`), or `~/.conso-tokens/` when installed via npm. `CONSO_TOKENS_DIR` (absolute path or `~/…`) overrides both.
- **Moving from a clone to the npm package**: *before* running `conso-tokens update`, copy `config.local.json`, `data/` (which holds `archive-appels.json` preserving answers purged by Claude Code after 30 days) and optionally `tarifs.json` into `~/.conso-tokens/`.
- **Logs from another PC**: `conso-tokens aggregate --logs <path/.claude/projects>` (repeatable).
- **Incremental reading**: unchanged `.jsonl` files (same size and modification time) are skipped on subsequent runs and `archive-appels.json` is only rewritten when needed. Pass `--full` (to `update` or `aggregate`) to force re-reading all logs and rewriting the archive.
- **Tests & cross-check** (clone only): `node --test` runs unit, server, i18n and data consistency tests. `node comparer-ccusage.mjs` compares daily totals against [ccusage](https://github.com/ryoppippi/ccusage) via `npx` (requires network, read-only).

</details>

<details>
<summary><strong>Static hosting: security, sub-paths and HTTP headers</strong></summary>

- Opening `page/index.html` directly over `file://` does not work (browsers block `fetch` on local files): use an HTTP server (`conso-tokens serve`, nginx, Caddy, TrueNAS…).
- **Sub-path** (e.g. `/conso/`): redirect `/conso` → `/conso/` (trailing slash required so `./export/_tables.json` resolves inside the sub-path).
- **Minimal exposure**: expose **only** `export/`, **never** the parent folder (`data/` or `~/.conso-tokens/`) containing `donnees.json`, `archive-appels.json`, `readings.json` and `config.local.json`.
- **Recommended hardening**: disable directory listing (`autoindex off` in nginx, no `browse` in Caddy), keep access private (LAN or authentication), and send:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`
  - `Cache-Control: no-store` on `export/*.json`

</details>

<details>
<summary><strong>Try with simulated data</strong></summary>

The fastest way to explore the dashboard without touching your real logs or `config.local.json` is `--demo`:

```bash
conso-tokens serve --demo        # npm install (or: node cli.mjs serve --demo in a clone)
```

It generates 8 fake weeks (fixed seed) and a matching sonar log (~$180 weekly cap) in an isolated temporary folder, serves the dashboard locally (the **Refresh** button stays functional on the demo data), and removes the temporary folder on exit.

To generate and inspect the simulated files manually in a folder of your choice, run `demo/generer-demo.mjs` directly via `CONSO_TOKENS_DIR`:

```powershell
# PowerShell
node demo/generer-demo.mjs ../demo-home
$env:CONSO_TOKENS_DIR = Join-Path (Resolve-Path ..) demo-data
$env:USERPROFILE = (Resolve-Path ../demo-home)
node cli.mjs update
node cli.mjs serve
```

```bash
# macOS / Linux
node demo/generer-demo.mjs ../demo-home
CONSO_TOKENS_DIR="$(pwd)/../demo-data" HOME="$(pwd)/../demo-home" node cli.mjs update
CONSO_TOKENS_DIR="$(pwd)/../demo-data" HOME="$(pwd)/../demo-home" node cli.mjs serve
```

</details>

<details>
<summary><strong>Adding a language to the dashboard</strong></summary>

1. `page/dico.js`: add an entry to `LANGUES` (e.g. `zh: { locale: 'zh-CN', decimal: '.', sep: ': ', monnaie: n => '$' + n, heureInfo: s => s, heureUTC: (h, m) => `${h}:${m} UTC` }`) and the matching key in every `DICO` entry.
2. `page/libelles.js`: add the same key in `PHRASES` (`types`, `tranches`, `causes`, `fils` and every sentence builder).
3. `page/index.html`: add `<span lang="zh">…</span>` next to each `<span lang="en">…</span>`.
4. `page/theme.css`: add `.cc:not(.cc-lang-zh) [lang="zh"]` to the language-hiding rule.
5. `libelles.test.mjs`: add the code to the expected language list and run `node --test` (any missing string fails the test).

</details>

<details>
<summary><strong>Known methodological limitations</strong></summary>

- "API-equivalent" is a comparative order of magnitude, not your actual subscription billing or `/usage` `%`.
- The weekly cycle (`weeklyReset`, default Sunday 10:00 UTC) applies to the full history; calendar days use `timeZone` (default `Europe/Paris`).
- Off-PC usage is inferred from integer percentages (range shown when spotted; no cap if local share < 10 % or range > 25 %).
- An undeclared limit reset can skew that window's cap (`CONTRÔLES` flags confirmed drops ≥ 3 pts on weekly and Fable
  weekly windows as probable resets; readings < 10 % are ignored).
- Claude Code purges inactive sessions after 30 days by default (`cleanupPeriodDays`): the local archive preserves already-aggregated answers. Advisor tokens are counted from 0.3.1 onward; older archived answers cannot be recomputed.
- Plan changes (`plans`) apply to the whole transition week (marked indicative and excluded from comparisons).

</details>

## License

MIT
