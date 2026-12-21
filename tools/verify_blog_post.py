#!/usr/bin/env python3
"""Verify static Sacred Almanac blog posts and keep public/sitemap.xml in sync."""

from __future__ import annotations

import argparse
import re
import sys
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
_INLINE_IMAGE_RE = re.compile(r'^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$')
_NON_LATIN_SCRIPT_RE = re.compile(r'[\u0900-\u097F\u0C00-\u0C7F]')
_HHMM_RE = re.compile(r'\b([01]\d|2[0-3]):([0-5]\d)\b')
_MIN_INLINE_IMAGES = 2
_MAX_INLINE_IMAGES = 4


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
    lastmod: str | None = None,
) -> list[str]:
    block = ['  <url>', f'    <loc>{loc}</loc>']
    if lastmod:
        block.append(f'    <lastmod>{lastmod}</lastmod>')
    block.extend([
        f'    <changefreq>{changefreq}</changefreq>',
        f'    <priority>{priority}</priority>',
        '  </url>',
    ])
    return block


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
        lines.extend(
            _sitemap_url_block(
                f'{_BLOG_URL_BASE}{slug}/', 'monthly', '0.8', lastmod=lastmod
            )
        )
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
    post_date: date | None = None
    raw_date = attrs.get('date', '')
    if raw_date:
        try:
            post_date = datetime.strptime(raw_date, _DATE_FMT).date()
        except ValueError:
            errors.append(f'Invalid frontmatter date {raw_date!r}; expected YYYY-MM-DD.')
    return post_date, errors


def _validate_image_ref(src: str, images_dir: Path) -> list[str]:
    if not src.startswith(_BLOG_IMAGE_PREFIX):
        return [f'Image path {src!r} must start with {_BLOG_IMAGE_PREFIX}.']
    rel_name = src[len(_BLOG_IMAGE_PREFIX) :]
    if '/' in rel_name or '..' in rel_name or not rel_name:
        return [f'Image path {src!r} must reference a single filename in images_dir.']
    suffix = Path(rel_name).suffix.lower()
    if suffix not in _ALLOWED_IMAGE_SUFFIXES:
        return [f'Unsupported image extension in {src!r}.']
    disk_path = images_dir / rel_name
    if not disk_path.is_file() or disk_path.stat().st_size == 0:
        return [f'Missing image file on disk for {src!r} ({disk_path}).']
    return []


def _check_images(attrs: dict[str, str], body: str, images_dir: Path) -> list[str]:
    errors: list[str] = []
    seen_sources: set[str] = set()
    hero_src = attrs.get('heroImage', '')
    if hero_src:
        errors.extend(_validate_image_ref(hero_src, images_dir))
        seen_sources.add(hero_src)

    inline_count = 0
    for line in body.splitlines():
        trimmed = line.strip()
        if not trimmed.startswith('!['):
            continue
        match = _INLINE_IMAGE_RE.fullmatch(trimmed)
        if match is None:
            errors.append(f'Malformed inline image syntax: {trimmed!r}')
            continue
        inline_count += 1
        alt_text, src, caption = match.group(1), match.group(2), match.group(3)
        if not alt_text.strip():
            errors.append(f'Inline image {src!r} is missing alt text.')
        if not (caption or '').strip():
            errors.append(f'Inline image {src!r} is missing a figure caption.')
        if src in seen_sources:
            errors.append(f'Duplicate image reference {src!r} within the same post.')
        seen_sources.add(src)
        errors.extend(_validate_image_ref(src, images_dir))

    if not (_MIN_INLINE_IMAGES <= inline_count <= _MAX_INLINE_IMAGES):
        errors.append(
            f'Expected {_MIN_INLINE_IMAGES} to {_MAX_INLINE_IMAGES} inline story/Tirumala '
            f'images (3 to 5 total including heroImage), found {inline_count}.'
        )
    return errors


def _consume_fence_line(
    trimmed: str,
    open_kind: str | None,
    counts: dict[str, int],
    errors: list[str],
) -> str | None:
    if trimmed == ':::':
        if open_kind is None:
            errors.append('Unexpected closing ::: fence without an open custom block.')
        return None
    if open_kind is not None:
        errors.append(f'Unclosed ::: {open_kind} block before {trimmed!r}.')
    kind = trimmed[3:].strip().lower()
    if kind not in _ALLOWED_CUSTOM_BLOCKS:
        errors.append(f'Unsupported custom block kind {kind!r}.')
    if kind == _KIND_SHLOKA:
        counts[_KIND_SHLOKA] += 1
    elif kind in ('note', 'observance'):
        counts[_KIND_CALLOUT] += 1
    return kind


def _check_custom_blocks_and_style(full_text: str, body: str) -> list[str]:
    errors: list[str] = []
    if _NON_LATIN_SCRIPT_RE.search(full_text):
        errors.append(
            'Found non-Latin Telugu or Devanagari script; use English and clean transliteration.'
        )

    open_kind: str | None = None
    shloka_has_citation = False
    counts = {_KIND_SHLOKA: 0, _KIND_CALLOUT: 0}
    for line in body.splitlines():
        trimmed = line.strip()
        if trimmed.startswith(':::'):
            open_kind = _consume_fence_line(trimmed, open_kind, counts, errors)
        elif open_kind == _KIND_SHLOKA and trimmed.startswith(('~', '—')):
            shloka_has_citation = True

    if open_kind is not None:
        errors.append(f'Unclosed ::: {open_kind} block at end of file.')
    if counts[_KIND_SHLOKA] == 0 or not shloka_has_citation:
        errors.append('Post must include at least one ::: shloka block with a ~ citation line.')
    if counts[_KIND_CALLOUT] == 0:
        errors.append('Post must include at least one ::: observance or ::: note callout.')
    return errors


