# Guest birth profiles and the D1 Rashi chart

This page explains the birth-details calculation used by guest Profiles. It is
for people checking what leaves the browser, how Nakshatra and the chart are
derived, and what “verified” does and does not mean.

> **Current assurance:** documented, traceable, and reproduced through a second
> formula path. Public pages calculate in the visitor's browser with the Swiss
> Ephemeris compiled to WebAssembly. The browser result is pinned to recorded
> responses of the earlier DashaFlow service and to the three fixture cells.
> Neither is an independent published-chart comparison, because every path uses
> Swiss Ephemeris.

> **Activation state:** the production build sets
> `VITE_BIRTH_PROFILE_API_ENABLED=true`, where `true` is the exact,
> case-sensitive value. Loopback development remains enabled by default; every
> other public value fails closed. When inactive, Profiles defaults to manual
> entry and keeps existing calculated profiles viewable without permitting
> recalculation or editing.

## Meaning

A birth profile turns an exact local date, time, and selected birthplace into:

- Janma Nakshatra and Padam;
- Janma Rashi;
- Lagna and its degree within the Rashi;
- the sidereal Rashi and Whole Sign house of Surya, Chandra, Kuja, Budha, Guru,
  Shukra, Shani, mean Rahu, and Ketu; and
- a South Indian D1 Rashi chart.

The profile reuses Nakshatra and Padam in Muhurtam and Daily Horoscope. The D1
chart is a positional reference only. This contract does not return Dasha,
Yoga, compatibility, predictions, or interpretive claims from DashaFlow.

## Inputs and privacy boundary

| Input | Where it goes | Why |
|---|---|---|
| Profile name | Browser storage only | A local label for recognizing the person; it is never part of a calculation. |
| Place search text | Stays in the page | Matched against this site's own place list; returns at most five selectable places. |
| Selected latitude, longitude, and IANA timezone | Stays in the page | Resolves the birth instant and location-dependent ascendant. |
| Local date and exact local time | Stays in the page | Resolves the UTC instant used by the ephemeris. |
| Calculated result and original inputs | Origin-scoped browser `localStorage`, after **Save** | Reuses the profile without an account or repeated calculation. |

On a public page, **Find place** and **Calculate details** download static files
from this site the first time they are used: the place list (about 1 MB
compressed) and the calculation library (about 280 KB compressed). Those
requests carry no birth details. Google Analytics loads only after the
visitor allows it, is switched off while Profiles is open, and receives no
profile or birth details. Built-in share text omits the saved profile name. There is no cloud sync or recovery.

```mermaid
flowchart LR
  UI["Panchangam static UI"] -->|"place text"| PLACE["GeoNames place list<br/>(static file)"]
  PLACE -->|"coordinates, timezone"| UI
  UI -->|"date, time, coordinates, timezone"| CALC["Swiss Ephemeris<br/>(WebAssembly in the page)"]
  CALC --> CHECK["contract validation"]
  CHECK --> UI
  UI --> STORE["browser profile storage"]
```

The browser calculation answers the same version `1.0` contract as the DashaFlow
gateway, so one set of parsers validates both. `src/lib/calculation-transport.ts`
chooses between them: every public hostname calculates in the page, and loopback
pages call a gateway on `127.0.0.1:3000`, which the browser smoke tests replace
with fixed charts. A public page never calls the gateway. A disabled browser
adapter throws a typed `disabled` error before any download or calculation.

## Local storage transaction

Calculated profiles use a three-key browser transaction: the legacy-compatible
base profile array, a revision-bound birth-data envelope, and a commit marker.
The marker is written last and records both the revision and the exact base
payload. A reader attaches birth data only when all three values agree; base or
envelope events observed before the marker therefore load fail-closed without
attaching a mismatched chart.

If any write fails, the store does not automatically delete or roll back keys:
multi-key `localStorage` has no atomic fence that could prevent such cleanup
from overwriting a newer tab. Existing companion bytes remain untouched until
their own write step; an absent or mismatching marker keeps every partial new
base or envelope detached.

