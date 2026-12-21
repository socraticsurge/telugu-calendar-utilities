#!/usr/bin/env python3
"""Verify static Sacred Almanac blog posts and keep public/sitemap.xml in sync."""

from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from telugu_panchangam.cities import CITIES  # noqa: E402
from telugu_panchangam.engines.drik import DrikGanitaEngine  # noqa: E402
from tools.blog_brief import BLOG_CITY_NAMES  # noqa: E402

_UTF8 = 'utf-8'
_DATE_FMT = '%Y-%m-%d'
_SITE_ORIGIN = 'https://panchangam.astrochaganti.com'
_BLOG_URL_BASE = f'{_SITE_ORIGIN}/blog/'
_BLOG_IMAGE_PREFIX = '/blog/images/'
_KIND_SHLOKA = 'shloka'
_KIND_CALLOUT = 'callout'
_DEFAULT_POSTS_DIR = ROOT / 'src' / 'blog' / 'posts'
_DEFAULT_IMAGES_DIR = ROOT / 'src' / 'blog' / 'images'
_DEFAULT_SITEMAP = ROOT / 'public' / 'sitemap.xml'

_REQUIRED_FRONTMATTER_KEYS: tuple[str, ...] = (
    'title',
    'subtitle',
    'slug',
    'date',
    'author',
    'readingTime',
    'category',
    'tags',
    'summary',
    'heroImage',
    'heroAlt',
    'heroCaption',
)

_ALLOWED_IMAGE_SUFFIXES = frozenset({'.jpg', '.jpeg', '.png', '.webp', '.svg'})
_ALLOWED_CUSTOM_BLOCKS = frozenset({_KIND_SHLOKA, 'note', 'observance'})
_QUOTE_WRAP_RE = re.compile(r"""^(['"])(.*)\1$""")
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


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str] | None:
    normalized = raw.replace('\r\n', '\n')
    if not normalized.startswith('---\n'):
        return None
    end_idx = normalized.find('\n---\n', 4)
    if end_idx == -1:
        return None
    attrs: dict[str, str] = {}
    for line in normalized[4:end_idx].splitlines():
        trimmed = line.strip()
        if ':' in trimmed and not trimmed.startswith('#'):
            key, val = trimmed.split(':', 1)
            attrs[key.strip()] = _QUOTE_WRAP_RE.sub(r'\2', val.strip())
    return attrs, normalized[end_idx + 5 :].strip()


def _sitemap_url_block(
    loc: str,
    changefreq: str,
    priority: str,
) -> list[str]:
    return [
        '  <url>',
        f'    <loc>{loc}</loc>',
        f'    <changefreq>{changefreq}</changefreq>',
        f'    <priority>{priority}</priority>',
        '  </url>',
    ]


def _sitemap_post_block(slug: str, lastmod: str) -> list[str]:
    return [
        '  <url>',
        f'    <loc>{_BLOG_URL_BASE}{slug}/</loc>',
        f'    <lastmod>{lastmod}</lastmod>',
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.8</priority>',
        '  </url>',
    ]


def sync_sitemap(
    *,
    posts_dir: Path = _DEFAULT_POSTS_DIR,
    sitemap_path: Path = _DEFAULT_SITEMAP,
) -> str:
    """Regenerate sitemap.xml covering `/`, `/blog/`, and every published post."""
    post_entries: list[tuple[str, str]] = []
    for md_path in sorted(posts_dir.glob('*.md')):
        parsed = _parse_frontmatter(md_path.read_text(encoding=_UTF8))
        if parsed is None:
            continue
        attrs, _ = parsed
        slug = attrs.get('slug', md_path.stem)
        lastmod = attrs.get('updated') or attrs.get('date', '')
        post_entries.append((lastmod, slug))

    post_entries.sort(key=lambda item: (item[0], item[1]), reverse=True)
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        *_sitemap_url_block(f'{_SITE_ORIGIN}/', 'daily', '1.0'),
        *_sitemap_url_block(_BLOG_URL_BASE, 'weekly', '0.8'),
    ]
    for lastmod, slug in post_entries:
        lines.extend(_sitemap_post_block(slug, lastmod))
    lines.append('</urlset>\n')
    xml = '\n'.join(lines)
    sitemap_path.parent.mkdir(parents=True, exist_ok=True)
    sitemap_path.write_text(xml, encoding=_UTF8)
    return xml


def _check_frontmatter(
    post_path: Path,
    attrs: dict[str, str],
) -> tuple[date | None, list[str]]:
    errors = [
        f'Missing required frontmatter field: {key}'
        for key in _REQUIRED_FRONTMATTER_KEYS
        if not attrs.get(key, '').strip()
    ]
    slug = attrs.get('slug', '')
    if slug and post_path.stem != slug:
        errors.append(f'Filename stem {post_path.stem!r} must match slug {slug!r}.')
    raw_date = attrs.get('date', '')
    if not raw_date:
        return None, errors
    try:
        return datetime.strptime(raw_date, _DATE_FMT).date(), errors
    except ValueError:
        errors.append(f'Invalid frontmatter date {raw_date!r}; expected YYYY-MM-DD.')
        return None, errors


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


