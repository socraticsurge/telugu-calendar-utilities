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


def _validate_image_ref(src: str, images_dir: Path) -> list[str]:
    if not src.startswith(_BLOG_IMAGE_PREFIX):
        return [f'Image path {src!r} must start with {_BLOG_IMAGE_PREFIX}.']
    rel_name = src[len(_BLOG_IMAGE_PREFIX) :]
    if not _SINGLE_SEGMENT_NAME_RE.fullmatch(rel_name):
        return [f'Image path {src!r} must reference a single filename in images_dir.']
    if Path(rel_name).suffix.lower() not in _ALLOWED_IMAGE_SUFFIXES:
        return [f'Unsupported image extension in {src!r}.']
    disk_path = images_dir / rel_name
    if not disk_path.is_file() or disk_path.stat().st_size == 0:
        return [f'Missing image file on disk for {src!r} ({disk_path}).']
    return []


def _validate_inline_image_line(
    trimmed: str,
    seen_sources: set[str],
    images_dir: Path,
) -> tuple[bool, list[str]]:
    match = _INLINE_IMAGE_RE.fullmatch(trimmed)
    if match is None:
        return False, [f'Malformed inline image syntax: {trimmed!r}']
    alt_text, src, caption = match.group(1), match.group(2), match.group(3)
    errors: list[str] = []
    if not alt_text.strip():
        errors.append(f'Inline image {src!r} is missing alt text.')
    if not (caption or '').strip():
        errors.append(f'Inline image {src!r} is missing a figure caption.')
    if src in seen_sources:
        errors.append(f'Duplicate image reference {src!r} within the same post.')
    seen_sources.add(src)
    errors.extend(_validate_image_ref(src, images_dir))
    return True, errors


