# Nomad Path — Claude Code Context

The original project specification is preserved in git history. This file records implementation state and deviations.

## Epic Progress
- [x] Epic 1: Project setup
- [x] Epic 2: Preprocessing pipeline (parsers, enrichment, grouping, output) — 127 unit tests
- [x] Epic 3: Core library (DataLoader, MapEngine, LayerManager) — 127 unit tests + 26 e2e tests
- [x] Epic 4: UI components (TrackLegend, AttributeLegend, POILegend, MobileMenu, MapControls) — 240 unit tests + 66 e2e tests
- [x] Epic 5: Watch mode — `npm run watch` for incremental map building on the go
- [x] Epic 6: Testing — three test categories (unit, library integration, seam), realistic fixtures, test-driven bug discovery. Watcher tests deferred to Epic 9 (then Epic 10).
- [x] Epic 9: Preprocessing output guarantee — atomic writes, unlink-on-failure, crash cleanup. Watcher *tests* split out to Epic 10 after a mid-epic audit found foundational test-strategy problems. Plan: `~/.claude/plans/epic9-preprocessing-guarantee.md`. (Note: the `--status-file` test-instrumentation flag added in Epic 9 was never used; removed in Epic 11.)
- [x] Epic 10: Preprocessing & watcher test remediation — closed 2026-05-03 with invariant-only scope after the planned Phase 2 hit a circular dependency between this epic, Epic 11 (schema), and Epic 12 (preprocessing improvements). Final scope: P-Unit gap closures (sun-angle anchors, FlightAware precedence, no-timestamp fallback edge cases, unsupported-file skip-and-continue), library-side `_ranges` pairing test, fixture meta-invariant on non-overlapping ranges, naming refactor (`test:integration` → `test:library`, drop "Level N" terminology). Watcher harness deferred to its own future epic to be sequenced in front of Epic 12. Plan: `~/.claude/plans/let-s-continue-this-epic-logical-dahl.md` (close-out plan), original at `~/.claude/plans/epic10-preprocessing-watcher-tests.md`. Phase 1 analysis at `docs/test-analysis/preprocessing-watcher-2026-04-28.md` (still authoritative input for Epic 11 / 12 / 14 / harness epic).
- [x] Epic 11: Contract via capability map — closed 2026-05-18. `CAPABILITIES` constant in [src/contract/capabilities.ts](src/contract/capabilities.ts) is the single source of truth for the list of render capabilities; entries declare runtime predicates (from [src/contract/checks.ts](src/contract/checks.ts)) that describe what the renderer reads from a track's `properties`. `ColourAttribute = keyof typeof CAPABILITIES`, so capability ids and the renderer's attribute keys cannot drift. The validator in [src/contract/validate.ts](src/contract/validate.ts) iterates `CAPABILITIES` to check input plus runs `@mapbox/geojsonhint` for RFC 7946 envelope compliance; preprocessing calls it before atomic-rename ([build-trip-data.js](preprocessing/build-trip-data.js)). Validator ships as a separate bundle `dist/contract.js` (rolled up via [rollup.contract.config.js](rollup.contract.config.js), `geojsonhint` bundled in with `require.main === module` neutralised at build-time) — no MapLibre or DOM. Renderer dispatch was NOT routed through `CAPABILITIES`: `ColorRamps` switches remain by design; the library imports types + capabilities for the single-source-of-truth on the *list*, but the renderer's per-attribute logic stays in `ColorRamps`. Wiring test for the validator-rejection branch deferred to Epic 12 (requires refactoring `build-trip-data.js` to export `main()`). **Pivoted 2026-05-16** from original "schema as shared contract" approach (top-level `schema/` folder + valibot validator with inferred types) which was shown not to deliver mechanical drift prevention. Library robust error handling at iteration sites is OUT OF SCOPE; sits in Epic 14. Plan: `~/.claude/plans/epic11-capability-map-contract.md`. Superseded plan: `~/.claude/plans/epic11-schema-shared-contract-superseded.md`.
- [x] Epic 12: Preprocessing improvements — closed 2026-05-26 on `epic/preprocessing-improvements`. Shipped: Improvement 1 (yaml ergonomics + `defaultVisible`→`hidden` rename), Improvement 2 (configurable `ignore:` with default list, watched + scanned consistently), Improvement 3 (`--name` flag wired through demo title/toolbar), plus a build-log format revamp (one-line `[OK]`/`[FAIL]` with grouped counts and runtime, `[BUILD] Starting` at pipeline boundary with file-event cause, async build with in-flight coalescing, validator failure → input filename mapping, `NOMADPATH_WATCH_DEBUG`-gated watch logging), and several adjacent fixes (tilde expansion in CLI args, output file ignored during input collection, `CONFIG_FILE`/`OUTPUT_FILE` constants). Deferred items moved to Future blocks below — they need more thinking and will likely be picked up as parts of other epics. Memory: `project_epic12_configurable_preprocessing.md`. Original plan: `~/.claude/plans/epic12-preprocessing-improvements.md`.
- [ ] Epic 13: E2E rename + thinning — rename `seam` → `e2e`. Decide thin (if Epics 10 + 11 leave contract solid) or thicken (if not) at start. Reactive state sync (old Epic 8) considered as one possible approach. Plan: `~/.claude/plans/epic13-e2e-rename-thinning.md`.
- [ ] Epic 14: Library test remediation — analysis + cleanup + new tests for library code, modelled on Epic 10. Mobile-only library UI bug class lives here (mobile emulation as Playwright project). No plan file yet. Carry-overs: (1) from Epic 10 Phase 2 Session A: the `metadata.attributeRanges` → `LayerManager._ranges` initial-load consumption test was deferred here because the natural test surfaces an `AttributeLegend` recompute-vs-metadata precedence question that's better handled as an L-Unit test of `LayerManager.addLayers`. (2) from Epic 11: `MobileConfig` (in `src/data/types.ts`) is part of the public `TravelMapConfig` surface but no consumer reads it — decide whether to wire it up or remove it. Analysis: `docs/test-analysis/preprocessing-watcher-2026-04-28.md` §3 area 1 #2.
- [x] Epic: Library profiling instrumentation — closed 2026-06-16 on `epic/profiling` (off `master`, opened 2026-06-13). Shipped: per-phase load timing (`nomadpath.Initial load/{Load trip data, Build segments, Add to map, Mount UI}`) and per-action timing (`nomadpath.Colour change`, `nomadpath.Toggle track`), each carrying a **sync time**, a **to-first-paint** time (mutation → first MapLibre `render` event, via `measureToFirstFrame`), and a **visible-segment count** (`detail.segments`, the proxy for GPU paint cost). Surfaced by a demo-only hierarchical widget (`harness/demo/profiling-widget.js`) and an **assertion** perf test (`harness/perf/perf.spec.ts`) that drives the real UI and asserts the measures fire (the regression net). **Pivoted from the original spec** after a Stage 0 spike (`docs/test-analysis/profiling-styledirty-spike-2026-06-15.md`) proved `_styleDirty`/events can't track the true ~2s GPU settle (only pixel quiescence can, unmeasurable live) — so the deliverable is three cheap per-action numbers, NOT a single end-to-end latency. **Measure-name grammar**: `/` nests rows (phase under group), `.` marks a column sub-measure (`.firstFrame`); names are prose, shown verbatim by the widget (no label map). **Action seam is the UI event handler** (`AttributeLegend` dropdown, `TrackLegend` single + day-group checkboxes via `profileAction` in `MapEngine.ts`), NOT `LayerManager`'s storm-called mutators — so a measure covers the whole action (filter + recompute + repaint + scale refresh), not one inner step. Hard constraint MET: profiling is *absent* from `dist/nomad-path.js` via the `NOMADPATH_PROFILING` flag in `src/profiling.ts` (`profile`/`profileAsync`; `profile` takes an optional `detail` THUNK evaluated after the action) + `@rollup/plugin-replace` per output + terser DCE → `dist/nomad-path.js` (prod, stripped) and `dist/nomad-path.profiling.js` (demo + perf). Enforced by `scripts/check-prod-clean.sh` (greps our profiling strings; vendored MapLibre `performance.*`/`once("render")` are false positives, excluded). `demo/` moved to `harness/demo/`; perf harness in `harness/perf/`. Bugs found+fixed while building (all by hand, then netted by the perf test): wrong measurement layer, stale segment count (detail evaluated before the action — fixed via thunk), unprofiled day-group toggle, missing Build-segments detail. Spec: [docs/superpowers/specs/2026-06-13-library-profiling-design.md](docs/superpowers/specs/2026-06-13-library-profiling-design.md). Plans: `~/.claude/plans/i-ve-switched-to-plan-whimsical-brooks.md` (executed), superseded `~/.claude/plans/i-m-working-on-profiling-peppy-clarke.md`. Memory: `project_profiling_styledirty_spike.md`, `feedback_profiling_action_seam_layer.md`. Sequenced BEFORE the packaging refactor (`epic/refactor`); provides the measurement foundation for the Future "Performance improvements" entry.
- [x] Epic: Verbatim activities — closed 2026-07-27 on `epic/verbatim-activities` (off `master`). Removed every mapping and inference applied to a track's activity: `ACTIVITY_MAP`, the lowercasing, filename keyword inference (`detectTransportMode`), the `flights/` subfolder override, FlightAware `<Document><name>` detection, and `LayerManager`'s `transportMode ?? 'drive'`. A track's `transportMode` is now exactly the string its source file wrote in `<*:activity>`, case preserved, or the property is **absent** when the source declared none (rendered neutral grey, labelled "Other"). **Flight special-casing removed entirely, both sides** — `assignFlightDay`, the `flight-YYYY-MM-DD-slug` day key, the sort that stripped its prefix, the stats that excluded it, `TrackLegend`'s key parsing and "Flight" group prefix. Flights are ordinary tracks in their calendar-date group. Library side: `TRANSPORT_MODES` (colour+emoji+label for 5 canonical modes) replaced by `TRANSPORT_MODE_PALETTE` (16 slots, adjacent pairs validated for colourblind separation) + `assignTransportModeColours` (sorted order, wraps past 16). No emoji can be derived from an arbitrary string; the per-row mode indicator was **removed** rather than replaced, because any colour it showed would only agree with the map while the colour attribute IS `transportMode` — the rest of the time it reads as a legend key contradicting what is drawn. Mode identity lives in the attribute legend, which lists the modes present and appends "Other" only when a track lacks one. **Method**: no up-front plan — found the first mapping point (`resolveTransportMode`) and followed the threads outward. **Known consequence**: two same-name tracks on the same date now collide on the `day::name` track ID where a flight's unique day key used to prevent it (Gap 8, already open). **Deferred**: per-basemap palettes (one palette for now); a config-driven `separator`/flag to replace what flight grouping did.
- [ ] Future: Preprocessing items deferred from Epic 12 — these need more thinking and will likely be picked up as parts of other epics rather than as a single epic. Items: chronological output sort (move library's defensive sort into preprocessing); `main(argv)` refactor of `build-trip-data.js` (unblocks the validator-rejection wiring test deferred from Epic 11); Gap 8 design (duplicate `(day, name)` track ID collision — see Epic 12 original plan §"Defects surfaced by Epic 10 analysis"); Gap 12 design (POI with empty/missing category); sun-angle discrete bucketing (gated on Future performance epic). Same-date flight grouping is subsumed by the open `epic/flight-day-rework` sub-branch (see entry below). Analysis input: `docs/test-analysis/preprocessing-watcher-2026-04-28.md` §3 area 1.
- [ ] Future: Flight day rework — **premise invalidated** by the verbatim-activities epic, which deleted flight special-casing outright (no `flight-` day keys, no flight detection, flights are ordinary tracks in their date's group). `arrivalDay` / cross-day-flight rendering would have to be re-justified as a general "a track spans two days" feature, not a flight feature. Re-scope or drop before resuming. Sub-epic branched off `epic/preprocessing-improvements` at commit `e195c96`; left open with broken WIP at HEAD (`88dd26d`). Clean commits below the WIP introduce `arrivalDay`, drop `crossDay` from the contract, unify `assignDay`, and sort by ISO day + first-point time. The library-side track-ID overhaul (`${day}::${name}::${index}` minted once at ingest, cached on `NomadPath`) is unfinished — design is in the memory file. Resume by deciding discard-and-restart vs salvage. Subsumes the original Epic 12 "same-date flight grouping" item (same-date flights become ordinary rows in their day group; cross-day flights render between day groups). Memory: `project_flight_day_rework.md`. Plan: `~/.claude/plans/i-m-working-on-this-peaceful-oasis.md`. Branch: `epic/flight-day-rework`.
- [ ] Future: Watcher test harness — carries the watcher-lifecycle invariant tests (atomic write, unlink-on-failure, crash cleanup, SIGINT/SIGTERM, orphan reaping). Originally sequenced in front of Epic 12 but Epic 12 closed without it; sequence in front of whichever future epic next touches the watcher surface (likely Flight day rework or the deferred-preprocessing-items entry above). The harness will observe rebuild completion via stdout (`[BUILD] Starting` → `[OK]`/`[FAIL]` lines, post Epic 12's log revamp) plus filesystem state — the `--status-file` flag the analysis doc discusses was removed in Epic 11. No plan file yet. Analysis input: `docs/test-analysis/preprocessing-watcher-2026-04-28.md` §3 area 3 (Epic 9 invariants).
- [ ] Future: Library improvements — UI/UX work (mobile sidebar UX rethink, track/day-group and POI category group-level zoom, remove redundant "Colour by" from demo toolbar, etc.). Multiple smaller epics scoped per feature/area when picked up.
- [ ] Future: Performance improvements — colour change performance, MapLibre tile NetworkError noise, sun-angle bucketing decision (gated on perf testing). Needs benchmarks + before/after measurements; own epic when picked up.
- [ ] Future: Natural disaster data parsers (earthquakes, bushfires, cyclones)

## Current Status
- Epic 9 closed 2026-04-26 with preprocessing-side fixes: atomic temp+rename writes, unlink-on-failure on every non-success exit path, `-o`/`-p` flags, crash cleanup of orphaned serve children. (The `--status-file` test-instrumentation flag was added in Epic 9 but never used by any caller; removed in Epic 11.)
- Tests: unit + library + e2e all green via `npm run test:all`. Watcher tests pending a future epic (sequenced in front of the next preprocessing/watcher epic).
- Epic 10 closed 2026-05-03 with invariant-only scope (P-Unit math gaps + library `_ranges` pair + fixture meta-invariant + naming refactor). Watcher harness split out because it can't be built bullet-proof until Epics 11 and 12 stabilise the preprocessing surface; building it now would create test infrastructure that future epics would invalidate.
- Epic 11 (contract via capability map) closed 2026-05-18 on branch `epic/schema-shared-contract` (branch name kept for git continuity). Capability map + validator + preprocessing wiring all in place; 317 unit + 108 library + 9 e2e tests green; 305-track Hawaii smoke build accepted by validator. Renderer dispatch was deliberately NOT routed through `CAPABILITIES` — see the Epic 11 entry above. Validator-rejection-branch wiring test deferred to Epic 12 — Epic 12 closed without it; now lives in the deferred-preprocessing-items Future entry.
- Verbatim-activities epic closed 2026-07-27 on `epic/verbatim-activities`: 403 unit + 111 library + 10 e2e tests green, perf harness green, prod-clean gate passing. Three unit tests that had been failing on `master` since Epic 12's log revamp were fixed first, in their own commit.
- Epic 12 (preprocessing improvements) closed 2026-05-26 on `epic/preprocessing-improvements`. Three improvements (yaml ergonomics + `defaultVisible`→`hidden` rename, configurable `ignore:`, `--name` in demo) plus a build-log format revamp shipped. Remaining items from the original plan (chronological sort, `main(argv)` refactor, Gap 8/12, sun-angle bucketing) moved to a deferred Future entry — they need more thinking and will likely be picked up as parts of other epics. Same-date flight grouping is subsumed by the open `epic/flight-day-rework` sub-branch, also moved to a Future entry.

## Key Deviations from Spec
- Public API class is `NomadPath` (not `TravelMap` — spec name is outdated)
- `build:lib` not `build` (npm script name)

## Architecture
```
src/data/       TypeScript interfaces (Model)
src/core/       DataLoader, MapEngine, LayerManager (Controller)
src/ui/         HTML overlay components (View) — Epic 4
src/styling/    ColorRamps, SymbolLibrary (pure functions)
src/index.ts    Public API (NomadPath.create)
preprocessing/  Node.js GPX/KML → trip-data.geojson pipeline
demo/           index.html demo page (npx serve .)
test/           All browser-level tests and fixtures (see Testing Architecture below)
```

## Rendering Architecture
- Per-segment: each track → 2-point LineString features with all attributes embedded
- Antimeridian: segments with |dLon| > 180 split at ±180° in `buildSegmentFeatures`
- Day rainbow: `interpolate-hcl` with stops at 1/3 (green) and 2/3 (cyan) — forces forward 270° arc
- Day keys: local calendar date for every track, or the slugified filename stem when the source has no timestamps. No kind of track gets a key of its own.
- Transport mode: verbatim source activity string. No registry — `assignTransportModeColours` hands out `TRANSPORT_MODE_PALETTE` slots in sorted mode order, computed in `addLayers` from ALL tracks (not the visible ones, so toggling never repaints).

## Group / Visibility System
Named immediate subfolders define track groups. Optional `nomadpath.yaml` at input root (only list folders that need a non-default setting):
```yaml
groups:
  flights-2025:
    hidden: true
```
Generate template: `npm run build:data -- -i <dir> --init`

## Dynamic Attribute Ranges
On visibility toggle, recompute elevation/speed min/max from visible tracks only.
`AttributeLegend.updateRanges(visibleIds)` calls `computeVisibleRanges()`, updates label, calls `ctx.layers.updateRanges()` to sync MapLibre paint property.
CRITICAL: `AttributeLegend` constructor must call `ctx.layers.updateRanges(this._ranges)` immediately after computing ranges — otherwise `LayerManager._ranges` stays at static merged-metadata until first toggle.

## Two-Layer Observable State (testing lesson)
Range LABEL and map PAINT PROPERTY are separate state. Tests that only check the legend label pass even when map colours are wrong. Always test BOTH:
- Label: text content of `.np-attr-range`
- Layer ranges: `(window as any).nomadMap._layers._ranges?.speed?.min` (TypeScript private = JS runtime public)

## State-sync architecture
Library has NO internal sync system between `LayerManager` and UI components. Cross-component updates are wired by hand: `TrackLegend.onVisibilityChange` callback → `attrLegend.updateRanges()` → `LayerManager.updateRanges()`; `setBasemap` restoration manually replays each surface (`src/index.ts:189-213`). `LayerManager` mutators emit no events; `UIContext` is a struct of references with no notification channel.

Consequences:
- New code paths that mutate `_visibleIds` / `_ranges` / `_colourAttribute` / `_visiblePOICategories` must remember to invoke every dependent UI component. Forgetting one produces silent UI staleness — this is the bug class behind several earlier fixes.
- Broad, low-maintenance state-sync test coverage is not feasible over a manual-callback architecture. Any test design either enumerates per-action expectations (high churn) or asserts mere internal consistency (misses the bug class).

**Possible fix considered for Epic 13** — see `~/.claude/plans/epic13-e2e-rename-thinning.md` (and the superseded Epic 8 plan it references for full implementation details). Until then, hand-written integration tests in `test/integration/legends.spec.ts` are the pragmatic floor for state-sync coverage. Do NOT invest in a generic state-sync test framework that assumes the manual-callback design is permanent; it may not survive Epic 13.

## Testing Architecture

Three test categories in place; a watcher harness is pending a future epic (sequenced in front of the next preprocessing/watcher epic).

**`npm run test:unit`** (`preprocessing/lib/*.test.js`, `src/core/*.test.ts`): Pure logic, no DOM/map/server. Vitest.

**`npm run test:library`** (`test/integration/`): JS library in a browser with a pipeline-generated fixture. Tests visibility, filters, paint properties, basemap restore, attribute ranges, DOM sync, stress/stability. Playwright + Chromium.

**`npm run test:e2e`** (`test/e2e/`): Raw input files → `build:data` → static server → browser → assertions. Tests the seam between pipeline output and library input. Playwright + Chromium.

**Watcher tests** (pending future epic): raw inputs → `npm run watch` → browser → file mutations → rebuild → reload → assertions. Will test the file lifecycle, concurrency, and the load-bearing invariant *preprocessing output is library-compatible or absent — never partial, never stale*. Sequenced in front of whichever future epic next touches the watcher surface.

### Test directory structure
```
test/
  fixtures/
    map/              — raw GPX/KML/yaml for fixture generation (library + e2e)
  integration/        — test:library Playwright tests + test.html + dist/ + fixture.geojson
  e2e/                — test:e2e Playwright tests
```

### Fixture strategy
Fixtures are realistic and adversarial — real GPX/KML structure, realistic point counts, real extension formats, real edge cases. `build:data -i test/fixtures/map -o test/integration/fixture.geojson` generates the fixture from pipeline output. Test constants are derived from pipeline output, never guessed.

### Console error detection
All browser-level tests use a shared Playwright fixture that listens for `page.on('pageerror')` and `console.error`, collecting errors and failing the test with the actual message. Prevents silent hangs — tests fail fast with "Uncaught TypeError: ..." not "Timeout of 30000ms exceeded." MapLibre tile fetch 404s are filtered.

### Discovery process
Do NOT follow test checklists. Read the code, think about what can go wrong, write a test that asserts what SHOULD happen, fix what breaks, follow the threads. Failure mode categories (thinking framework, not checklist): state integrity, seam correctness, stress/stability, graceful degradation, cleanup, file lifecycle, concurrency, reset behaviour.

### Fixture design principles
Fixtures must use NON-OVERLAPPING attribute ranges per track so any hidden-track leakage is detectable by exact value. Test constants (track IDs, speed labels) are derived from pipeline output after generation.

## Toolchain Gotchas
- **ESLint**: v8.57, legacy `.eslintrc.json` format. `eslint-plugin-prefer-arrow-functions` removed (ESLint 9+ only)
- **Vitest**: v2, `passWithNoTests: true`
- **suncalc**: CJS module — `import suncalc from 'suncalc'; const { getPosition, getTimes } = suncalc;`
- **tsconfig split**: `tsconfig.json` (IDE), `tsconfig.rollup.json` (Rollup), `tsconfig.node.json` (preprocessing)
- **Playwright browsers**: binaries in `~/.cache/ms-playwright/` (global/shared, not in node_modules). First-time setup: `npm run test:library:install`. `clean` script only removes `dist/`.
- **MapLibre 4.7.1**: does NOT emit `style.load` after `setStyle()`. Use `styledata` event + check for source absence + try/catch on `addLayers`. `isStyleLoaded()` also unreliable (depends on tile loading). See `src/index.ts setBasemap()`.
- **MapLibre GeoJSON + symbol layers**: Adding a symbol layer to the same source as a circle layer gates circle tile delivery on glyph loading. Always use a SEPARATE source for label/symbol layers.
- **Playwright headless**: `idle` event never fires with OSM basemap (tile fetches stay pending). `querySourceFeatures` unreliable; use `source.serialize().data.features` for data checks. Use `waitForFunction` polling `queryRenderedFeatures` for render checks. `isMoving()` is reliable; `isStyleLoaded()` is not.
- **serve.json trailingSlash**: `serve.json` has `trailingSlash: true` (needed for demo routing). Integration tests use `serve ./test/integration` (scoped, not `serve .`) so this no longer affects tests. `test/integration/test.html` uses absolute paths (`/dist/nomad-path.js`, `/fixture.geojson`) which resolve correctly from the `test/integration/` root.
- **Integration test helpers**: shared `test/integration/helpers.ts` exports `TEST_PAGE = '/test.html'` and `gotoMap()`. `gotoMap` checks `response.status() === 200` immediately (fails fast on wrong path) then waits up to 1s for `nomadMapReady`. `playwright.config.ts` imports nothing from helpers — `webServer.url` is just `BASE_URL` (server-up check only).
- **Locator ambiguity**: `.np-day-group .np-track-row__checkbox` matches BOTH the group-level checkbox (in `.np-day-header`) AND track-row checkboxes. Always use `.np-track-row .np-track-row__checkbox` for track-level only.

## npm Scripts
See [docs/developer.md](docs/developer.md) for full descriptions.
Scripts: `build:lib` / `build:data` / `build:demo` / `demo` / `watch` / `git:enable` / `typecheck` / `lint` / `lint:fix` / `format` / `test:unit` / `test:coverage` / `test:unit:watch` / `test:library` / `test:e2e` / `test:perf` / `test:all` / `test:all:browsers` / `test:library:debug` / `test:e2e:debug` / `test:library:install` / `clean`
`test:perf` (profiling epic): builds the profiling bundle + perf fixture, runs `harness/perf/perf.spec.ts` (UI-driven; asserts the profiling measures fire + prints durations). NOT part of `test:all`. Prod-cleanliness gate: `npm run build:lib && bash scripts/check-prod-clean.sh`.
Private (composition only): `_copy:demo` / `_copy:library` / `_build:library`
Pre-commit hook: lint-staged → typecheck → test:coverage (fails if thresholds drop).
Dev process: `test:unit` or `test:library` during development. `test:all` before merge/end of epic. `test:all:browsers` before major milestones.

## Real Data
- `/home/dan/Documents/holidays/` — DO NOT COPY OR COMMIT
- 5 trips: 2022 Europe, 2024 NZ Auckland, 2024 Vanuatu, 2025 Fiji, 2025 Hawaii
- FlightAware KML: `gx:Track` format (parsed for timestamps; the "FlightAware" document name carries no meaning)
- OsmAnd activities, used verbatim and case-sensitively — 13 distinct strings across the 5 trips: Driving, car, Walking, walking, Passenger, Public transport, Hiking, Zipline, motorboat, Snorkel, all_terrain_vehicle, Horseback, aviation

## Release Process
Tag-then-bump. See [docs/developer.md](docs/developer.md#release-process) for the full commands.

## Commit Style
- No `Co-Authored-By` trailers
See [docs/developer.md](docs/developer.md#commit-style) for full guidelines.
