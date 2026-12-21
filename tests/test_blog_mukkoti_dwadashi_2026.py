"""Contract and Drik-verification tests for the December 21, 2026 Mukkoti Dwadashi article."""

from __future__ import annotations

from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine
from telugu_panchangam.engines.vakya import VakyaEngine

ROOT = Path(__file__).resolve().parents[1]
ARTICLE_SOURCE = ROOT / 'src' / 'blog' / 'posts' / 'mukkoti-dwadashi-2026.md'


def _city(name: str):
    return next(city for city in CITIES if city.name == name)


def test_mukkoti_dwadashi_article_and_sitemap_contract():
    assert ARTICLE_SOURCE.is_file()
    source = ARTICLE_SOURCE.read_text(encoding='utf-8')
    sitemap = (ROOT / 'public' / 'sitemap.xml').read_text(encoding='utf-8')

    assert 'https://panchangam.astrochaganti.com/blog/mukkoti-dwadashi-2026/' in sitemap
    for expected in (
        'slug: mukkoti-dwadashi-2026',
        'date: 2026-12-21',
        'Parabhava',
        'Swami Pushkarini',
        'Sudarshana',
        'Chakra Snanam',
        'Ambarisha',
        'Durvasa',
        'Matsya Dwadashi',
        'Satyavrata',
        'Venkateswara',
        'Tondaiman',
        'Ramanujacharya',
        'Saraswati',
        'Soma Pradosham',
        '/blog/images/mukkoti-dwadashi-chakra-snanam-hero.jpg',
        '/blog/images/ambarisha-sudarshana-dwadashi.jpg',
        '/blog/images/matsya-avatara-vedas-dwadashi.jpg',
        '/blog/images/tondaiman-ramanuja-sankha-chakra.jpg',
        '/blog/images/saraswati-antarvahini-pushkarini.jpg',
    ):
        assert expected in source


def test_mukkoti_dwadashi_2026_astronomy_and_three_system_agreement():
    """Verify December 21, 2026 timings across engines and India/diaspora cities."""
    drik = DrikGanitaEngine()
    tirupati = _city('Tirupati')
    hyderabad = _city('Hyderabad')
    ist = ZoneInfo(tirupati.timezone)

    tir_day = drik.calculate(date(2026, 12, 21), tirupati)
    assert tir_day.samvatsara == 'Parabhava'
    assert tir_day.maasam == 'Margashira'
    assert tir_day.paksham == 'Shukla'
    assert tir_day.solar_sign == 'Dhanu'
    assert tir_day.vaaram == 'Somavaram'
    assert tir_day.tithi.name == 'Shukla Dwadashi'
    assert tir_day.nakshatra.name == 'Bharani'
    assert tir_day.yoga.name == 'Siddha'
    assert tir_day.is_soma_pradosham is True
    assert tir_day.sunrise.astimezone(ist).strftime('%H:%M') == '06:30'
    assert tir_day.tithi.start.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-20 20:15'
    )
    assert tir_day.tithi.end.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-21 17:36'
    )
    assert tir_day.nakshatra.end.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-21 13:09'
    )
    hari_vasara_end = tir_day.tithi.start + (tir_day.tithi.end - tir_day.tithi.start) / 4
    assert hari_vasara_end.astimezone(ist).strftime('%Y-%m-%d %H:%M') == (
        '2026-12-21 01:35'
    )

    for engine in (SuryaSiddhantaEngine(), VakyaEngine()):
        classical = engine.calculate(date(2026, 12, 21), hyderabad)
        assert classical.tithi.name == 'Shukla Dwadashi'
        assert classical.nakshatra.name == 'Bharani'
        assert classical.yoga.name == 'Siddha'


def test_mukkoti_dwadashi_2026_diaspora_nakshatra_and_trayodashi_shifts():
    """Verify London Krittika sunrise and North American Shukla Trayodashi sunrises."""
    drik = DrikGanitaEngine()

    london_day = drik.calculate(date(2026, 12, 21), _city('London'))
    assert london_day.tithi.name == 'Shukla Dwadashi'
    assert london_day.nakshatra.name == 'Krittika'

    for us_city in ('New York', 'Dallas', 'San Jose'):
        us_day = drik.calculate(date(2026, 12, 21), _city(us_city))
        assert us_day.tithi.name == 'Shukla Trayodashi'
        assert us_day.nakshatra.name == 'Krittika'
