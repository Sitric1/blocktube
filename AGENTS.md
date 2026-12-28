# AGENTS.md

Guidance for agents working in this repository.

## What this is

BlockTube is a Manifest V3 WebExtension (Chrome + Firefox) that filters/blocks YouTube content
*before* the DOM renders, by intercepting YouTube's own JSON responses. Plain vanilla JS, no
runtime dependencies, no bundler — there is no `package.json`.

## Commands

```bash
# Build a packaged zip into dist/<browser>/
./tools/build.sh chrome
./tools/build.sh firefox
./tools/build.sh firefox_selfhosted
./tools/build.sh                       # no arg: just cleans dist/

# Test (unit tests + package checks; CI runs these on every push to master)
node --test test/*.test.js

# Lint (ESLint config exists but is not installed locally — run via npx)
npx eslint src/
```

`build.sh` copies `src/`, `assets/`, `LICENSE`, `VERSION` and the per-browser
`platform/<browser>/manifest.json` into `dist/<browser>/`, substitutes the `{EXT_VERSION}`
placeholder (in `manifest.json` and `src/ui/options.html`) with the contents of the `VERSION`
file, then zips. There is no minification or transpilation — source ships as-is.

To test changes: load the unpacked `dist/<browser>/` directory (Chrome) or `dist/firefox/` as a
temporary add-on (Firefox).

### Releasing

Bump the `VERSION` file, then push a git tag `v*`. `.github/workflows/release.yml` builds the
`chrome` and `firefox_selfhosted` packages, creates the GitHub release, and auto-commits an
updated `.updates/ff/updates.json` (the Firefox self-hosted update manifest) back to `master`.

## Architecture

Three content scripts are injected at `document_start`, `all_frames`, on `*.youtube.com`:

- **`src/scripts/content_script.js`** — runs in the **isolated** world. The only script with
  `chrome.*` API access. Connects to the background via `chrome.runtime.connect()` port, relays
  filter data into the page via `window.postMessage` (`from: BLOCKTUBE_CONTENT`), and relays
  context-menu block requests back up to the background.
- **`src/scripts/seed.js`** — runs in the **main** world and *must execute before any YouTube
  script*. Hooks `window.fetch`, `window.Polymer`, `window.writeEmbed`, `loadInitialData`,
  `yt.player.Application`, spfjs `request`, and custom-element menu renderers. YouTube callbacks
  that fire before BlockTube is ready are queued and replayed on the `blockTubeReady` event
  (`window.btDispatched` flag). Calls into `window.btExports`, which `inject.js` populates.
- **`src/scripts/inject.js`** — runs in the **main** world. The ~2100-line filtering engine.

`src/scripts/background.js` is the service worker (Chrome) / background script (Firefox). It
loads `storageData` + `enabled` from `chrome.storage.local`, compiles filter strings into regex,
keeps a port to every tab, and rebroadcasts on any `chrome.storage` change.

### Data flow

Options UI writes `storageData` → `chrome.storage.local` → `background.js` recompiles regex and
broadcasts to every `content_script.js` port → `content_script.js` `postMessage`s it into the
page → `inject.js` applies the filters to each intercepted YouTube JSON response before render.

The background sends both raw `storage` and pre-compiled `compiledStorage`.

### Filter compilation (`background.js` `utils.compileRegex`)

- `channelId` / `videoId` → exact match (`^value$`).
- `/pattern/flags` → used as raw regex verbatim.
- Plain keyword → regex-escaped and wrapped in unicode word boundaries, case-insensitive.
- Lines starting with `//` are treated as comments and skipped.

### Filtering engine (`inject.js`)

- `filterRules` (declared ~line 179) maps YouTube renderer type names (`videoRenderer`,
  `gridVideoRenderer`, `compactVideoRenderer`, `commentRenderer`, …) to property paths for the
  fields BlockTube extracts (`videoId`, `title`, `channelId`, `channelName`, `vidLength`, …).
  Grouped into rule sets: `main`, `comments`, `guide`, `ytPlayer`.
- `ObjectFilter` (~line 474) recursively walks an intercepted JSON object, matches each renderer
  against the relevant rule set, and removes blocked entries. Some rules carry a `customFunc`
  (e.g. `redirectToNext`, `blockPlaylistVid`) for behavior beyond plain removal.
- `defineProperty` (top of file, adapted from uBlock Origin) traps `window.ytInitialData` etc.
  so responses are filtered as YouTube assigns them.
- Context-menu blocking: `seed.js` hooks the menu renderers → `inject.js` injects a Block item →
  page posts `contextBlockData` → `content_script.js` → `background.js` appends to `storageData`.

