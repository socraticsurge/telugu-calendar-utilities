#!/usr/bin/env python3
"""Verify static Sacred Almanac blog posts and keep public/sitemap.xml in sync."""

from __future__ import annotations

import argparse
import re
import sys
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools.blog_post_checks import (  # noqa: E402
    check_astronomy_and_city_table,
    check_custom_blocks_and_style,
    check_images,
    check_venkateswara_presence,
    require_rule,
)

_UTF8 = 'utf-8'
_DATE_FMT = '%Y-%m-%d'
_SITE_ORIGIN = 'https://panchangam.astrochaganti.com'
_BLOG_URL_BASE = f'{_SITE_ORIGIN}/blog/'
_DEFAULT_POSTS_DIR = ROOT / 'src' / 'blog' / 'posts'
_DEFAULT_IMAGES_DIR = ROOT / 'src' / 'blog' / 'images'
_DEFAULT_SITEMAP = ROOT / 'public' / 'sitemap.xml'
_QUOTE_WRAP_RE = re.compile(r"""^(['"])(.*)\1$""")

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


def _parse_header_line(line: str, attrs: dict[str, str]) -> None:
    trimmed = line.strip()
    if ':' in trimmed and not trimmed.startswith('#'):
        key, val = trimmed.split(':', 1)
        attrs[key.strip()] = _QUOTE_WRAP_RE.sub(r'\2', val.strip())


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str] | None:
    normalized = raw.replace('\r\n', '\n')
    if not normalized.startswith('---\n'):
        return None
    end_idx = normalized.find('\n---\n', 4)
    if end_idx == -1:
        return None
    attrs: dict[str, str] = {}
    for line in normalized[4:end_idx].splitlines():
        _parse_header_line(line, attrs)
    return attrs, normalized[end_idx + 5 :].strip()


def _sitemap_url_block(loc: str, changefreq: str, priority: str) -> list[str]:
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


def _extract_sitemap_entry(md_path: Path) -> tuple[str, str] | None:
    parsed = _parse_frontmatter(md_path.read_text(encoding=_UTF8))
    if parsed is None:
        return None
    attrs, _ = parsed
    slug = attrs.get('slug', md_path.stem)
    lastmod = attrs.get('updated') or attrs.get('date', '')
    return lastmod, slug


def sync_sitemap(
    *,
    posts_dir: Path = _DEFAULT_POSTS_DIR,
    sitemap_path: Path = _DEFAULT_SITEMAP,
) -> str:
    """Regenerate sitemap.xml covering `/`, `/blog/`, and every published post."""
    post_entries = [
        entry
        for md_path in sorted(posts_dir.glob('*.md'))
        if (entry := _extract_sitemap_entry(md_path)) is not None
    ]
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


def _parse_iso_date(raw_date: str) -> tuple[date | None, list[str]]:
    if not raw_date:
        return None, []
    try:
        return datetime.strptime(raw_date, _DATE_FMT).date(), []
    except ValueError:
        return None, [f'Invalid frontmatter date {raw_date!r}; expected YYYY-MM-DD.']


def _check_frontmatter(
    post_path: Path,
    attrs: dict[str, str],
) -> tuple[date | None, list[str]]:
    missing = [
        f'Missing required frontmatter field: {key}'
        for key in _REQUIRED_FRONTMATTER_KEYS
        if not attrs.get(key, '').strip()
    ]
    slug = attrs.get('slug', '')
    stem_errors = require_rule(
        not slug or post_path.stem == slug,
        f'Filename stem {post_path.stem!r} must match slug {slug!r}.',
    )
    post_date, date_errors = _parse_iso_date(attrs.get('date', ''))
    return post_date, [*missing, *stem_errors, *date_errors]


def _check_sitemap_presence(slug: str, sitemap_path: Path | None) -> list[str]:
    if sitemap_path is None or not slug:
        return []
    expected_url = f'{_BLOG_URL_BASE}{slug}/'
    sitemap_text = (
        sitemap_path.read_text(encoding=_UTF8) if sitemap_path.is_file() else ''
    )
    return require_rule(
        expected_url in sitemap_text,
        f'Sitemap {sitemap_path} does not list {expected_url}.',
    )


def _optional_astronomy_errors(
    raw: str,
    body: str,
    post_date: date | None,
) -> list[str]:
    if post_date is None:
        return []
    return check_astronomy_and_city_table(raw, body, post_date)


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
    post_date, fm_errors = _check_frontmatter(post_path, attrs)
    return [
        *fm_errors,
        *check_images(attrs, body, images_dir or _DEFAULT_IMAGES_DIR),
        *check_custom_blocks_and_style(raw, body),
        *check_venkateswara_presence(body),
        *_optional_astronomy_errors(raw, body, post_date),
        *_check_sitemap_presence(attrs.get('slug', ''), sitemap_path),
    ]


def _candidate_tokens(candidate: Path) -> set[str]:
    return {
        candidate.stem,
        candidate.name,
        str(candidate),
        candidate.relative_to(ROOT).as_posix(),
    }


def _select_catalogued_posts(
    selectors: list[str],
    verify_all: bool,
) -> tuple[list[Path], list[str]]:
    catalog = sorted(_DEFAULT_POSTS_DIR.glob('*.md'))
    if verify_all or not selectors:
        return catalog, []
    selector_set = set(selectors)
    selected = [c for c in catalog if _candidate_tokens(c) & selector_set]
    known = {token for candidate in catalog for token in _candidate_tokens(candidate)}
    unknown = [raw_sel for raw_sel in selectors if raw_sel not in known]
    return selected, unknown


def _verify_and_report_target(target: Path) -> bool:
    errors = verify_blog_post(
        target,
        images_dir=_DEFAULT_IMAGES_DIR,
        sitemap_path=_DEFAULT_SITEMAP,
    )
    for err in errors:
        print(f'ERROR [{target.name}]: {err}', file=sys.stderr)
    if not errors:
        print(f'OK: {target}')
    return bool(errors)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        'posts',
        nargs='*',
        help='Published post slugs or filenames under src/blog/posts',
    )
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
    failed_count = sum(1 for target in targets if _verify_and_report_target(target))
    return 1 if (unknown or failed_count > 0) else 0


if __name__ == '__main__':
    raise SystemExit(main())
