"""Image, Markdown fence, devotional section, and Drik timings checks for blog posts."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.drik import DrikGanitaEngine
from tools.blog_brief import BLOG_CITY_NAMES

_BLOG_IMAGE_PREFIX = '/blog/images/'
_KIND_SHLOKA = 'shloka'
_KIND_CALLOUT = 'callout'
_ALLOWED_IMAGE_SUFFIXES = frozenset({'.jpg', '.jpeg', '.png', '.webp', '.svg'})
_ALLOWED_CUSTOM_BLOCKS = frozenset({_KIND_SHLOKA, 'note', 'observance'})
_SINGLE_SEGMENT_NAME_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._-]*$')
_INLINE_IMAGE_RE = re.compile(r'^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$')
_NON_LATIN_SCRIPT_RE = re.compile(r'[\u0900-\u097F\u0C00-\u0C7F]')
_HHMM_RE = re.compile(r'\b([01]\d|2[0-3]):([0-5]\d)\b')
_MIN_INLINE_IMAGES = 2
_MAX_INLINE_IMAGES = 4


@dataclass(frozen=True)
class _SunriseContext:
    post_date: date
    engine: DrikGanitaEngine
    sunrise_col: int | None


def require_rule(condition: bool, message: str) -> list[str]:
    return [] if condition else [message]


def _file_is_nonempty(path: Path) -> bool:
    return path.is_file() and path.stat().st_size > 0


def _validate_image_ref(src: str, images_dir: Path) -> list[str]:
    if not src.startswith(_BLOG_IMAGE_PREFIX):
        return [f'Image path {src!r} must start with {_BLOG_IMAGE_PREFIX}.']
    rel_name = src[len(_BLOG_IMAGE_PREFIX) :]
    if not _SINGLE_SEGMENT_NAME_RE.fullmatch(rel_name):
        return [f'Image path {src!r} must reference a single filename in images_dir.']
    if Path(rel_name).suffix.lower() not in _ALLOWED_IMAGE_SUFFIXES:
        return [f'Unsupported image extension in {src!r}.']
    disk_path = images_dir / rel_name
    return require_rule(
        _file_is_nonempty(disk_path),
        f'Missing image file on disk for {src!r} ({disk_path}).',
    )


def _validate_matched_inline_image(
    match: re.Match[str],
    seen_sources: set[str],
    images_dir: Path,
) -> list[str]:
    alt_text, src, caption = match.group(1), match.group(2), match.group(3)
    errors = [
        *require_rule(bool(alt_text.strip()), f'Inline image {src!r} is missing alt text.'),
        *require_rule(
            bool((caption or '').strip()),
            f'Inline image {src!r} is missing a figure caption.',
        ),
        *require_rule(
            src not in seen_sources,
            f'Duplicate image reference {src!r} within the same post.',
        ),
        *_validate_image_ref(src, images_dir),
    ]
    seen_sources.add(src)
    return errors


def _validate_inline_image_line(
    trimmed: str,
    seen_sources: set[str],
    images_dir: Path,
) -> tuple[bool, list[str]]:
    match = _INLINE_IMAGE_RE.fullmatch(trimmed)
    if match is None:
        return False, [f'Malformed inline image syntax: {trimmed!r}']
    return True, _validate_matched_inline_image(match, seen_sources, images_dir)


def _hero_image_errors(
    attrs: dict[str, str],
    seen_sources: set[str],
    images_dir: Path,
) -> list[str]:
    hero_src = attrs.get('heroImage', '')
    if not hero_src:
        return []
    seen_sources.add(hero_src)
    return _validate_image_ref(hero_src, images_dir)


def check_images(attrs: dict[str, str], body: str, images_dir: Path) -> list[str]:
    seen_sources: set[str] = set()
    errors = _hero_image_errors(attrs, seen_sources, images_dir)
    inline_count = 0
    for raw_line in body.splitlines():
        trimmed = raw_line.strip()
        if not trimmed.startswith('!['):
            continue
        matched, line_errors = _validate_inline_image_line(
            trimmed, seen_sources, images_dir
        )
        inline_count += int(matched)
        errors.extend(line_errors)
    in_range = _MIN_INLINE_IMAGES <= inline_count <= _MAX_INLINE_IMAGES
    errors.extend(
        require_rule(
            in_range,
            f'Expected {_MIN_INLINE_IMAGES} to {_MAX_INLINE_IMAGES} inline story/Tirumala '
            f'images (3 to 5 total including heroImage), found {inline_count}.',
        )
    )
    return errors


def _record_block_kind(kind: str, counts: dict[str, int]) -> list[str]:
    if kind not in _ALLOWED_CUSTOM_BLOCKS:
        return [f'Unsupported custom block kind {kind!r}.']
    bucket = _KIND_SHLOKA if kind == _KIND_SHLOKA else _KIND_CALLOUT
    counts[bucket] += 1
    return []


def _consume_fence_line(
    trimmed: str,
    open_kind: str | None,
    counts: dict[str, int],
) -> tuple[str | None, list[str]]:
    if trimmed == ':::':
        return None, require_rule(
            open_kind is not None,
            'Unexpected closing ::: fence without an open custom block.',
        )
    errors = require_rule(
        open_kind is None,
        f'Unclosed ::: {open_kind} block before {trimmed!r}.',
    )
    kind = trimmed[3:].strip().lower()
    errors.extend(_record_block_kind(kind, counts))
    return kind, errors


def _scan_custom_blocks(
    body: str,
) -> tuple[str | None, bool, dict[str, int], list[str]]:
    errors: list[str] = []
    open_kind: str | None = None
    shloka_has_citation = False
    counts = {_KIND_SHLOKA: 0, _KIND_CALLOUT: 0}
    for raw_line in body.splitlines():
        trimmed = raw_line.strip()
        if trimmed.startswith(':::'):
            open_kind, fence_errors = _consume_fence_line(trimmed, open_kind, counts)
            errors.extend(fence_errors)
        elif open_kind == _KIND_SHLOKA and trimmed.startswith(('~', '—')):
            shloka_has_citation = True
    return open_kind, shloka_has_citation, counts, errors


def check_custom_blocks_and_style(full_text: str, body: str) -> list[str]:
    open_kind, shloka_has_citation, counts, scan_errors = _scan_custom_blocks(body)
    has_valid_shloka = counts[_KIND_SHLOKA] > 0 and shloka_has_citation
    return [
        *require_rule(
            _NON_LATIN_SCRIPT_RE.search(full_text) is None,
            'Found non-Latin Telugu or Devanagari script; use English and clean transliteration.',
        ),
        *scan_errors,
        *require_rule(
            open_kind is None,
            f'Unclosed ::: {open_kind} block at end of file.',
        ),
        *require_rule(
            has_valid_shloka,
            'Post must include at least one ::: shloka block with a ~ citation line.',
        ),
        *require_rule(
            counts[_KIND_CALLOUT] > 0,
            'Post must include at least one ::: observance or ::: note callout.',
        ),
    ]


_HEADING_TOPIC_RE = re.compile(
    r'\b(?:Venkateswara|Srinivasa|Tirumala|Venkatachala)\b',
    re.IGNORECASE,
)


def _has_venkateswara_heading(body: str) -> bool:
    return any(
        _HEADING_TOPIC_RE.search(line) is not None
        for line in body.splitlines()
        if line.lstrip().startswith('## ')
    )


def check_venkateswara_presence(body: str) -> list[str]:
    has_lord = re.search(r'\b(?:Venkateswara|Srinivasa)\b', body, re.IGNORECASE) is not None
    has_hill = re.search(r'\bTirumala\b', body, re.IGNORECASE) is not None
    complete = all((has_lord, has_hill, _has_venkateswara_heading(body)))
    return require_rule(
        complete,
        'Post must feature a dedicated ## section and narrative related to '
        'Lord Sri Venkateswara (Srinivasa) and Tirumala.',
    )


def _split_table_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip('|').split('|')]


def _is_divider_row(line: str) -> bool:
    cells = _split_table_row(line)
    return bool(cells) and set(cells[0]) <= {'-', ':', ' '}


def _sunrise_index_in_header(cells: list[str]) -> int | None:
    for idx, header in enumerate(cells):
        if 'sunrise' in header.lower():
            return idx
    return None


def _find_sunrise_column(table_lines: list[str]) -> int | None:
    for idx, line in enumerate(table_lines[:-1]):
        if _is_divider_row(table_lines[idx + 1]):
            return _sunrise_index_in_header(_split_table_row(line))
    return None


def _match_canonical_city(first_cell: str) -> str | None:
    lowered = first_cell.lower()
    for city in BLOG_CITY_NAMES:
        if city.lower() in lowered:
            return city
    return None


def _computed_sunrise_minutes(
    city_name: str,
    ctx: _SunriseContext,
) -> tuple[int, str]:
    loc = next(c for c in CITIES if c.name == city_name)
    day = ctx.engine.calculate(ctx.post_date, loc, include_eclipse=False)
    local_sr = day.sunrise.astimezone(ZoneInfo(loc.timezone))
    return local_sr.hour * 60 + local_sr.minute, local_sr.strftime('%H:%M')


def _check_city_sunrise_cell(
    city_name: str,
    sunrise_cell: str,
    ctx: _SunriseContext,
) -> list[str]:
    match = _HHMM_RE.search(sunrise_cell)
    if match is None:
        return [f'Missing HH:MM sunrise in timings table for {city_name}.']
    cited_mins = int(match.group(1)) * 60 + int(match.group(2))
    computed_mins, computed_hm = _computed_sunrise_minutes(city_name, ctx)
    return require_rule(
        abs(cited_mins - computed_mins) <= 1,
        f'Sunrise mismatch for {city_name} on {ctx.post_date.isoformat()}: '
        f'table cites {match.group(0)}, Drik computes {computed_hm}.',
    )


def _inspect_table_data_row(
    cells: list[str],
    ctx: _SunriseContext,
) -> tuple[str | None, list[str]]:
    city_name = _match_canonical_city(cells[0]) if cells else None
    if city_name is None:
        return None, []
    if ctx.sunrise_col is None or ctx.sunrise_col >= len(cells):
        return city_name, []
    return city_name, _check_city_sunrise_cell(city_name, cells[ctx.sunrise_col], ctx)


def _extract_table_lines(body: str) -> list[str]:
    return [line for line in body.splitlines() if line.strip().startswith('|')]


def _check_timings_table(
    body: str,
    post_date: date,
    engine: DrikGanitaEngine,
) -> list[str]:
    table_lines = _extract_table_lines(body)
    ctx = _SunriseContext(
        post_date=post_date,
        engine=engine,
        sunrise_col=_find_sunrise_column(table_lines),
    )
    found_cities: set[str] = set()
    errors: list[str] = []
    for line in table_lines:
        if _is_divider_row(line):
            continue
        city_name, row_errors = _inspect_table_data_row(_split_table_row(line), ctx)
        if city_name:
            found_cities.add(city_name)
        errors.extend(row_errors)
    missing = [city for city in BLOG_CITY_NAMES if city not in found_cities]
    errors.extend(
        require_rule(
            not missing,
            'Timings table is missing canonical cities: ' + ', '.join(missing),
        )
    )
    return errors


def check_astronomy_and_city_table(
    full_text: str,
    body: str,
    post_date: date,
) -> list[str]:
    engine = DrikGanitaEngine()
    tirupati = next(c for c in CITIES if c.name == 'Tirupati')
    tir_day = engine.calculate(post_date, tirupati, include_eclipse=False)
    has_samvatsara = (
        re.search(rf'\b{re.escape(tir_day.samvatsara)}\b', full_text, re.IGNORECASE)
        is not None
    )
    return [
        *require_rule(
            has_samvatsara,
            f'Post does not mention computed Samvatsara {tir_day.samvatsara!r} '
            f'for {post_date.isoformat()}.',
        ),
        *_check_timings_table(body, post_date, engine),
    ]