### Storage shape

`storageData` = `{ filterData, options }`. `filterData` holds the per-category filter arrays
(`videoId`, `channelId`, `channelName`, `comment`, `title`, `blockedCountries`,
`unmatchedCountries`, `vidLength`, `javascript`, `percentWatchedHide`); `options` holds booleans (`trending`, `mixes`, `shorts`, `movies`,
`enable_javascript`, …). The `javascript` filter is custom user JS evaluated per video when
`enable_javascript` is set.

## UI

- `src/ui/options.html` + `options.js` — full options page. Uses a bundled CodeMirror
  (`src/ui/cm/`) as the editor for the JavaScript filter.
- `src/ui/country-picker.js` - the searchable country list on the Country tab.
- `src/popup/` — toolbar popup; toggles the global `enabled` flag.

## Platform manifests

`platform/chrome/` and `platform/firefox/` differ: Chrome uses `background.service_worker`,
Firefox uses `background.scripts` plus `browser_specific_settings.gecko`. Keep both in sync when
changing permissions, content scripts, or metadata. `firefox_selfhosted` is a third manifest
variant for the self-distributed `.xpi`. It has its own extension ID (`blocktube@sitric1`) and update
feed, separate from upstream's, so upstream releases can never replace this fork's build. Keep
upstream's ID, `update_url` and feed entries out when merging from upstream.

## Country & Curated-Channel Blocking

Country-based blocking is implemented as channel-ID blocking — `background.js` computes extra
blocked channel IDs and appends them as `^id$` regex entries to
`compiledStorage.filterData.channelId`. The existing channelId engine in `inject.js` handles
filtering everywhere (feeds, search, sidebar, and channel-page redirect).

### Storage keys (separate from `storageData`)

- **`remoteBlocklist`** — raw text from
  `https://raw.githubusercontent.com/Sitric1/channel-blocklist/main/blocklist.txt`;
  parsed by `country-utils.js`. Cached with a 24h TTL; refreshed on startup and via the
  "Update curated blocklist" button in Options.
- **`channelCountryMap`** — `{ channelId: countryName | null }`. `null` means "checked, no
  location set." Never downgrades a known country to `null`.

### Key files

- **`src/scripts/lib/country-utils.js`** - pure helpers and the country table: `COUNTRIES`,
  `createCountryResolver`, `migrateCountryFilter`, `blockedChannelIdsByCountry`,
  `parseBlocklistText`, `CHANNEL_ID_RE`. Loaded via `importScripts()` in Chrome background;
  prepended to `background.scripts` in Firefox manifests; loaded by script tag in Options.
- **`background.js` `extraChannelIds()`** — merges curated list + country-matched channels into
  extra `^id$` regex entries appended in `compileAll`.
- **`background.js` `fetchRemoteBlocklist()`** — fetches and caches the curated list (24h TTL).
- **`background.js` `recordChannelCountry()`** — stores harvested country; recompiles + broadcasts.
- **`inject.js` `harvestChannelCountry()`** — extracts `country` from
  `aboutChannelViewModel` / `channelAboutFullMetadataRenderer` in intercepted `/youtubei/v1/browse`
  JSON; posts `channelCountry` message to content script.
- **`content_script.js` `harvestCountryFromDom()`** — DOM-scrape fallback on channel About pages;
  `maybeHarvestCountry()` fires on `DOMContentLoaded` + `yt-navigate-finish`.

### Country codes

Blocked countries are stored as ISO codes in `filterData.blockedCountries`. `channelCountryMap`
still holds YouTube's display names, which `createCountryResolver` turns into codes when filters
are compiled, using English plus the browser's languages.

Older versions stored typed names in `filterData.country`. `migrateCountryFilter` converts them
on startup, when Options loads and when a backup is imported. Names it cannot match go to
`filterData.unmatchedCountries`: they block nothing and are shown in Options until removed.

### Firefox manifest note

Both `platform/firefox/manifest.json` and `platform/firefox_selfhosted/manifest.json` must list
`country-utils.js` before `background.js` in `background.scripts` — the Firefox background has no
`importScripts`, so load order is the only way to make `countryUtils` available.

## Conventions

ESLint extends `airbnb-base` with `max-len` 100; `'use strict'` required at global scope.
Keep `inject.js`'s page-world code free of any `chrome.*` API use — only `content_script.js`
may touch extension APIs.

## Agent skills

### Issue tracker

Issues live as GitHub issues in Sitric1/blocktube, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage labels are used verbatim: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
