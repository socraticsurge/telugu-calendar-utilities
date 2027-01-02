# Architecture

The current maintenance repair is documented in
[ADR 0003: calculation boundaries](docs/decisions/0003-calculation-boundaries.md).
MCP search now delegates to a transport-independent personal-layer service;
shared browser tables are generated, and versioned day data has an opt-in browser pilot.

MCP daily tools share one request/calculation/error boundary in `mcp/tools.py`.
Their computed-day projections live in `mcp/calendar_response.py`, which never
calls an engine; calculation ownership and runtime location are unchanged.
See the [MCP cleanup evidence](docs/tracking/2026-09-16-mcp-code-health.md).

Muhurta's personal-layer public API now coordinates three internal owners:
`muhurta_eligibility.py` owns admission policies, `muhurta_slot_scoring.py` composes
score contributions, and `muhurta_explanations.py` assembles cautions and notes.
Day/night orchestration and public ranking remain in `muhurta.py`; atomic scorers
remain in `slot_scorers.py`. Dependencies point inward, never back to MCP or UI.
This does not move computation between browser and backend or change engine rules.
See the [Muhurta cleanup evidence](docs/tracking/2026-09-16-muhurta-code-health.md).

How the project is layered and where each module sits. This is the
mental model for "where should I add X?" and for understanding the
engine-core refactor designed but parked in [improvement-plan Phase 6](docs/tracking/improvement-plan.md).

> **Status note (updated 2026-08-27):** the engines remain **frozen core** —
> per [`AGENTS.md`](AGENTS.md), changes need explicit owner approval (the one
> routine exception: appending a festival row to the rule tables in `base.py`
> with a DP-verified test). Additive features live in new modules that consume
> engine output. The `EngineCore` unification refactor described below is
> **designed but parked** (improvement-plan "Phase 6"); it would revisit the
> frozen-core constraint only when a real driver appears — a new engine variant,
> or a bug that traces to the engine-inheritance duplication.

## The layer cake

This diagram is a placement model, not a literal acyclic import graph. The
current engines aggregate additive fields into `PanchangamDay`, so
`engines/base.py` imports derived modules for Ghati, Karana windows, Panchaka,
special Yogas and other classifications. Derived calendar modules also import
Julian-Day/sunrise helpers from `engines/utils.py`. The reproducible actual
import graph, consumer map and current boundary decision are in
[ADR 0002](docs/decisions/0002-computation-layer-organization.md).

```text
┌──────────────────────────────────────────────────────────────────┐
│ Consumers (no internal coupling — they read PanchangamDay /       │
│            SlotFacts / name-tables only)                          │
│                                                                   │
│   ├── telugu_panchangam/personal/                                 │
│   │   • tarabalam.py    chandrabalam.py   lagna_position.py       │
│   │   • lagna_hora.py   muhurta.py        nitya_yoga.py           │
│   │   • tithi_class.py                                            │
│   ├── telugu_panchangam/gochara/                                  │
│   │   • positions.py    rules.py                                  │
│   ├── telugu_panchangam/generators/ics.py    ← subscriber feeds   │
│   ├── telugu_panchangam/mcp/                  ← MCP server tools  │
│   │   • server.py       tools.py                                  │
│   └── scripts/                                ← build & feed gen  │
│       • build_landing_page.py                                     │
│       • build_gochara_json.py                                     │
│       • build_lagna_json.py                                       │
└──────────────────────────────────────────────────────────────────┘
                                ▲
                                │ public API:
                                │   • engine.calculate(date, location) → PanchangamDay
                                │   • engine.calculate_bulk(start, count, location) → list[PanchangamDay]
                                │   • engine.facts_at(instant, location) → SlotFacts
                                │   • RASHI_NAMES, NAKSHATRA_NAMES, VAARAM_NAMES, ...
                                │
┌──────────────────────────────────────────────────────────────────┐
│ Engines — three calculation systems with a shared base            │
│                                                                   │
│   telugu_panchangam/engines/                                      │
│   ├── base.py                                                     │
│   │   PanchangamEngine (ABC) — calculate(), facts_at(),           │
│   │   name tables, festival rules, helpers                        │
│   ├── drik.py        DrikGanitaEngine                             │
│   │   Swiss Ephemeris + Lahiri ayanamsa.                          │
│   │   Independent implementation; subclasses PanchangamEngine.    │
│   ├── surya_siddhanta.py   SuryaSiddhantaEngine                   │
│   │   Mean-motion algorithms from the classical SS text.          │
│   │   Subclasses PanchangamEngine.                                │
│   └── vakya.py       VakyaEngine                                  │
│       Surya Siddhanta + Vakya correction tables.                  │
│       Subclasses SuryaSiddhantaEngine (thin override of           │
│       Moon-touching methods only).                                │
└──────────────────────────────────────────────────────────────────┘
                                ▲
                                │
┌──────────────────────────────────────────────────────────────────┐
│ Utilities — pure functions, shared by every engine                │
│                                                                   │
│   telugu_panchangam/engines/utils.py                              │
│     datetime_to_jd, jd_to_utc, get_sunrise, get_sunset,           │
│     local_midnight_jd, sidereal longitude helpers (cached)        │
└──────────────────────────────────────────────────────────────────┘
                                ▲
                                │
┌──────────────────────────────────────────────────────────────────┐
│ Domain models                                                     │
│                                                                   │
│   telugu_panchangam/models/                                       │
│     PanchangamDay, SlotFacts, AngaSpan, FestivalEntry, ...        │
└──────────────────────────────────────────────────────────────────┘
```