When the base key is absent, confirmed recovery is offered only when every
present companion exactly matches the store's current recognized format; when
both companions are present, their revision and base relationships must also
agree. This is conservative format recognition, not proof of which code wrote
the bytes. Unrecognized or future-format bytes remain read-only. A base-present
torn transaction can be replaced only by an explicit user reset or later
successful save. The failure points, cross-tab boundary, and orphan rules are
pinned in
[`src/__tests__/guest-profile-store.test.ts`](https://github.com/socraticsurge/telugu-calendar-utilities/blob/master/src/__tests__/guest-profile-store.test.ts).

## Calculation process

### Response and saved-record validation

The browser accepts contract version `1.0`, engine name `DashaFlow`, a
non-empty engine version, and `Lahiri` ayanamsha. The name identifies the
contract; saved profiles depend on it. The version identifies what ran: the
in-page calculation reports `browser-1 (swisseph-wasm 1.1.0)`.

The browser also requires the canonical
Rashi and Nakshatra spellings and exactly this ordered nine-graha tuple:

```text
Surya, Chandra, Kuja, Budha, Guru, Shukra, Shani, Rahu, Ketu
```

The fields are also checked against each other rather than trusted as
independent labels. The reported Nakshatra and Padam must derive the reported
Janma Rashi, and Chandra's Rashi must equal that Janma Rashi. Because the
service projects Chandra's degree within its Rashi to two decimals, the browser
treats that displayed degree as a closed ±0.005° interval, clipped to the
Rashi. The reported Nakshatra-Padam cell is accepted only when at least one
longitude in that interval belongs to the cell. This admits an honestly rounded
boundary value without allowing an incompatible Moon position.

Each graha's reported house must also equal the Whole Sign house derived from
the reported Lagna and graha Rashi. Surya and Chandra must be direct; Rahu and
Ketu must be retrograde; and the rounded Rahu/Ketu positions must remain
opposite within the maximum 0.01° separation error introduced by rounding both
ends to two decimals.

The same canonical metadata, graha order, and cross-field relationships are
checked before a calculated extension read from `localStorage` is attached to
its base profile. Malformed, reordered, future-contract, or internally
inconsistent calculated data fails closed to the manual-profile view; it is
not silently presented as a verified D1 result.

### 1. Resolve the birth instant

The exact `YYYY-MM-DD` date and `HH:MM` time are interpreted as local civil time
in the selected IANA timezone. The calculation converts that value to UTC and then to
a Universal-Time Julian day:

```text
local civil date/time + IANA timezone
  -> timezone-aware local instant
  -> UTC instant
  -> Julian day UT
```

The IANA identifier matters because a numeric offset alone cannot represent
historical daylight-saving and government rule changes.

Before sending a calculation request, the browser resolves that same wall time
in the selected birthplace timezone. Its latest selectable date is the current
civil date there, not the computer's UTC or local date. A future instant, an
invalid timezone, or an ambiguous or nonexistent daylight-saving wall time is
rejected in the form instead of being silently assigned an offset.

### 2. Select the astronomical convention

The calculation explicitly selects Lahiri sidereal mode and uses:

```text
FLG_MOSEPH | FLG_SIDEREAL | FLG_SPEED
```

for the graha positions. The positions are geocentric; this contract does not
set the topocentric flag. Swiss Ephemeris documentation requires the sidereal
flag and an explicit sidereal mode for a chosen ayanamsha.

The calculation requests Moshier positions, which need no data files, and fails
if the library's return flags show anything else. The DashaFlow service also
returned Moshier positions. Every saved profile discloses the ephemeris used.

Technical reference: [Swiss Ephemeris Programmer's Documentation](https://www.astro.com/swisseph/swephprg.htm),
sections 3, 12, and 15.4.

### 3. Derive Nakshatra, Padam, and Janma Rashi

Let `M` be the normalized sidereal Moon longitude in `[0°, 360°)`.

```text
nakshatra_span = 360° / 27
pada_span       = 360° / 108

nakshatra_index = floor(M / nakshatra_span)
degree_in_star  = M - nakshatra_index * nakshatra_span
pada            = floor(degree_in_star / pada_span) + 1
janma_rashi     = floor(M / 30°)
```

Indices select the canonical 27-Nakshatra and 12-Rashi name tables.

### 4. Derive Lagna and Whole Sign houses

The ascendant is the first value in `ascmc` returned by:

```text
houses_ex(julian_day_ut, latitude, longitude, "W", sidereal_flags)
```

`W` is the Whole Sign house method. If `L` is the Lagna Rashi index and `P` is a
graha's Rashi index, the house number is:

```text
house = ((P - L) mod 12) + 1
```

The [Swiss house-function reference](https://www.astro.com/swisseph/swephprg.htm)
supports the UT, coordinate, sidereal-flag, and house-method API semantics. It
does not by itself establish a textual Jyotisha authority for choosing Lahiri
or Whole Sign houses; those are explicit product conventions.

### 5. Derive the nine displayed grahas

`calc_ut` supplies Surya, Chandra, Kuja, Budha, Guru, Shukra, Shani, and mean
Rahu. Ketu is placed exactly 180° from Rahu:

```text
ketu_longitude = (rahu_longitude + 180°) mod 360°
```

Surya and Chandra are always represented as direct. Rahu and Ketu are always
represented as retrograde. The other grahas are retrograde when their returned
longitudinal speed is negative. Degrees within a Rashi are rounded to two
decimal places for this contract.

## Reproduction fixture

The repository pins three synthetic cells across India, North America, and
Europe in [`tests/fixtures/birth_profile_reference.json`](../../tests/fixtures/birth_profile_reference.json).
For example:

| Input | Reproduced result |
|---|---|
| 1990-04-15 14:30, Hyderabad, `Asia/Kolkata` | Jyeshtha, Padam 4; Vrischika Janma Rashi; Simha Lagna 4.69°; Moshier |

`tests/test_birth_profile_reference.py` recomputes the narrow contract directly
with PySwissEph without importing DashaFlow. That protects the time conversion,
longitude partitions, Ketu rule, Whole Sign house rule, canonical names, and
two-decimal projection against drift.

`src/__tests__/browser-chart.test.ts` runs the in-page calculation on the same
cells. It also pins four birth charts and 24 Muhurtam charts recorded from the
DashaFlow service on 2027-01-02, and the Lagna values of five dated Drik Panchang
pages listed in [Muhurtam election-chart screening](54-muhurtam-election-chart-screening.md).

Run:

```bash
.venv/bin/python -m pytest tests/test_birth_profile_reference.py -q
npm test
```

This is **reproduction checked**, not independently source-compared. A future
comparison must name the external chart, its exact input cell, ayanamsha, node,
house, ephemeris, and timezone conventions rather than comparing labels alone.

## Known limitations and release gates

1. **Swiss Ephemeris and PySwissEph licensing:** On 2026-09-04 the owner chose
   the AGPL-compatible public-source path for this calculation stack. The
   current TCU/MCP release is AGPL-3.0-or-later, retains the PySwissEph and
   Swiss Ephemeris notices, and offers corresponding source from the public
   repository. DashaFlow and Astro publish their exact deployed source
   revisions under the same compatible posture. This implements the
   conservative whole-project boundary
   stated by [Astrodienst's licensing page](https://www.astro.com/swisseph/swisseph.htm)
   and the network-source opportunity described by
   [GNU AGPL section 13](https://www.gnu.org/licenses/agpl-3.0.html#section13).
   The decision, existing-distribution audit, implementation, and wrapper path
   remain recorded in
   [#231](https://github.com/socraticsurge/telugu-calendar-utilities/issues/231)
   with required children
   [#444](https://github.com/socraticsurge/telugu-calendar-utilities/issues/444),
   [#445](https://github.com/socraticsurge/telugu-calendar-utilities/issues/445),
   and [#449](https://github.com/socraticsurge/telugu-calendar-utilities/issues/449).
2. **Actual ephemeris:** the in-page calculation uses `Moshier` positions. The
   product must not promise Swiss data-file output.
3. **DST ambiguity:** the page validates the complete local civil time first and
   rejects repeated or skipped wall times instead of choosing a side. Guests with
   one of these unusual recorded times must use manual profile entry until an
   explicit first/second-occurrence choice is supported.
4. **Historical timezones:** the IANA database itself warns that many pre-1970
   records represent only part of a region and are not authoritative everywhere.
   See [IANA timezone theory and limitations](https://www.iana.org/time-zones/theory).
5. **Place list coverage:** `src/data/birth-places.txt` holds Indian places from
   the GeoNames 500-person list, every populated place GeoNames records in Andhra
   Pradesh and Telangana, and other cities of at least 15,000 people. Search shows
   at most five matches, so a common village name needs its district, for example
   `Annavaram, Kakinada`. Smaller places elsewhere need a nearby town. Coordinates
   are rounded to three decimals. Rebuild the list with
   `tools/build_birth_places.py`. GeoNames data is licensed under CC BY 4.0 and
   credited beside each set of results.
6. **Birth-time sensitivity:** a small time difference can change Lagna near a
   boundary. The current calculated path accepts exact recorded time only. An
   unknown or approximate time must use manual entry; no precise Lagna is
   fabricated.
7. **Storage scope:** browser data is visible to anyone using the same browser
   profile and origin. Clearing site data, changing domain/port, or using another
   device loses access. There is no recovery.

## Implementation ownership and review triggers

| Layer | Owner | Tests |
|---|---|---|
| Browser API validation | `src/lib/birth-profile-api.ts` | `src/__tests__/birth-profile-api.test.ts` |
| In-page calculation and place search | `src/lib/browser-chart/`, `src/lib/calculation-transport.ts` | `src/__tests__/browser-chart.test.ts`, browser smoke tests |
| Public/local activation policy | `src/lib/remote-calculation-activation.ts` | `src/__tests__/remote-calculation-activation.test.ts` |
| Commit-bound fail-closed local storage | `src/lib/guest-profile-store.ts` | `src/__tests__/guest-profile-store.test.ts` |
| Profile form, review, and D1 chart | `src/panels/profiles.ts` | `src/__tests__/profiles-panel.test.ts`, browser smoke tests |

Review this page when any contract version, swisseph-wasm/PySwissEph version,
ayanamsha, node choice, house method, timezone package/data, place provider,
rounding rule, storage schema, actual ephemeris, or privacy boundary changes.