def _check_venkateswara_presence(body: str) -> list[str]:
    errors: list[str] = []
    has_venkateswara = bool(
        re.search(r'\b(?:Venkateswara|Srinivasa)\b', body, re.IGNORECASE)
    )
    has_tirumala = bool(re.search(r'\bTirumala\b', body, re.IGNORECASE))
    headings = [
        line.strip()
        for line in body.splitlines()
        if line.strip().startswith('## ')
    ]
    has_heading = any(
        re.search(r'\b(?:Venkateswara|Srinivasa|Tirumala|Venkatachala)\b', h, re.IGNORECASE)
        for h in headings
    )
    if not (has_venkateswara and has_tirumala and has_heading):
        errors.append(
            'Post must feature a dedicated ## section and narrative related to '
            'Lord Sri Venkateswara (Srinivasa) and Tirumala.'
        )
    return errors


def _split_table_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip('|').split('|')]


def _check_city_sunrise_cell(
    city_name: str,
    sunrise_cell: str,
    post_date: date,
    engine: DrikGanitaEngine,
) -> str | None:
    match = _HHMM_RE.search(sunrise_cell)
    if match is None:
        return f'Missing HH:MM sunrise in timings table for {city_name}.'
    cited_mins = int(match.group(1)) * 60 + int(match.group(2))
    loc = next(c for c in CITIES if c.name == city_name)
    day = engine.calculate(post_date, loc, include_eclipse=False)
    local_sr = day.sunrise.astimezone(ZoneInfo(loc.timezone))
    computed_mins = local_sr.hour * 60 + local_sr.minute
    if abs(cited_mins - computed_mins) > 1:
        return (
            f'Sunrise mismatch for {city_name} on {post_date.isoformat()}: '
            f'table cites {match.group(0)}, Drik computes {local_sr.strftime("%H:%M")}.'
        )
    return None


def _check_astronomy_and_city_table(
    full_text: str,
    body: str,
    post_date: date,
) -> list[str]:
    errors: list[str] = []
    engine = DrikGanitaEngine()
    tirupati = next(c for c in CITIES if c.name == 'Tirupati')
    tir_day = engine.calculate(post_date, tirupati, include_eclipse=False)

    if not re.search(rf'\b{re.escape(tir_day.samvatsara)}\b', full_text, re.IGNORECASE):
        errors.append(
            f'Post does not mention computed Samvatsara {tir_day.samvatsara!r} '
            f'for {post_date.isoformat()}.'
        )

    table_lines = [line for line in body.splitlines() if line.strip().startswith('|')]
    sunrise_col: int | None = None
    found_cities: set[str] = set()
    for idx, line in enumerate(table_lines):
        cells = _split_table_row(line)
        next_line = table_lines[idx + 1].strip() if idx + 1 < len(table_lines) else ''
        if next_line.startswith('|') and '---' in next_line:
            sunrise_col = next(
                (i for i, h in enumerate(cells) if 'sunrise' in h.lower()),
                None,
            )
            continue
        if not cells or set(cells[0]) <= {'-', ':', ' '}:
            continue
        for city_name in BLOG_CITY_NAMES:
            if city_name.lower() in cells[0].lower():
                found_cities.add(city_name)
                if sunrise_col is not None and sunrise_col < len(cells):
                    mismatch = _check_city_sunrise_cell(
                        city_name, cells[sunrise_col], post_date, engine
                    )
                    if mismatch:
                        errors.append(mismatch)

    missing_cities = [c for c in BLOG_CITY_NAMES if c not in found_cities]
    if missing_cities:
        errors.append(
            'Timings table is missing canonical cities: ' + ', '.join(missing_cities)
        )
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('posts', nargs='*', help='Blog post .md paths to verify')
    parser.add_argument(
        '--all',
        action='store_true',
        help='Verify all .md files under src/blog/posts',
    )
    parser.add_argument(
        '--sync-sitemap',
        action='store_true',
        help='Regenerate public/sitemap.xml from src/blog/posts before verifying',
    )
    args = parser.parse_args(argv)

    if args.sync_sitemap:
        sync_sitemap()

    targets = [Path(p) for p in args.posts]
    if args.all or not targets:
        targets = sorted(_DEFAULT_POSTS_DIR.glob('*.md'))

    failed = False
    for target in targets:
        errors = verify_blog_post(
            target,
            images_dir=_DEFAULT_IMAGES_DIR,
            sitemap_path=_DEFAULT_SITEMAP,
        )
        if errors:
            failed = True
            for err in errors:
                print(f'ERROR [{target.name}]: {err}', file=sys.stderr)
        else:
            print(f'OK: {target}')
    return 1 if failed else 0


if __name__ == '__main__':
    raise SystemExit(main())
