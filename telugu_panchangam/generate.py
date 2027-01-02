# src/generate.py
"""Entry point: generate all Panchangam ICS feeds."""
import calendar
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

from telugu_panchangam.cities import CITIES
from telugu_panchangam.eclipses import (
    get_eclipse_from_precomputed,
    list_eclipses_in_range,
)
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine
from telugu_panchangam.engines.utils import local_midnight_jd
from telugu_panchangam.engines.vakya import VakyaEngine
from telugu_panchangam.generators.anga_variants import (
    generate_festivals_feed,
    generate_tithi_observances_feed,
)
from telugu_panchangam.generators.calendar_data import calendar_json
from telugu_panchangam.generators.ics import ICSGenerator
from telugu_panchangam.generators.slot_facts import build_slot_fact_table

ENGINES = {
    'drik': DrikGanitaEngine,
    'surya_siddhanta': SuryaSiddhantaEngine,
    'vakya': VakyaEngine,
}


def city_slug(name: str) -> str:
    return name.lower().replace(' ', '-').replace(',', '')


def generate_feeds(
    output_dir: str,
    start: date,
    end: date,
    systems: list[str] | None = None,
    city_names: list[str] | None = None,
) -> None:
    os.makedirs(output_dir, exist_ok=True)
    systems = systems or list(ENGINES.keys())
    locations = [c for c in CITIES if city_names is None or c.name in city_names]
    generator = ICSGenerator()

    jd_start = local_midnight_jd(start - timedelta(days=1), 'Asia/Kolkata')
    jd_end = local_midnight_jd(end + timedelta(days=2), 'UTC')
    print('  Pre-computing eclipses for the generation window...')
    precomputed_eclipses = list_eclipses_in_range(jd_start, jd_end)
    print(f'  Found {len(precomputed_eclipses)} eclipse(s).')

    for system in systems:
        if system not in ENGINES:
            print(f'Unknown system: {system}', file=sys.stderr)
            continue
        engine = ENGINES[system]()
        table = build_slot_fact_table(
            engine, system,
            datetime.combine(start - timedelta(days=1), datetime.min.time(), timezone.utc),
            datetime.combine(end + timedelta(days=2), datetime.min.time(), timezone.utc),
        )
        with open(os.path.join(output_dir, f'{system}.slot-facts-v1.json'), 'w') as stream:
            json.dump(table, stream, separators=(',', ':'))
        for location in locations:
            print(f'  Generating {location.name} / {system}...')
            days = []
            d = start
            while d <= end:
                day = engine.calculate(d, location, include_eclipse=False)
                day.eclipse = get_eclipse_from_precomputed(d, precomputed_eclipses, location)
                days.append(day)
                d += timedelta(days=1)

            base = f'{city_slug(location.name)}-{system.replace("_", "-")}'

            raw = generator.generate(days, system)
            with open(os.path.join(output_dir, f'{base}.ics'), 'wb') as f:
                f.write(raw)

            with open(os.path.join(output_dir, f'{base}.days-v1.json'), 'w') as f:
                f.write(calendar_json(days, system, raw))

            with open(os.path.join(output_dir, f'{base}-festivals.ics'), 'wb') as f:
                f.write(generate_festivals_feed(days, system))

            with open(os.path.join(output_dir, f'{base}-observances.ics'), 'wb') as f:
                f.write(generate_tithi_observances_feed(days, system))


FEED_LOOKBACK_MONTHS = 3
FEED_FORWARD_MONTHS = 15
DEFAULT_OVERRIDE_SPAN_DAYS = 550


def _shift_year_month(year: int, month: int, delta_months: int) -> tuple[int, int]:
    """Shift a 1-indexed (year, month) pair by delta_months across year boundaries."""
    if not 1 <= month <= 12:
        raise ValueError(f'month must be between 1 and 12, got {month}')
    total_months = year * 12 + (month - 1) + delta_months
    shifted_year, zero_based_month = divmod(total_months, 12)
    return shifted_year, zero_based_month + 1


def _last_day_of_month(year: int, month: int) -> date:
    """Return the final calendar date of a 1-indexed (year, month)."""
    _, last_day = calendar.monthrange(year, month)
    return date(year, month, last_day)


def default_feed_window(today: date) -> tuple[date, date]:
    """Feed window: 1st of month -3 through the last day of month +15 (19 months)."""
    start_year, start_month = _shift_year_month(today.year, today.month, -FEED_LOOKBACK_MONTHS)
    end_year, end_month = _shift_year_month(today.year, today.month, FEED_FORWARD_MONTHS)
    start = date(start_year, start_month, 1)
    end = _last_day_of_month(end_year, end_month)
    return start, end


def default_feed_span(
    today: date,
    start_override: str | None = None,
    override_days: int = DEFAULT_OVERRIDE_SPAN_DAYS,
) -> tuple[date, int]:
    """Return (start_date, day_count) aligned with default_feed_window or an ISO start override."""
    if override_days <= 0:
        raise ValueError(f'override_days must be positive, got {override_days}')
    cleaned_override = start_override.strip() if start_override else ''
    if cleaned_override:
        return date.fromisoformat(cleaned_override), override_days
    start, end = default_feed_window(today)
    span_days = (end - start).days + 1
    return start, span_days


if __name__ == '__main__':
    start, end = default_feed_window(date.today())
    print(f'Generating feeds: {start} → {end}')
    generate_feeds(output_dir='feeds', start=start, end=end)
    print('Done.')