## Engine asymmetry (the case for Phase 6 unification)

The three engines today are **not symmetric**:

- **Drik** subclasses `PanchangamEngine` directly. Independent
  implementation of every anga.
- **Surya Siddhanta** subclasses `PanchangamEngine` directly.
  Independent implementation of every anga.
- **Vakya** subclasses `SuryaSiddhantaEngine` and **only overrides the
  Moon-touching methods**: `_tithi_index_at`, `_tithi_span`,
  `_nakshatra_span`, `_yoga_span`, `_karana_spans`, `_special_flags`,
  `_maasam`, `_moon_longitude_func`.

The asymmetry creates two real correctness risks:

1. A fix to a shared helper in `SuryaSiddhantaEngine` will silently
   change Vakya. A fix to the same helper in `DrikGanitaEngine` will
   not. There's no warning when these drift.
2. `_special_flags` is triplicated. Drik checks **3** sankranti points
   (sunrise, sunset, prev/next-day boundary); SS checks **2**. We don't
   currently know which is "right" against Drik Panchang — that's
   answered during Phase 6.

The (parked) Phase 6 `EngineCore` refactor *would* collapse all three
engines into a single core class consuming `(sun_long_fn, moon_long_fn,
ayanamsa_fn)` that produces every span, leaving each engine thin — just the
three longitude functions plus any system-specific overrides. Until a real
driver reactivates it, the refactor stays parked and the engines stay frozen.

## The engine API contract

Consumers reach engine instances through three behavioral entry points:

```python
from telugu_panchangam.engines.drik import DrikGanitaEngine
engine = DrikGanitaEngine()

day = engine.calculate(date, location)           # PanchangamDay
days = engine.calculate_bulk(start, count, location)  # list[PanchangamDay]
slot = engine.facts_at(instant, location)         # SlotFacts at a datetime
```

`location` is a `Location` object, not a city-name string; `instant` is a
`datetime`. `facts_at` also accepts the optional Panchangam-day `vaaram`.

There is no package-root engine façade today: `engines/__init__.py` is empty,
and current consumers import concrete engine modules. ADR 0002 records that as
a boundary to clarify only when a real public-library or new-engine driver
appears; it is not silently changed in maintenance work.

Constant tables that consumers import directly live in
`panchangam_names.py`:
`RASHI_NAMES`, `NAKSHATRA_NAMES`, `VAARAM_NAMES`, `TITHI_NAMES`,
`MAASAM_NAMES`, `SAMVATSARA_NAMES`, `YOGA_NAMES`,
`GANDA_MOOLA_NAKSHATRAS`, and the JD helpers from `utils.py`
(`datetime_to_jd`, `jd_to_utc`, `get_sunrise`, `local_midnight_jd`).

Anything below this contract is engine-private. The MCP tools and
the generators only consume these. New consumer modules (per the
Phase 8 features) should also consume only these.

## Distribution surfaces

The project ships in three places. They're built from the same
engine output but render to different audiences.

