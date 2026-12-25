# conso-tokens

**English** · [Français](README.fr.md)

A **100 % local, offline** dashboard for your Claude Code usage: API-equivalent cost by plan week, calendar month, day,
folder, model and session, cache rebuilds, context size, and an estimate of your **weekly plan cap** in dollars.

It reads only token counters and timestamps from `~/.claude/projects` (and, on Windows, local Cowork history if present; optionally Antigravity transcripts and conversation folders, off by default), **never your conversation content** (except `<synthetic>` limit banners to date hit limits). Zero npm dependencies, no cloud account, bilingual **EN / FR** UI with **dark and light** themes.

![conso-tokens dashboard in dark mode: sidebar, plan week gauge with its pace, key figures and one card per model](docs/apercu-cockpit-en.png)

<sub>Screenshots generated from **simulated data** (`demo/generer-demo.mjs`), not real usage.</sub>

## Quick start

**Requirements**: Node.js 22+ (zero dependencies; Claude Code logs in `~/.claude/projects`, or `--demo` to try without logs).

### With npm (recommended)

```bash
npm install -g conso-tokens
conso-tokens update     # reads your logs → ~/.conso-tokens/data/export/
conso-tokens serve      # opens the dashboard on http://127.0.0.1:8421/
```

No configuration is required. Afterwards `conso-tokens serve` alone is enough: the **Refresh** button in the sidebar runs `update` in one click (~1 s on subsequent incremental runs) and shows duration and `CHECKS: OK`.

> On Windows, if PowerShell blocks `.ps1` scripts, run `conso-tokens.cmd`.

### Try instantly (no logs needed)

```bash
npx conso-tokens serve --demo   # or: conso-tokens serve --demo
```

Opens the full dashboard in seconds on 8 simulated weeks in an isolated temporary folder deleted on exit — never touches `~/.claude` or `config.local.json`.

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

- **Current plan week at a glance**: a gauge of what this PC used and, in a second tone, of the **off-PC** usage that was
  spotted, against the cap and the previous week.
- **Weekly cap, Fable cap & 5-hour windows**: price of 100 % of the plan in `$` and output tokens (reached, projected
  or range), week-by-week history in a table you can sort and open for details, side-scrolling scatter plots with a
  zoomed Y-axis (`//`) and daily min-max/median whiskers on narrow screens to spot cap shifts, **off-PC** usage
  detection (claude.ai, phone, remote Cowork), plan-change markers (`plans`), and an automatic **Fable weekly cap**
  card whenever logs, sonar or `readings.json` report Fable weekly limits.
- **Trends & global filters**: costs or tokens stacked by model per **day, plan week or calendar month** (`Days | Weeks |
  Months`, *advisor* tokens included, in your IANA `timeZone`), and by **hour of the day and day of the week**, driven by
  a single period filter (**7 d / 30 d / 90 d / 1 yr / year / all / custom `Dates…` range**) and one **dollars / tokens**
  toggle, with key figures synced to the active period and a sticky compact bar on mobile/narrow screens.
- **Models**: one card per model with its replies, tokens, output and cost per reply; click one to filter the page. A
  model without a price has an `unknown` cost, never $0.
- **Interactive sessions & folders**: breakdown by work folder (click one to filter sessions), plus the top 30 costliest
  sessions, searchable, sortable and filterable by folder or model.
- **Context & cache health**: volume vs cost split (cache read/write, output, input), share of calls > 150k tokens
  against a configurable goal (`contextGoal`), and **cache rebuild** causes split by thread (main vs subagents:
  compaction, pause > TTL, instructions/tools changed, model change).
- **Privacy-ready sharing, CSV & self-checks**: **Folder names: Hidden** in the Settings menu (`Folder 1`, `Folder 2`…
  across charts, filters, sessions and exports for anonymized screenshots), offline **⬇ CSV** export protected against formula
  injection (weekly cap, Fable cap, days, hours, all filtered sessions), and automatic consistency checks after every
  export (`CHECKS: OK`).
- **Google Antigravity (optional)**: with the `antigravity` key on, a **Claude Code | Antigravity** selector shows its
  usage in the same page layout, with its own data: weekly quotas (with the sonar plugin), sessions with their subagents,
  and compactions counted apart. The two sources are never added together.

