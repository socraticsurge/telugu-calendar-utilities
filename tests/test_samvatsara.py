from datetime import date

import pytest

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine
from telugu_panchangam.engines.vakya import VakyaEngine
from telugu_panchangam.generate import (
    _shift_year_month,
    default_feed_span,
    default_feed_window,
)
from telugu_panchangam.panchangam_names import SAMVATSARA_NAMES

HYD = next(c for c in CITIES if c.name == 'Hyderabad')

# (date, expected samvatsara) — well-known anchor years
KNOWN_YEARS = [
    (date(2014, 6, 10), 'Jaya'),
    (date(2024, 6, 10), 'Krodhi'),
    (date(2025, 6, 10), 'Vishvavasu'),
    (date(2026, 6, 10), 'Parabhava'),
    (date(1987, 6, 10), 'Prabhava'),
    # year flips at Ugadi, not at the Gregorian new year
    (date(2026, 1, 10), 'Vishvavasu'),
]


def test_samvatsara_names_are_unique():
    assert len(SAMVATSARA_NAMES) == 60
    assert len(set(SAMVATSARA_NAMES)) == 60


@pytest.mark.parametrize('engine', [DrikGanitaEngine(), SuryaSiddhantaEngine(), VakyaEngine()],
                         ids=['drik', 'surya_siddhanta', 'vakya'])
@pytest.mark.parametrize('d,expected', KNOWN_YEARS, ids=str)
def test_samvatsara_known_years(engine, d, expected):
    result = engine.calculate(d, HYD, include_eclipse=False)
    assert result.samvatsara == expected


def test_samvatsara_flips_at_ugadi_2026():
    """Ugadi 2026 is March 19: Vishvavasu before, Parabhava after."""
    engine = DrikGanitaEngine()
    before = engine.calculate(date(2026, 3, 15), HYD, include_eclipse=False)
    after = engine.calculate(date(2026, 3, 25), HYD, include_eclipse=False)
    assert before.samvatsara == 'Vishvavasu'
    assert after.samvatsara == 'Parabhava'


@pytest.mark.parametrize('today,expected_start,expected_end', [
    (date(2026, 1, 15), date(2025, 10, 1), date(2027, 4, 30)),
    (date(2026, 3, 15), date(2025, 12, 1), date(2027, 6, 30)),
    (date(2026, 4, 15), date(2026, 1, 1), date(2027, 7, 31)),
    (date(2026, 6, 15), date(2026, 3, 1), date(2027, 9, 30)),
    (date(2026, 7, 15), date(2026, 4, 1), date(2027, 10, 31)),
    (date(2026, 9, 15), date(2026, 6, 1), date(2027, 12, 31)),
    (date(2026, 12, 15), date(2026, 9, 1), date(2028, 3, 31)),
    (date(2027, 1, 2), date(2026, 10, 1), date(2028, 4, 30)),
])
def test_default_feed_window(today, expected_start, expected_end):
    start, end = default_feed_window(today)
    assert start == expected_start
    assert end == expected_end


def test_default_feed_span_and_validation():
    assert default_feed_span(date(2027, 1, 2)) == (date(2026, 10, 1), 578)
    assert default_feed_span(date(2027, 1, 2), '   ') == (date(2026, 10, 1), 578)
    assert default_feed_span(date(2027, 1, 2), ' 2026-12-01 ', 400) == (
        date(2026, 12, 1),
        400,
    )
    with pytest.raises(ValueError, match='month must be between 1 and 12'):
        _shift_year_month(2027, 0, -3)
    with pytest.raises(ValueError, match='override_days must be positive'):
        default_feed_span(date(2027, 1, 2), override_days=0)


# --- Adhika / Nija maasam (drik; SS and vakya month boundaries differ by design) ---

@pytest.mark.parametrize('d,expected', [
    (date(2026, 5, 10), 'Vaishakha'),
    (date(2026, 5, 20), 'Adhika Jyeshtha'),
    (date(2026, 6, 10), 'Adhika Jyeshtha'),
    (date(2026, 6, 20), 'Nija Jyeshtha'),
    (date(2026, 7, 20), 'Ashadha'),
    (date(2023, 8, 1), 'Adhika Shravana'),
], ids=str)
def test_adhika_nija_maasam_drik(d, expected):
    result = DrikGanitaEngine().calculate(d, HYD, include_eclipse=False)
    assert result.maasam == expected


def test_samvatsara_valid_during_adhika_maasam():
    """samvatsara_name must handle the Adhika/Nija prefix in maasam."""
    result = DrikGanitaEngine().calculate(date(2026, 6, 10), HYD, include_eclipse=False)
    assert result.samvatsara == 'Parabhava'