def _check_images(attrs: dict[str, str], body: str, images_dir: Path) -> list[str]:
    errors: list[str] = []
    seen_sources: set[str] = set()
    hero_src = attrs.get('heroImage', '')
    if hero_src:
        errors.extend(_validate_image_ref(hero_src, images_dir))
        seen_sources.add(hero_src)

    image_lines = [
        line.strip()
        for line in body.splitlines()
        if line.strip().startswith('![')
    ]
    inline_count = 0
    for trimmed in image_lines:
        matched, line_errors = _validate_inline_image_line(trimmed, seen_sources, images_dir)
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


def _scan_custom_blocks(body: str) -> tuple[str | None, bool, dict[str, int], list[str]]:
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


def _check_custom_blocks_and_style(full_text: str, body: str) -> list[str]:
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
        errors.append('Post must include at least one ::: shloka block with a ~ citation line.')
    if counts[_KIND_CALLOUT] == 0:
        errors.append('Post must include at least one ::: observance or ::: note callout.')
    return errors


def _check_venkateswara_presence(body: str) -> list[str]:
    has_venkateswara = bool(
        re.search(r'\b(?:Venkateswara|Srinivasa)\b', body, re.IGNORECASE)
    )
    has_tirumala = bool(re.search(r'\bTirumala\b', body, re.IGNORECASE))
    headings = [line.strip() for line in body.splitlines() if line.strip().startswith('## ')]
    has_heading = any(
        re.search(r'\b(?:Venkateswara|Srinivasa|Tirumala|Venkatachala)\b', h, re.IGNORECASE)
        for h in headings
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


def _check_timings_table(body: str, post_date: date, engine: DrikGanitaEngine) -> list[str]:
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


def _check_astronomy_and_city_table(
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


def verify_blog_post(
    post_path: Path,
    *,
    images_dir: Path | None = None,
    sitemap_path: Path | None = None,
) -> list[str]:
    """Return all contract, image, script, sitemap, and Panchangam errors for a post."""
    if not post_path.is_file():
        return [f'Blog post file does not exist: {post_path}']

    raw = post_path.read_text(encoding=_UTF8)
    parsed = _parse_frontmatter(raw)
    if parsed is None:
        return ['Blog post is missing valid opening/closing --- frontmatter fences.']

    attrs, body = parsed
    post_date, errors = _check_frontmatter(post_path, attrs)
    errors.extend(_check_images(attrs, body, images_dir or _DEFAULT_IMAGES_DIR))
    errors.extend(_check_custom_blocks_and_style(raw, body))
    errors.extend(_check_venkateswara_presence(body))
    if post_date is not None:
        errors.extend(_check_astronomy_and_city_table(raw, body, post_date))

    if sitemap_path is not None and attrs.get('slug'):
        expected_url = f"{_BLOG_URL_BASE}{attrs['slug']}/"
        sitemap_text = (
            sitemap_path.read_text(encoding=_UTF8) if sitemap_path.is_file() else ''
        )
        if expected_url not in sitemap_text:
            errors.append(f'Sitemap {sitemap_path} does not list {expected_url}.')
    return errors


def _candidate_tokens(candidate: Path) -> set[str]:
    return {
        candidate.stem,
        candidate.name,
        str(candidate),
        candidate.relative_to(ROOT).as_posix(),
    }


def _select_catalogued_posts(selectors: list[str], verify_all: bool) -> tuple[list[Path], list[str]]:
    catalog = sorted(_DEFAULT_POSTS_DIR.glob('*.md'))
    if verify_all or not selectors:
        return catalog, []
    selector_set = set(selectors)
    selected = [c for c in catalog if _candidate_tokens(c) & selector_set]
    known_tokens = set().union(*(_candidate_tokens(c) for c in catalog)) if catalog else set()
    unknown = [raw_sel for raw_sel in selectors if raw_sel not in known_tokens]
    return selected, unknown


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('posts', nargs='*', help='Published post slugs or filenames under src/blog/posts')
    parser.add_argument('--all', action='store_true', help='Verify all posts under src/blog/posts')
    parser.add_argument(
        '--sync-sitemap',
        action='store_true',
        help='Regenerate public/sitemap.xml from src/blog/posts before verifying',
    )
    args = parser.parse_args(argv)

    if args.sync_sitemap:
        sync_sitemap()

    targets, unknown = _select_catalogued_posts(args.posts, args.all)
    for missing in unknown:
        print(f'ERROR: Unknown post selector outside src/blog/posts: {missing}', file=sys.stderr)

    failed = bool(unknown)
    for target in targets:
        errors = verify_blog_post(
            target,
            images_dir=_DEFAULT_IMAGES_DIR,
            sitemap_path=_DEFAULT_SITEMAP,
        )
        for err in errors:
            print(f'ERROR [{target.name}]: {err}', file=sys.stderr)
        if errors:
            failed = True
        else:
            print(f'OK: {target}')
    return 1 if failed else 0


if __name__ == '__main__':
    raise SystemExit(main())