> **Quota `%` readings**: with the companion mod [**sonar**](https://github.com/Gh0st113/sonar) (`~/.claude/sonar/quota-log.jsonl`), weekly cap estimation is automatic and accurate. Without sonar, the dashboard uses limit events from Claude Code logs (plus optional manual entries in `readings.json`).

![Trends in light mode: cost per plan week stacked by model, and usage by hour](docs/apercu-tendances-en.png)

## CLI commands

| Command | Purpose |
|---|---|
| `conso-tokens update` | Aggregates logs then exports the 19 tables (27 with `antigravity` on) + `_tables.json` and consistency checks (`--full` to re-read all logs) |
| `conso-tokens serve` | Starts the local server on `127.0.0.1:8421` (`--port <n>`, `--no-open`, `--update-timeout <seconds>`, `--demo`) |
| `conso-tokens aggregate` | Reads logs → `donnees.json` (`--logs <dir>`, `--output <file>`, `--quota-log <file>`, `--full`) |
| `conso-tokens export` | Generates `export/*.json` from `donnees.json` + checks |
| `conso-tokens prices` | Updates `tarifs.json` from Anthropic's official Pricing page (`--page <file>`) |
| `conso-tokens page` | Prints the paths to `page/` (standalone static site) and `export/` |
| `conso-tokens --version` | Prints the installed version (`conso-tokens help` for full usage) |

<sub>Legacy French command/option names (`maj`, `servir`, `agreger`, `exporter`, `tarifs`, `aide`, `--journaux`, `--sortie`, `--journal-quota`, `--sans-ouvrir`) remain accepted.</sub>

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
| `resets` | Used resets: `{ "YYYY-MM-DD": "note" }` or `[{ "when": "…Z", "type": "weekly" \| "fable" \| "all" }]` |
| `promotions` | Temporary usage promotions: `[{ "start": "…Z", "end": "…Z", "multiplier": 2, "fable": false, "note": "…" }]` (see below) |
| `fableCredits` | Periods when Fable runs on usage credits: `[{ "start": "…Z", "end": "…Z" }]` (`end` optional, see below) |
| `gaps` *(trous)* | Known missing-log periods: `[["YYYY-MM-DD", "YYYY-MM-DD", "reason"]]` |
| `plans` *(forfaits)* | Manual plan changes: `{ "2026-01-04": "Pro", "2026-01-13": "Max 5x" }` (label shown on the page; transition week marked indicative) |
| `cache` | Cache rebuild rules for `main` and `subagents`: `{ "main": { "ttl": "auto", "minWrite": 20000 }, "subagents": { "ttl": "auto", "minWrite": 10000 } }` (`ttl`: `auto`, `5m` or `1h`) |
| `contextGoal` | Target max share of calls > 150k: `{ "maxShare": 0.4 }` (default `0.5`, between `0.01` and `1`) |
| `updateTimeoutSeconds` | Max duration per step (`aggregate`, then `export`) for the Refresh button (`POST /api/update`): integer `5`–`3600` s (default `120`; overridden by `--update-timeout`) |
| `antigravity` | Google Antigravity as a second source: `{ "enabled": true }` (default: off, `~/.gemini` is not opened). Priced, exported to tables of its own and shown in a separate view of the dashboard, see below |

Use either the English key **or** its legacy French alias, never both.

**Antigravity (`antigravity`)**: when enabled, `update` also reads the token counters, model and time of each answer in
the local Antigravity transcripts (`~/.gemini`, never written to), **never the conversation content**, and keeps them in
`archive-antigravity.json`, apart from Claude Code's. The folder and parent of each conversation (sub-agents) come from
Antigravity's own database, of which only the conversation id, parent and folder columns are read, never the titles or
previews. This needs Node.js 22.15 or later; otherwise, or if the database cannot be read, the folders come from the
previous runs and from the index kept by the sonar plugin, and a warning says so. All this is saved from now on, even if
Antigravity deletes a transcript later.

These answers are priced at public API rates (an equivalent, not a bill) in `donnees-antigravity.json` and in eight
tables of their own in `export/`: `jours_antigravity`, `projets_antigravity`, `modeles_antigravity`,
`heures_antigravity` (per hour of the day), `sessions_antigravity`, `compactages_antigravity`,
`quotas_antigravity` (weekly quotas) and `reglages_antigravity` (when the transcripts were read). They are never added to Claude Code's figures, which do not
change. In these tables, `null` means "not provided" or "unknown", not 0. Turning the key off removes them at the next `update`; the archive stays.

On the dashboard, a **Claude Code | Antigravity** selector then appears in the sidebar (Claude Code first; the choice is
remembered). Both views share one layout and the same controls: key figures, one card per model, days / weeks / months,
hours (one column per week beyond 120 days), token types with their cost, context size, folders,
sessions, data quality and CSV export. Antigravity
weeks are calendar weeks, since each of its quotas has its own reset. Clicking a model keeps only that one everywhere except in the
folders, whose table does not know the model. The details shown on hover are also in the CSV files. "Data quality" says
how much of the cost is at an assumed price, how many replies have no price or a missing counter, and what Antigravity
does not provide.

**Weekly quotas**: at the top of this view, a gauge shows the official percentage of the Gemini quota, and a folded line
the one of the Claude and GPT models. They come from the log of the [sonar](https://github.com/Gh0st113/sonar) plugin for
Antigravity (`~/.gemini/sonar/quota-log.jsonl`), never from an estimate, and the card says how old the reading is.
Without that plugin, the card only says that there is no reading. If Google resets a quota early, the pace starts from
that moment, as soon as the percentage drops by 5 points or more. An early reset under 5% goes unnoticed: the pace is
then too optimistic for a while. Under 2%, sonar keeps the old figure until the use goes past it. There is no cap in
dollars: the price of one point depends too much on the Gemini model.

What these costs cannot tell:

- **Thinking tokens**: Google bills them as output, but nothing proves that the `output_tokens` of the transcripts
  include them. If they do not, the cost is underestimated.
- **Cache writes** are not in the transcripts, so the cost is probably a little low for Claude models, and also for
  Gemini 4 models from January 12, 2027, when Google starts billing them.
- **Assumed price**: `gemini-4-hydrogen-tiered` is not on Google's
  [pricing page](https://aistudio.google.com/docs/pricing); it takes the price of Hydrogen. `aggregate` says so, and the
  `coutSuppose` column holds that part of the cost.
- **Gemini prices** are entered by hand (page read on December 22, 2026): `conso-tokens prices` does not update them.
  A model without a known price keeps its tokens, has no cost, and is reported.
- **Compactions** carry tokens but no model, so no price: they are kept apart, outside every total.
- **A quota shared between several people**: use by the others is in the percentage of the quota, but not in the costs.

**Folder names**: Claude Desktop scratch folders (`…-Claude-…-scratch-workspaces-…` under `AppData`,
`Application Support` or `.config` / `.local/share`, and `…-Temp-claude-…-scratchpad`) are grouped under
`Claude Desktop (scratch)` by default. `renameProjects` and then `projectPattern` are applied first, so a
rule of yours can rename them or keep them apart. These rules are applied again at each update to the whole history,
archived answers included, without rewriting the archive. For sharing screenshots, **Folder names: Hidden** in the
Settings menu replaces every folder name with a deterministic label (`Folder 1`, `Folder 2`…) across charts, session
table, filters and CSV exports.

**Reset types (`resets`)**: in list form (`[{ "when": "YYYY-MM-DDTHH:MMZ", "type": "…", "note": "…" }]`), `"weekly"`
(or `"hebdo"`) splits the all-models weekly window into segments, whereas `"fable"` splits the **5-hour session window**
and the **Fable weekly window** without cutting the all-models weekly cap. `"all"` splits all three at once: use it for
the reset button of *Settings > Usage* when it clears every meter. On the daily chart, each
declared reset is a rule in front of the bars: thin for `"weekly"`, dashed for `"fable"`, thick for `"all"`. On the
weekly chart and the weekly cap chart, a `↺` tops each week with a declared reset; weekly and monthly tooltips of the
trend chart give its date and note. The gauge of the current plan week starts again from the last `"weekly"` or
`"all"` reset: it takes the last official % read since then and adds what was spent after that reading.

**Usage promotions (`promotions`)**: while a promotion runs, the plan meters fill `multiplier` times slower (`2` =
twice the usage, from `0.1` to `10`) without a reset. Declare its `start` and `end` in UTC, otherwise a promotion
looks like off-PC usage or a changed cap. The gauge of the current plan week does not depend on it: it starts from the
last official percentage. `"fable": false` leaves Fable answers and the Fable weekly cap at the normal
rate (default `true`); `note` is limited to 40 characters. Periods must not overlap. Costs stay in real dollars; the
estimated caps are what you can really spend in each window. A window that is only partly in a promotion is marked
indicative, and its cap assumes the rest is spent at the rate in force when the window ends. Charts show promotions
as a gray band. After changing this key, run `conso-tokens update`.

**Fable on usage credits (`fableCredits`)**: on Pro and standard Team seats, Fable normally runs on usage credits, not on
the plan limits, so it should not count in the caps. Declare each period in UTC (`end` excluded, no
overlap); without `end`, it is still running, so it must come last.
During these periods, Fable answers leave the weekly, 5-hour and Fable caps, the slopes and off-PC detection. They stay
in all cost totals and charts, and the weekly cap tooltip shows their share; only the Fable cap card leaves them out,
since it shows what the plan counted. Nothing is deduced from `plans`: Anthropic
[included Fable in Pro limits](https://support.claude.com/en/articles/17506494-claude-fable-5-2-launch-offers) from
November 9 to 16, 2026 (11:59 pm PT), so for Pro the current period is `[{ "start": "2026-11-17T08:00Z" }]`. Without
this key, every Fable answer counts, as on Max. After changing it, run `conso-tokens update`.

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
- **Minimal exposure**: expose **only** `export/`, **never** the parent folder (`data/` or `~/.conso-tokens/`) containing `donnees.json`, `archive-appels.json`, `donnees-antigravity.json`, `archive-antigravity.json`, `readings.json` and `config.local.json`.
- **Recommended hardening**: disable directory listing (`autoindex off` in nginx, no `browse` in Caddy), keep access private (LAN or authentication), and send:
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`
  - `Cache-Control: no-store` on `export/*.json`

</details>

<details>
<summary><strong>Try with simulated data</strong> (manual generation & inspection)</summary>

`serve --demo` (above, or `node cli.mjs serve --demo` in a clone) generates 8 fixed-seed weeks with a simulated sonar log (~$180 weekly cap) and simulated Antigravity conversations, keeps the **Refresh** button functional, and cleans up on exit.

To generate and inspect the simulated files manually in a folder of your choice, run `demo/generer-demo.mjs` directly via `CONSO_TOKENS_DIR`. Pointed at the `.conso-tokens` folder of the demo, it also uses the demo's config, which turns `antigravity` on:

```powershell
# PowerShell
node demo/generer-demo.mjs ../demo-home
$env:USERPROFILE = (Resolve-Path ../demo-home)
$env:CONSO_TOKENS_DIR = Join-Path $env:USERPROFILE .conso-tokens
node cli.mjs update
node cli.mjs serve
```

```bash
# macOS / Linux
node demo/generer-demo.mjs ../demo-home
CONSO_TOKENS_DIR="$(pwd)/../demo-home/.conso-tokens" HOME="$(pwd)/../demo-home" node cli.mjs update
CONSO_TOKENS_DIR="$(pwd)/../demo-home/.conso-tokens" HOME="$(pwd)/../demo-home" node cli.mjs serve
```

</details>

<details>
<summary><strong>Adding a language to the dashboard</strong></summary>

1. `page/dico.js`: add an entry to `LANGUES` (e.g. `zh: { nom: '中文', locale: 'zh-CN', decimal: '.', sep: ': ', monnaie: n => '$' + n, heureInfo: s => s, heureUTC: (h, m) => `${h}:${m} UTC`, plagePhrase: (d, f) => (f ? `${d}–${f}` : d) }`) and the matching key in every `DICO` entry.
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
