#!/usr/bin/env python3
"""Generate a deterministic, full-Panchangam daily brief for blog authoring.

Consumes existing public calculation modules without owning new jyotisha rules.
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from telugu_panchangam.engines.drik import DrikGanitaEngine  # noqa: E402
from tools.blog_brief_context import (  # noqa: E402
    compare_systems_for_city,
    planetary_sky,
    three_day_arc,
    tirumala_cues,
)
from tools.blog_brief_sections import (  # noqa: E402
    IST_NAME,
    K_ASSESSMENTS,
    K_FESTIVALS,
    K_IS_EKADASHI,
    K_MAASAM,
    K_METADATA,
    K_NAKSHATRA,
    K_PAKSHAM,
    K_PANCHA_ANGA,
    K_SAMVATSARA,
    K_SOLAR_SIGN,
    K_START,
    K_SUNRISE,
    K_TITHI,
    K_VAARAM,
    TIME_FMT,
    city_by_name,
    fmt_dt,
    fmt_hm,
    full_city_panchangam,
    serialize_window,
    tz_label,
)

_IST_ZONE = ZoneInfo(IST_NAME)
_UTF8 = 'utf-8'
_DATE_FMT = '%Y-%m-%d'
_SHORT_DAY_FMT = '%b %d'
_DEFAULT_POSTS_DIR = ROOT / 'src' / 'blog' / 'posts'
_DEFAULT_SCHEDULED_DIR = ROOT / 'src' / 'blog' / 'scheduled'
_CITY_HYDERABAD = 'Hyderabad'
_CITY_TIRUPATI = 'Tirupati'
_K_TIRUMALA_CUES = 'tirumala_cues'

BLOG_CITY_NAMES: tuple[str, ...] = (
    _CITY_HYDERABAD,
    _CITY_TIRUPATI,
    'Vijayawada',
    'Visakhapatnam',
    'Bengaluru',
    'Chennai',
    'Dubai',
    'London',
    'Sydney',
    'New York',
    'Dallas',
    'San Jose',
)


@dataclass(frozen=True)
class _DiasporaCityContext:
    engine: DrikGanitaEngine
    target_date: date
    india_tithi: str


def resolve_target_date(
    date_arg: str | None = None,
    *,
    tomorrow: bool = False,
    now_ist: datetime | None = None,
) -> date:
    """Resolve the target blog date in Asia/Kolkata."""
    if date_arg:
        try:
            return datetime.strptime(date_arg, _DATE_FMT).date()
        except ValueError as exc:
            raise ValueError(
                f"Invalid date {date_arg!r}; expected YYYY-MM-DD."
            ) from exc
    current = (now_ist or datetime.now(_IST_ZONE)).astimezone(_IST_ZONE).date()
    return current + timedelta(days=1) if tomorrow else current


def _short_local_span(start: datetime, end: datetime, tz_name: str) -> str:
    zone = ZoneInfo(tz_name)
    s_loc = start.astimezone(zone)
    e_loc = end.astimezone(zone)
    return (
        f"{s_loc.strftime(_SHORT_DAY_FMT)} `{s_loc.strftime(TIME_FMT)}` → "
        f"{e_loc.strftime(_SHORT_DAY_FMT)} `{e_loc.strftime(TIME_FMT)}`"
    )


def _city_diaspora_item(
    name: str,
    ctx: _DiasporaCityContext,
) -> tuple[dict[str, Any], str, str | None]:
    loc = city_by_name(name)
    day = ctx.engine.calculate(ctx.target_date, loc, include_eclipse=False)
    tz_lbl = tz_label(day.sunrise, loc.timezone)
    sunrise_hm = fmt_hm(day.sunrise, loc.timezone)
    differs = day.tithi.name != ctx.india_tithi
    shift_note = (
        f'{name} ({tz_lbl}) has {day.tithi.name} at local sunrise '
        f'({sunrise_hm}), whereas India has {ctx.india_tithi}.'
        if differs
        else None
    )
    brahma = f'`{fmt_hm(day.brahma_muhurta.start, loc.timezone)}-{fmt_hm(day.brahma_muhurta.end, loc.timezone)}`'
    rahu = f'`{fmt_hm(day.rahu_kalam.start, loc.timezone)}-{fmt_hm(day.rahu_kalam.end, loc.timezone)}`'
    tithi_span = _short_local_span(day.tithi.start, day.tithi.end, loc.timezone)
    nak_span = _short_local_span(day.nakshatra.start, day.nakshatra.end, loc.timezone)
    table_row = (
        f'| **{name}** (`{tz_lbl}`) | `{sunrise_hm}` | '
        f'**{day.tithi.name}** ({tithi_span}) | **{day.nakshatra.name}** ({nak_span}) | '
        f'BM {brahma} · RK {rahu} |'
    )
    row = {
        'city': name,
        'timezone': loc.timezone,
        'tz_label': tz_lbl,
        K_SUNRISE: sunrise_hm,
        'sunset': fmt_hm(day.sunset, loc.timezone),
        'brahma_muhurta': serialize_window(day.brahma_muhurta, loc.timezone),
        'rahu_kalam': serialize_window(day.rahu_kalam, loc.timezone),
        K_TITHI: {
            'name': day.tithi.name,
            K_START: fmt_dt(day.tithi.start, loc.timezone),
            'end': fmt_dt(day.tithi.end, loc.timezone),
        },
        K_NAKSHATRA: {
            'name': day.nakshatra.name,
            K_START: fmt_dt(day.nakshatra.start, loc.timezone),
            'end': fmt_dt(day.nakshatra.end, loc.timezone),
        },
        K_FESTIVALS: list(day.festivals),
        K_IS_EKADASHI: day.is_ekadashi,
        'differs_from_india_tithi': differs,
    }
    return row, table_row, shift_note


def _diaspora_payload(ctx: _DiasporaCityContext) -> dict[str, Any]:
    items = [_city_diaspora_item(name, ctx) for name in BLOG_CITY_NAMES]
    header = [
        f'| City | Sunrise ({ctx.target_date.strftime(_SHORT_DAY_FMT)}) | Sunrise Tithi & Local Span | Sunrise Nakshatra & Local Span | Brahma Muhurta · Rahu Kalam |',
        '| --- | --- | --- | --- | --- |',
    ]
    return {
        'cities': [item[0] for item in items],
        'diaspora_shifts': [item[2] for item in items if item[2] is not None],
        'markdown_table': '\n'.join([*header, *(item[1] for item in items)]),
    }


def _parse_frontmatter_lines(lines: list[str]) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for line in lines:
        if ':' in line and not line.lstrip().startswith('#'):
            key, val = line.split(':', 1)
            attrs[key.strip()] = val.strip().strip('\'"')
    return attrs


def _parse_recent_post(path: Path) -> dict[str, Any] | None:
    raw = path.read_text(encoding=_UTF8).replace('\r\n', '\n')
    if not raw.startswith('---\n'):
        return None
    end_idx = raw.find('\n---\n', 4)
    if end_idx == -1:
        return None
    attrs = _parse_frontmatter_lines(raw[4:end_idx].splitlines())
    headings = [
        line.lstrip('#').strip()
        for line in raw[end_idx + 5 :].splitlines()
        if line.strip().startswith('## ')
    ]
    return {
        'slug': attrs.get('slug', path.stem),
        'date': attrs.get('date', ''),
        'title': attrs.get('title', ''),
        'tags': [t.strip() for t in attrs.get('tags', '').split(',') if t.strip()],
        'summary': attrs.get('summary', ''),
        'headings': headings,
    }


def _recent_posts(posts_dir: Path) -> list[dict[str, Any]]:
    scan_dirs = (
        (posts_dir, _DEFAULT_SCHEDULED_DIR)
        if posts_dir == _DEFAULT_POSTS_DIR
        else (posts_dir,)
    )
    md_paths = [
        md_path
        for folder in scan_dirs
        if folder.is_dir()
        for md_path in sorted(folder.glob('*.md'))
    ]
    posts = [
        parsed
        for md_path in md_paths
        if (parsed := _parse_recent_post(md_path)) is not None
    ]
    posts.sort(key=lambda item: str(item['date']), reverse=True)
    return posts[:30]


def build_daily_blog_brief(
    target_date: date,
    *,
    posts_dir: Path | None = None,
) -> dict[str, Any]:
    """Assemble the complete, deterministic Panchangam brief for `target_date`."""
    drik = DrikGanitaEngine()
    hyderabad = city_by_name(_CITY_HYDERABAD)
    tirupati = city_by_name(_CITY_TIRUPATI)

    hyd_ref = full_city_panchangam(drik, target_date, hyderabad)
    tir_ref = full_city_panchangam(drik, target_date, tirupati)
    arc = three_day_arc(drik, target_date, tirupati)
    diaspora_ctx = _DiasporaCityContext(
        engine=drik,
        target_date=target_date,
        india_tithi=tir_ref[K_PANCHA_ANGA][K_TITHI]['name'],
    )

    return {
        'target_date': target_date.isoformat(),
        'previous_date': (target_date - timedelta(days=1)).isoformat(),
        'next_date': (target_date + timedelta(days=1)).isoformat(),
        'civil_weekday': target_date.strftime('%A'),
        'reference_panchangam': {
            _CITY_HYDERABAD: hyd_ref,
            _CITY_TIRUPATI: tir_ref,
        },
        'three_day_arc': arc,
        'system_comparison': {
            _CITY_HYDERABAD: compare_systems_for_city(target_date, hyderabad),
            _CITY_TIRUPATI: compare_systems_for_city(target_date, tirupati),
        },
        'planetary_sky': planetary_sky(target_date, hyderabad),
        'diaspora_cities': _diaspora_payload(diaspora_ctx),
        _K_TIRUMALA_CUES: tirumala_cues(tir_ref, arc),
        'recent_posts': _recent_posts(posts_dir or _DEFAULT_POSTS_DIR),
    }


def format_brief_markdown(brief: dict[str, Any]) -> str:
    """Render a scannable Markdown digest from `build_daily_blog_brief`."""
    tir = brief['reference_panchangam'][_CITY_TIRUPATI]
    meta = tir[K_METADATA]
    anga = tir[K_PANCHA_ANGA]
    shuddhi = tir[K_ASSESSMENTS]['panchanga_shuddhi']
    arc_notes = brief['three_day_arc']['arc_notes'] or [
        'Standard daily transition without multi-day vrata split.'
    ]
    lines = [
        f"# Daily Blog Panchangam Brief — {brief['target_date']} ({brief['civil_weekday']})",
        '',
        '## Core Tirupati Snapshot (Drik Ganita)',
        f"- **Samvatsara / Ayanam / Rituvu:** {meta[K_SAMVATSARA]} · {meta['ayanam']} · {meta['rituvu']}",
        f"- **Lunar Maasam / Paksham:** {meta[K_MAASAM]} · {meta[K_PAKSHAM]}",
        f"- **Solar Sign:** {meta[K_SOLAR_SIGN]} (Lunar Sign: {meta['lunar_sign']})",
        f"- **Vaaram:** {meta[K_VAARAM]} (Disha Shoola: {anga[K_VAARAM]['disha_shoola_direction']})",
        f"- **Tithi:** {anga[K_TITHI]['name']} ({anga[K_TITHI][K_START]} → {anga[K_TITHI]['end']}, family: {anga[K_TITHI]['family']})",
        f"- **Nakshatra:** {anga[K_NAKSHATRA]['name']} pada {anga[K_NAKSHATRA]['pada']} ({anga[K_NAKSHATRA][K_START]} → {anga[K_NAKSHATRA]['end']})",
        f"- **Yoga:** {anga['yoga']['name']} ({anga['yoga'][K_START]} → {anga['yoga']['end']})",
        f"- **Panchanga Shuddhi:** {shuddhi['verdict']} ({shuddhi['shuddha_count']}/5) · Anandadi: {tir[K_ASSESSMENTS]['anandadi_yoga']}",
        '',
        '## Three-Day Relational Arc',
        *(f'- {note}' for note in arc_notes),
        '',
        '## Tirumala & Sri Venkateswara Liturgical Cues',
        f"- **Weekday Seva:** {brief[_K_TIRUMALA_CUES]['vaaram_seva']}",
        *(f'- {item}' for item in brief[_K_TIRUMALA_CUES]['special_alignments']),
        '',
        '## 12-City Diaspora Reference (Context Only — Do Not Embed Table in Post)',
        '',
        brief['diaspora_cities']['markdown_table'],
    ]
    return '\n'.join(lines) + '\n'


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--date', help='Target date in YYYY-MM-DD format')
    parser.add_argument(
        '--tomorrow',
        action='store_true',
        help='Use tomorrow in Asia/Kolkata when --date is omitted',
    )
    parser.add_argument(
        '--format',
        choices=('json', 'markdown'),
        default='json',
        help='Output format written to stdout (default: json)',
    )
    args = parser.parse_args(argv)

    target = resolve_target_date(args.date, tomorrow=args.tomorrow)
    brief = build_daily_blog_brief(target)
    rendered = (
        json.dumps(brief, indent=2, ensure_ascii=False) + '\n'
        if args.format == 'json'
        else format_brief_markdown(brief)
    )
    sys.stdout.write(rendered)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
