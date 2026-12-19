"""Tests for Phoenix, Arizona city support (#646)."""

from datetime import date, timedelta

import pytz

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.generators.ics import ICSGenerator


def _phoenix():
    return next(city for city in CITIES if city.name == 'Phoenix')


def test_phoenix_city_metadata():
    phoenix = _phoenix()
    assert phoenix.lat == 33.4484
    assert phoenix.lon == -112.0740
    assert phoenix.timezone == 'America/Phoenix'
    assert phoenix.alt == 331


def test_phoenix_has_no_dst_transitions_across_year():
    engine = DrikGanitaEngine()
    phoenix = _phoenix()
    winter = engine.calculate(date(2026, 1, 15), phoenix)
    summer = engine.calculate(date(2026, 7, 1), phoenix)

    tz = pytz.timezone(phoenix.timezone)
    assert winter.sunrise.astimezone(tz).utcoffset() == timedelta(hours=-7)
    assert summer.sunrise.astimezone(tz).utcoffset() == timedelta(hours=-7)
    assert winter.sunset.astimezone(tz).utcoffset() == timedelta(hours=-7)
    assert summer.sunset.astimezone(tz).utcoffset() == timedelta(hours=-7)


def test_phoenix_panchangam_and_ics_generation():
    engine = DrikGanitaEngine()
    phoenix = _phoenix()

    ugadi_2026 = engine.calculate(date(2026, 3, 19), phoenix)
    ugadi_2027 = engine.calculate(date(2027, 4, 7), phoenix)

    for day in (ugadi_2026, ugadi_2027):
        assert day.sunrise < day.sunset
        assert day.tithi is not None
        assert day.nakshatra is not None
        assert day.maasam

    ics_bytes = ICSGenerator().generate([ugadi_2026, ugadi_2027], 'drik')
    ics_text = ics_bytes.decode('utf-8')
    assert 'Phoenix' in ics_text
    assert 'America/Phoenix' in ics_text
    assert 'BEGIN:VEVENT' in ics_text