| Surface | Form | Built by |
|---|---|---|
| `panchangam.astrochaganti.com` (landing page) | static HTML + JS, served by GitHub Pages | Vite + TypeScript build from root `index.html` + `src/` (Phase 3 migration); deployed by `.github/workflows/deploy-landing.yml` |
| `webcal://` subscriber feeds (23 cities × 3 systems) | static `.ics` files in `public/feeds/` | `python -m telugu_panchangam.generate` (monthly, via `.github/workflows/generate.yml`) |
| `mcp-server-panchangam` on PyPI | Python package, stdio MCP server | `pyproject.toml` + `telugu_panchangam/mcp/`; published by `.github/workflows/publish.yml` on tag push |

The MCP registry (`io.github.socraticsurge/panchangam`) reads
`server.json` independently. The Phase 1 version-sync test
(`tests/test_version_sync.py`) keeps `pyproject.toml`, `server.json`,
and the tagged release in lockstep; the publish workflow
re-enforces this at release time.

## Test architecture

### Browser chart calculation boundary

Browser journeys call the existing `birth-profile-api.ts` and
`election-chart-api.ts` facades; those import endpoint parsers and shared
request primitives from `src/lib/remote-api/`.
`src/lib/calculation-transport.ts` decides who answers: `src/lib/browser-chart/`
on public pages, or a local gateway on loopback pages.
Chart invariants belong to `src/lib/chart-contracts.ts`, which persistence
and both parsers consume without importing a network client.
Civil-time conversion belongs to `src/lib/local-chart-time.ts`.

```text
Profiles / Muhurta -> API facades -> transport -> browser-chart (public pages)
                           |                  \-> local gateway (loopback)
                     response parsers -> chart contracts <- persistence
Profiles validation -> local civil-time conversion
```

Public exports, payloads, activation, trusted hosts, timeouts, error identities,
and intentionally different cancellation policies remain compatible.
No storage migration, deployment topology change, or frozen-engine change is
part of this boundary refactor.

Python, browser and frontend contract tests pin behaviour; current totals
come from the verifier and CI reports rather than a hand-maintained count.
Three philosophies are in use:

- **Golden-output**: most engine tests verify against pre-computed
  values cross-checked with [drikpanchang.com](https://drikpanchang.com).
  See `tests/test_drik_engine.py`, `tests/test_festivals.py`.
- **Property-style**: structural invariants — "every tithi has a
  start and end", "all nakshatras visited exactly once in 27 days".
- **Boundary**: parametrised drift guards. `tests/test_deploy_drift.py`
  catches asset references that don't reach gh-pages.
  `tests/test_version_sync.py` catches manifest drift.

The forward-year fixture currently covers 2027–2028. Its ledger records one
independently checked Drik Panchang cell and 29 engine-pinned cells, so the
suite must not describe the whole fixture as externally verified. Extending
independent checks and coverage through 2030 remains evidence work, not a
prerequisite for the parked `EngineCore` refactor.

## Where to add new things

| If you're adding... | Put it in... | Why |
|---|---|---|
| A new festival rule | `engines/base.py:_festivals()` + a test in `tests/test_festivals.py` with a DP-verified date | The dispatcher is the canonical place; expand the deciding-moment vocabulary (Phase 6) if the new rule needs a moment not yet supported |
| A new per-user calculation (e.g. compatibility) | `telugu_panchangam/personal/<feature>.py` | Personal layer is intended for this — consume `PanchangamDay` / name tables only |
| A new MCP tool | `telugu_panchangam/mcp/tools.py` (logic) + `mcp/server.py` (signature) | Both need to stay in sync; the audit caught a drift case in Phase 7 |
| A new ICS feed shape | `telugu_panchangam/generators/<name>.py` | The existing `ics.py` is the dense daily; new shapes (weekly digest, Ekadashi-only) belong as siblings |
| A new city | `telugu_panchangam/cities.py` + `src/data/cities.ts` + parity tests | Verify timezone, lat/long, and at least one DP cross-check |
| A landing-page change | Root `index.html` + the relevant `src/` module (Vite) | Anything visible needs screenshots, live browser verification and owner sign-off per the UI review rule |

## See also

- [`AGENTS.md`](AGENTS.md) — working agreement (test discipline, commit identity, etc.)
- [ADR 0002](docs/decisions/0002-computation-layer-organization.md) — measured
  coupling, duplication, change-risk findings and refactor triggers
- [`MAINTENANCE_RUNBOOK.md`](MAINTENANCE_RUNBOOK.md) — release flow, monthly crons, adding a city, dealing with CVEs
- [`docs/tracking/improvement-plan.md`](docs/tracking/improvement-plan.md) — phased roadmap
- [`CHANGELOG.md`](CHANGELOG.md) — what shipped when