def check_images(attrs: dict[str, str], body: str, images_dir: Path) -> list[str]:
    errors: list[str] = []
    seen_sources: set[str] = set()
    hero_src = attrs.get('heroImage', '')
    if hero_src:
        errors.extend(_validate_image_ref(hero_src, images_dir))
        seen_sources.add(hero_src)

    image_lines = [
        line.strip() for line in body.splitlines() if line.strip().startswith('![')
    ]
    inline_count = 0
    for trimmed in image_lines:
        matched, line_errors = _validate_inline_image_line(
            trimmed, seen_sources, images_dir
        )
        inline_count += int(matched)
        errors.extend(line_errors)

    if not (_MIN_INLINE_IMAGES <= inline_count <= _MAX_INLINE_IMAGES):
        errors.append(
            f'Expected {_MIN_INLINE_IMAGES} to {_MAX_INLINE_IMAGES} inline story/Tirumala '
            f'images (3 to 5 total including heroImage), found {inline_count}.'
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
        err = (
            ['Unexpected closing ::: fence without an open custom block.']
            if open_kind is None
            else []
        )
        return None, err
    errors = (
        [f'Unclosed ::: {open_kind} block before {trimmed!r}.']
        if open_kind is not None
        else []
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
            continue
        if open_kind == _KIND_SHLOKA and trimmed.startswith(('~', '—')):
            shloka_has_citation = True
    return open_kind, shloka_has_citation, counts, errors


def check_custom_blocks_and_style(full_text: str, body: str) -> list[str]:
    errors: list[str] = []
    if _NON_LATIN_SCRIPT_RE.search(full_text):
        errors.append(
            'Found non-Latin Telugu or Devanagari script; use English and clean transliteration.'
        )

    open_kind, shloka_has_citation, counts, scan_errors = _scan_custom_blocks(body)
    errors.extend(scan_errors)
    if open_kind is not None:
        errors.append(f'Unclosed ::: {open_kind} block at end of file.')
    if counts[_KIND_SHLOKA] == 0 or not shloka_has_citation:
        errors.append(
            'Post must include at least one ::: shloka block with a ~ citation line.'
        )
    if counts[_KIND_CALLOUT] == 0:
        errors.append(
            'Post must include at least one ::: observance or ::: note callout.'
        )
    return errors


def check_venkateswara_presence(body: str) -> list[str]:
    has_venkateswara = bool(
        re.search(r'\b(?:Venkateswara|Srinivasa)\b', body, re.IGNORECASE)
    )
    has_tirumala = bool(re.search(r'\bTirumala\b', body, re.IGNORECASE))
    headings = [
        line.strip() for line in body.splitlines() if line.strip().startswith('## ')
    ]
    has_heading = any(
        re.search(
            r'\b(?:Venkateswara|Srinivasa|Tirumala|Venkatachala)\b',
            heading,
            re.IGNORECASE,
        )
        for heading in headings
    )
    if all((has_venkateswara, has_tirumala, has_heading)):
        return []
    return [
        'Post must feature a dedicated ## section and narrative related to '
        'Lord Sri Venkateswara (Srinivasa) and Tirumala.'
    ]


def _split_table_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip('|').split('|')]


def _is_divider_row(line: str) -> bool:
    cells = _split_table_row(line)
    return bool(cells) and set(cells[0]) <= {'-', ':', ' '}


def _find_sunrise_column(table_lines: list[str]) -> int | None:
    for idx, line in enumerate(table_lines[:-1]):
        if _is_divider_row(table_lines[idx + 1]):
            cells = _split_table_row(line)
            return next(
                (i for i, header in enumerate(cells) if 'sunrise' in header.lower()),
                None,
            )
    return None


def _match_canonical_city(first_cell: str) -> str | None:
    lowered = first_cell.lower()
    return next((city for city in BLOG_CITY_NAMES if city.lower() in lowered), None)


def _check_city_sunrise_cell(
    city_name: str,
    sunrise_cell: str,
    ctx: _SunriseContext,
) -> str | None:
    match = _HHMM_RE.search(sunrise_cell)
    if match is None:
        return f'Missing HH:MM sunrise in timings table for {city_name}.'
    cited_mins = int(match.group(1)) * 60 + int(match.group(2))
    loc = next(c for c in CITIES if c.name == city_name)
    day = ctx.engine.calculate(ctx.post_date, loc, include_eclipse=False)
    local_sr = day.sunrise.astimezone(ZoneInfo(loc.timezone))
    computed_mins = local_sr.hour * 60 + local_sr.minute
    if abs(cited_mins - computed_mins) > 1:
        return (
            f'Sunrise mismatch for {city_name} on {ctx.post_date.isoformat()}: '
            f'table cites {match.group(0)}, Drik computes {local_sr.strftime("%H:%M")}.'
        )
    return None


def _inspect_table_data_row(
    cells: list[str],
    ctx: _SunriseContext,
) -> tuple[str | None, str | None]:
    city_name = _match_canonical_city(cells[0]) if cells else None
    if city_name is None:
        return None, None
    if ctx.sunrise_col is None or ctx.sunrise_col >= len(cells):
        return city_name, None
    return city_name, _check_city_sunrise_cell(city_name, cells[ctx.sunrise_col], ctx)


def _check_timings_table(
    body: str,
    post_date: date,
    engine: DrikGanitaEngine,
) -> list[str]:
    table_lines = [line for line in body.splitlines() if line.strip().startswith('|')]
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
        city_name, mismatch = _inspect_table_data_row(_split_table_row(line), ctx)
        if city_name:
            found_cities.add(city_name)
        if mismatch:
            errors.append(mismatch)
    missing = [city for city in BLOG_CITY_NAMES if city not in found_cities]
    if missing:
        errors.append('Timings table is missing canonical cities: ' + ', '.join(missing))
    return errors


def check_astronomy_and_city_table(
    full_text: str,
    body: str,
    post_date: date,
) -> list[str]:
    engine = DrikGanitaEngine()
    tirupati = next(c for c in CITIES if c.name == 'Tirupati')
    tir_day = engine.calculate(post_date, tirupati, include_eclipse=False)
    errors: list[str] = []
    if not re.search(rf'\b{re.escape(tir_day.samvatsara)}\b', full_text, re.IGNORECASE):
        errors.append(
            f'Post does not mention computed Samvatsara {tir_day.samvatsara!r} '
            f'for {post_date.isoformat()}.'
        )
    errors.extend(_check_timings_table(body, post_date, engine))
    return errors
