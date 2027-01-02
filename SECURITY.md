# Security Policy

## Supported versions

| Component | Supported |
|-----------|-----------|
| `mcp-server-panchangam` on PyPI | latest release only |
| Published calendar feeds (`astrochaganti.com`) | always current (regenerated monthly) |

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Instead, email **cvk.atreya@gmail.com** with:

- A description of the issue and where it lives (PyPI package, MCP server tools, feed generation workflow, or the landing page)
- Steps to reproduce
- Impact as you understand it

You will get an acknowledgement within 72 hours. Once a fix ships, the issue can be disclosed publicly — credit is gladly given unless you prefer otherwise.

## Scope notes

- The current project release is licensed under AGPL-3.0-or-later. The public
  repository is the corresponding-source location for the site and MCP
  package; dependency notices are preserved in `THIRD_PARTY_NOTICES.md`.
  Reports that a deployed calculation advertises an unavailable, private, or
  mismatched source revision are in scope.

- The published feeds and landing page are static files on GitHub Pages. The
  landing page can hold optional guest-profile data in the browser's
  origin-scoped `localStorage`. A calculated profile can contain a display name,
  exact birth date/time, selected place and coordinates, IANA timezone,
  Nakshatra, Padam, Janma Rashi, Lagna, D1 graha positions, and calculation
  provenance. This is sensitive user data even though it is not persisted by
  an application database.
- Birth-profile calculation, place search and Muhurtam chart screening run inside
  the page on every public hostname. They download only this site's own
  calculation library and place list. Birth details, place search text, candidate
  times and profile names must not leave the browser. Any public-page request
  that carries them is in scope.
- `VITE_BIRTH_PROFILE_API_ENABLED` and `VITE_ELECTION_CHART_API_ENABLED` must each
  be the exact string `true` in a public build, or that journey stays disabled.
  Loopback development pages may call a gateway on `127.0.0.1:3000` instead.
- A browser can keep at most four guest profiles. People using the same browser
  profile on the same site origin can see, edit, delete, or clear them. Profiles
  do not follow the guest to another browser, device, domain, protocol, or port.
  Clearing site data removes them, private-browsing storage may disappear when
  the private session ends, and there is no account, cloud sync, or recovery.
- The documentation shell does not load third-party scripts, stylesheets, or
  font files. The main page loads one third-party script, Google Analytics, and
  only after the visitor allows it. It is never loaded for a visitor who
  declines or has not answered. Once loaded, the script runs in the same page as
  saved profiles, so the boundary depends on what this site sends: fixed page
  and event names only. Sending is switched off while Profiles is open, and
  Google's automatic form and outbound-link tracking must stay off.
  Profile names, birth details, profile IDs, and stored selections must never be sent to
  Google Analytics, GoatCounter or any other analytics service. Built-in share text also omits
  profile names. Consultation links carry birth details to WhatsApp only when the
  visitor ticks the box beside the birth-chart link, and never the profile name.
  Reports of profile content leaving either boundary are in scope.
- The MCP server runs locally on the user's machine and makes no network calls at runtime; its inputs are date/city strings validated at the tool layer. Input-validation bypasses there are still welcome reports.

## Past findings

**2024-06-14 — DOM XSS in static landing page (fixed)**

The landing page renders UI dynamically via client-side JS. User-controlled inputs
(birth star profile names, dates) were being concatenated into template literals and
assigned directly to `innerHTML`, enabling Self-XSS even though there is no
server-side persistence or query-parameter reflection.

Fix: a generic `htmlEsc()` helper (renamed from the narrower `muEsc`) is now applied
to all user-controlled values before DOM insertion. Ensure any future client-side
templating follows the same pattern — never concatenate untrusted input into
`innerHTML` without escaping.
