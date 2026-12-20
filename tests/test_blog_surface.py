"""Contract and Panchangam-verification tests for the /blog/ surface."""

from __future__ import annotations

from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.base import ekadashi_name
from telugu_panchangam.engines.drik import DrikGanitaEngine

ROOT = Path(__file__).resolve().parents[1]
ARTICLE_SOURCE = ROOT / 'src' / 'blog' / 'posts' / 'vaikuntha-ekadashi-2026.md'


def _read(rel_path: str) -> str:
    return (ROOT / rel_path).read_text(encoding='utf-8')


def _city(name: str):
    return next(c for c in CITIES if c.name == name)


def test_shared_navigation_exposes_blog_under_resources():
    landing = _read('index.html')
    styles = _read('src/styles/ux-concept.css')

    assert landing.count('href="/blog/"') == 1
    assert landing.count('href="/docs/"') == 1
    assert '<span class="sidebar-label">Blog</span>' in landing
    assert "#sidebar a[href='/blog/']" in styles


def test_sitemap_lists_blog_index_and_vaikuntha_ekadashi_article():
    sitemap = _read('public/sitemap.xml')

    assert 'https://panchangam.astrochaganti.com/blog/' in sitemap
    assert (
        'https://panchangam.astrochaganti.com/blog/vaikuntha-ekadashi-2026/'
        in sitemap
    )


def test_vaikuntha_ekadashi_article_exists_with_devotional_sections_and_images():
    assert ARTICLE_SOURCE.is_file()
    source = ARTICLE_SOURCE.read_text(encoding='utf-8')

    for expected in (
        'slug: vaikuntha-ekadashi-2026',
        'date: 2026-12-20',
        'Uttara Dwara',
        'Mura',
        'Ekadashi',
        'Dhanurmas',
        'Gita Jayanti',
        'Venkateswara',
        'Kreedadri',
        'Swami Pushkarini',
        'Sankhana',
        'Bilva',
        'Srirangam',
        'Tirumala',
        'Parana',
        '/blog/images/',
    ):
        assert expected in source
    assert 'Sarvartha Siddhi Yoga' not in source


def test_vaikuntha_ekadashi_2026_astronomy_matches_engine_and_drik_reference():
    """Verify the article's December 20-21, 2026 Panchangam claims across cities."""
    engine = DrikGanitaEngine()
    hyd = _city('Hyderabad')
    ist = ZoneInfo(hyd.timezone)

    dec20_hyd = engine.calculate(date(2026, 12, 20), hyd)
    assert dec20_hyd.samvatsara == 'Parabhava'
    assert dec20_hyd.maasam == 'Margashira'
    assert dec20_hyd.paksham == 'Shukla'
    assert dec20_hyd.solar_sign == 'Dhanu'
    assert dec20_hyd.tithi.name == 'Shukla Ekadashi'
    assert dec20_hyd.is_ekadashi is True
    assert ekadashi_name(
        dec20_hyd.maasam, dec20_hyd.paksham, dec20_hyd.solar_sign,
    ) == 'Mokshada (Vaikunta)'
    assert dec20_hyd.tithi.start.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-19 22:09'
    )
    assert dec20_hyd.tithi.end.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-20 20:15'
    )

    dec21_hyd = engine.calculate(date(2026, 12, 21), hyd)
    assert dec21_hyd.tithi.name == 'Shukla Dwadashi'
    assert dec21_hyd.sunrise.astimezone(ist).strftime('%H:%M') == '06:41'
    assert dec21_hyd.tithi.end.astimezone(ist).strftime('%H:%M') == '17:36'


def test_vaikuntha_ekadashi_2026_cross_city_diaspora_timings():
    """Verify multi-city sunrise Ekadashi and Pacific Kshaya behaviour."""
    engine = DrikGanitaEngine()

    for city_name in ('Tirupati', 'London', 'Sydney', 'New York'):
        day = engine.calculate(date(2026, 12, 20), _city(city_name))
        assert day.is_ekadashi is True
        assert day.tithi.name == 'Shukla Ekadashi'

    san_jose = _city('San Jose')
    pst = ZoneInfo(san_jose.timezone)
    sj_dec20 = engine.calculate(date(2026, 12, 20), san_jose)
    # In US Pacific Time, Shukla Ekadashi ends at 06:45 PST before 07:17 sunrise.
    assert sj_dec20.tithi.name == 'Shukla Dwadashi'
    assert sj_dec20.tithi.start.astimezone(pst).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-20 06:45'
    )
