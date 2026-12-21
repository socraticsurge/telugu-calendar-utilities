#!/usr/bin/env python3
"""Generate a deterministic, full-Panchangam daily brief for blog authoring.

Consumes existing public calculation modules without owning new jyotisha rules.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from telugu_panchangam.cities import CITIES  # noqa: E402
from telugu_panchangam.engines.base import ekadashi_name  # noqa: E402
from telugu_panchangam.engines.drik import DrikGanitaEngine  # noqa: E402
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine  # noqa: E402
from telugu_panchangam.engines.utils import get_sunrise, local_midnight_jd  # noqa: E402
from telugu_panchangam.engines.vakya import VakyaEngine  # noqa: E402
from telugu_panchangam.gochara.positions import graha_positions  # noqa: E402
from telugu_panchangam.graha_yuddha import graha_yuddha_periods  # noqa: E402
from telugu_panchangam.ingress import rashi_ingresses  # noqa: E402
from telugu_panchangam.maudhya_calendar import combustion_periods  # noqa: E402
from telugu_panchangam.models.panchangam_day import Location, PanchangamDay  # noqa: E402
from telugu_panchangam.panchanga_shuddhi import assess_shuddhi  # noqa: E402
from telugu_panchangam.panchangam_names import (  # noqa: E402
    GANDA_MOOLA_NAKSHATRAS,
    NAKSHATRA_NAMES,
)
from telugu_panchangam.personal.lagna_hora import (  # noqa: E402
    get_horas,
    get_lagna_transitions,
)
from telugu_panchangam.personal.tarabalam import taras_for_day  # noqa: E402
from telugu_panchangam.personal.tithi_class import is_rikta, tithi_family  # noqa: E402

_IST_NAME = 'Asia/Kolkata'
_IST_ZONE = ZoneInfo(_IST_NAME)
_UTF8 = 'utf-8'
_DATE_FMT = '%Y-%m-%d'
_TIME_FMT = '%H:%M'
_SHORT_DAY_FMT = '%b %d'
_LOCAL_DT_FMT = '%Y-%m-%d %H:%M'
_ARUNODAYA_MINUTES = 96
_DEFAULT_POSTS_DIR = ROOT / 'src' / 'blog' / 'posts'

_CITY_HYDERABAD = 'Hyderabad'
_CITY_TIRUPATI = 'Tirupati'
_K_START = 'start'
_K_TITHI = 'tithi'
_K_NAKSHATRA = 'nakshatra'
_K_VAARAM = 'vaaram'
_K_AUSPICIOUS = 'auspicious'
_K_FESTIVALS = 'festivals'
_K_IS_EKADASHI = 'is_ekadashi'
_K_EKADASHI_NAME = 'ekadashi_name'
_K_IS_POURNAMI = 'is_pournami'
_K_METADATA = 'metadata'
_K_PANCHA_ANGA = 'pancha_anga'
_K_ASSESSMENTS = 'assessments'
_K_MAASAM = 'maasam'
_K_PAKSHAM = 'paksham'
_K_SOLAR_SIGN = 'solar_sign'
_K_SUNRISE = 'sunrise'
_K_TIRUMALA_CUES = 'tirumala_cues'
_K_SAMVATSARA = 'samvatsara'

BLOG_CITY_NAMES: tuple[str, ...] = (
    _CITY_HYDERABAD,
    _CITY_TIRUPATI,
    'Vijayawada',
    'Visakhapatnam',
    'Bengaluru',
    'Chennai',
    'Dubai',
    'London',
    'Sydney',
    'New York',
    'Dallas',
    'San Jose',
)

_TZ_DISPLAY_OVERRIDES: dict[str, str] = {
    'Asia/Dubai': 'GST',
}

_VAARAM_TIRUMALA_SEVA: dict[str, str] = {
    'Adivaram': (
        'Sunday Surya-Narayana contemplation at Tirumala; daily Vaikhanasa '
        'Suprabhatam, Thomala Seva, Koluvu (panchangam reading to Srinivasa), '
        'and Sahasranamarchana.'
    ),
    'Somavaram': (
        'Monday Vishesha Puja inside Ananda Nilayam (Chaturdasha Kalasha '
        'Snapana Tirumanjanam per Vaikhanasa Agama).'
    ),
    'Mangalavaram': (
        'Tuesday Ashtadala Pada Padmaradhana (offering of 108 golden lotuses '
        'at the Lord\'s lotus feet after morning archana).'
    ),
    'Budhavaram': (
        'Wednesday Sahasra Kalashabhishekam (consecrated abhishekam with '
        '1,008 silver vessels and Vedic hymns).'
    ),
    'Guruvaram': (
        'Thursday Tiruppavada Seva (mountain of pulihora with rare Netra '
        'Darshanam when the thick namam is thinned) and evening Poolangi Seva '
        '(floral robe).'
    ),
    'Shukravaram': (
        'Friday Abhishekam to Moolavirat Srinivasa with saffron, civet, and '
        'pachcha karpooram, followed by sacred worship of Sri Alarmelmangai '
        'on His Vaksha-sthala.'
    ),
    'Shanivaram': (
        'Saturday, Lord Venkateswara\'s cherished weekday of manifestation on '
        'Venkatachala, marked by special Sudarshana and Srinivasa archana and '
        'pilgrim vows.'
    ),
}


def resolve_target_date(
    date_arg: str | None = None,
    *,
    tomorrow: bool = False,
    now_ist: datetime | None = None,
) -> date:
    """Resolve the target blog date in Asia/Kolkata."""
    if date_arg:
        try:
            return datetime.strptime(date_arg, _DATE_FMT).date()
        except ValueError as exc:
            raise ValueError(
                f"Invalid date {date_arg!r}; expected YYYY-MM-DD."
            ) from exc
    current = (now_ist or datetime.now(_IST_ZONE)).astimezone(_IST_ZONE).date()
    return current + timedelta(days=1) if tomorrow else current


def _city_by_name(name: str) -> Location:
    return next(city for city in CITIES if city.name == name)


def _tz_label(dt: datetime, tz_name: str) -> str:
    if tz_name in _TZ_DISPLAY_OVERRIDES:
        return _TZ_DISPLAY_OVERRIDES[tz_name]
    raw = dt.astimezone(ZoneInfo(tz_name)).strftime('%Z')
    return raw or tz_name


def _fmt_dt(dt: datetime | None, tz_name: str) -> str | None:
    if dt is None:
        return None
    local_dt = dt.astimezone(ZoneInfo(tz_name))
    return f'{local_dt.strftime(_LOCAL_DT_FMT)} {_tz_label(local_dt, tz_name)}'


def _fmt_hm(dt: datetime | None, tz_name: str) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(ZoneInfo(tz_name)).strftime(_TIME_FMT)


def _serialize_window(window: Any, tz_name: str) -> dict[str, Any] | None:
    if window is None:
        return None
    return {
        'name': window.name,
        _K_START: _fmt_dt(window.start, tz_name),
        'end': _fmt_dt(window.end, tz_name),
        'start_hm': _fmt_hm(window.start, tz_name),
        'end_hm': _fmt_hm(window.end, tz_name),
    }


def _serialize_ghati_window(window: Any, tz_name: str) -> dict[str, Any] | None:
    if window is None:
        return None
    base = _serialize_window(window, tz_name) or {}
    base['start_ghati'] = round(window.start_ghati, 4)
    base['end_ghati'] = round(window.end_ghati, 4)
    return base


def _serialize_maudhya(info: Any) -> dict[str, Any] | None:
    if info is None:
        return None
    return {
        'graha': info.graha,
        'elongation_deg': round(info.elongation_deg, 3),
        'combust': info.combust,
        'threshold_deg': info.threshold_deg,
    }


def _serialize_eclipse(eclipse: Any, tz_name: str) -> dict[str, Any] | None:
    if eclipse is None:
        return None
    return {
        'kind': eclipse.kind,
        'subtype': eclipse.subtype,
        'visible': eclipse.visible,
        _K_START: _fmt_dt(eclipse.start, tz_name),
        'end': _fmt_dt(eclipse.end, tz_name),
        'sutak_start': _fmt_dt(eclipse.sutak_start, tz_name),
        'sutak_end': _fmt_dt(eclipse.sutak_end, tz_name),
    }


def _solar_month_context(
    engine: DrikGanitaEngine,
    target_date: date,
    location: Location,
    current_sign: str,
) -> dict[str, Any]:
    ingresses = rashi_ingresses(
        target_date - timedelta(days=34),
        target_date + timedelta(days=1),
        planets=['Sun'],
    )
    matching = [ing for ing in ingresses if ing.rashi == current_sign]
    recent_ingress = _fmt_dt(matching[-1].enters, location.timezone) if matching else None
    sunrise_days = 0
    cursor = target_date
    for _ in range(33):
        probe = engine.calculate(cursor, location, include_eclipse=False)
        if probe.solar_sign != current_sign:
            break
        sunrise_days += 1
        cursor -= timedelta(days=1)
    return {
        'current_solar_sign': current_sign,
        'recent_sun_ingress': recent_ingress,
        'sunrise_day_in_solar_sign': sunrise_days,
    }


def _pancha_anga_payload(
    day: PanchangamDay,
    next_day: PanchangamDay,
    tz_name: str,
) -> dict[str, Any]:
    changes_tithi = day.tithi.end < next_day.sunrise
    has_kshaya_tithi = changes_tithi and (day.tithi.end < next_day.tithi.start)
    changes_nakshatra = day.nakshatra.end < next_day.sunrise
    return {
        _K_TITHI: {
            'name': day.tithi.name,
            _K_START: _fmt_dt(day.tithi.start, tz_name),
            'end': _fmt_dt(day.tithi.end, tz_name),
            'family': tithi_family(day.tithi.name),
            'is_rikta': is_rikta(day.tithi.name),
            'transitions_before_next_sunrise': changes_tithi,
            'has_intraday_kshaya_gap': has_kshaya_tithi,
            'next_sunrise_tithi': next_day.tithi.name,
        },
        _K_NAKSHATRA: {
            'name': day.nakshatra.name,
            _K_START: _fmt_dt(day.nakshatra.start, tz_name),
            'end': _fmt_dt(day.nakshatra.end, tz_name),
            'pada': day.nakshatra_pada,
            'mukha': day.nakshatra_mukha,
            'in_panchaka_nakshatra': day.in_panchaka_nakshatra,
            'is_ganda_moola': day.nakshatra.name in GANDA_MOOLA_NAKSHATRAS,
            'transitions_before_next_sunrise': changes_nakshatra,
            'next_sunrise_nakshatra': next_day.nakshatra.name,
        },
        'yoga': _serialize_window(day.yoga, tz_name),
        'karana': [_serialize_window(span, tz_name) for span in day.karana],
        _K_VAARAM: {
            'name': day.vaaram,
            'disha_shoola_direction': day.disha_shoola_direction,
        },
    }


def _windows_payload(day: PanchangamDay, tz_name: str) -> dict[str, Any]:
    return {
        _K_AUSPICIOUS: {
            'brahma_muhurta': _serialize_window(day.brahma_muhurta, tz_name),
            'abhijit_muhurta': _serialize_window(day.abhijit_muhurta, tz_name),
            'amrita_kalam': [_serialize_window(w, tz_name) for w in day.amrita_kalam],
        },
        'inauspicious': {
            'rahu_kalam': _serialize_window(day.rahu_kalam, tz_name),
            'gulika_kalam': _serialize_window(day.gulika_kalam, tz_name),
            'yamagandam': _serialize_window(day.yamagandam, tz_name),
            'varjyam': [_serialize_window(w, tz_name) for w in day.varjyam],
            'durmuhurtham': [_serialize_window(w, tz_name) for w in day.durmuhurtham],
            'vishaghati': [_serialize_ghati_window(w, tz_name) for w in day.vishaghati],
            'bhadra_mukha': _serialize_ghati_window(day.bhadra_mukha, tz_name),
            'bhadra_puchha': _serialize_ghati_window(day.bhadra_puchha, tz_name),
            'sankramana_avoidance': _serialize_window(day.sankramana_avoidance, tz_name),
        },
        'choghadiya': [_serialize_window(w, tz_name) for w in day.choghadiya],
        'horas': [_serialize_window(w, tz_name) for w in get_horas(day)],
        'lagna_transitions': [
            _serialize_window(w, tz_name) for w in get_lagna_transitions(day)
        ],
    }


def _assessments_payload(day: PanchangamDay) -> dict[str, Any]:
    shuddhi = assess_shuddhi(day)
    auspicious_stars = [
        item['janma_nakshatra']
        for item in taras_for_day(day.nakshatra.name, NAKSHATRA_NAMES)
        if item[_K_AUSPICIOUS]
    ]
    panchaka = (
        {
            'remainder': day.panchaka_rahita.remainder,
            'name': day.panchaka_rahita.name,
            _K_AUSPICIOUS: day.panchaka_rahita.auspicious,
            'avoid_for': list(day.panchaka_rahita.avoid_for),
        }
        if day.panchaka_rahita
        else None
    )
    return {
        'panchanga_shuddhi': {
            'shuddha_count': shuddhi.shuddha_count,
            'verdict': shuddhi.verdict,
            'limbs': [
                {
                    'limb': limb.limb,
                    'value': limb.value,
                    'quality': limb.quality,
                    'shuddha': limb.shuddha,
                    'reason': limb.reason,
                }
                for limb in shuddhi.limbs
            ],
        },
        'anandadi_yoga': day.anandadi_yoga,
        'panchaka_rahita': panchaka,
        'tarabalam_auspicious_birth_stars': auspicious_stars,
    }


def _observances_payload(day: PanchangamDay, tz_name: str) -> dict[str, Any]:
    named_ek = (
        ekadashi_name(day.maasam, day.paksham, day.solar_sign)
        if day.is_ekadashi
        else None
    )
    return {
        _K_FESTIVALS: list(day.festivals),
        'special_yogas': list(day.special_yogas),
        'special_notes': list(day.special_notes),
        _K_IS_EKADASHI: day.is_ekadashi,
        _K_EKADASHI_NAME: named_ek,
        'is_amavasya': day.is_amavasya,
        _K_IS_POURNAMI: day.is_pournami,
        'is_pradosham': day.is_pradosham,
        'is_shani_pradosham': day.is_shani_pradosham,
        'is_soma_pradosham': day.is_soma_pradosham,
        'is_sankranti': day.is_sankranti,
        'sankramanam': day.sankramanam,
        'is_khar_maasa': day.is_khar_maasa,
        'khar_maasa_name': day.khar_maasa_name,
        'is_pitru_paksha': day.is_pitru_paksha,
        'simha_stha_guru': day.simha_stha_guru,
        'simha_stha_shukra': day.simha_stha_shukra,
        'guru_maudhya': _serialize_maudhya(day.guru_maudhya),
        'shukra_maudhya': _serialize_maudhya(day.shukra_maudhya),
        'eclipse': _serialize_eclipse(day.eclipse, tz_name),
    }


def _full_city_panchangam(
    engine: DrikGanitaEngine,
    target_date: date,
    location: Location,
) -> dict[str, Any]:
    day = engine.calculate(target_date, location)
    next_day = engine.calculate(target_date + timedelta(days=1), location)
    tz_name = location.timezone
    arunodaya = day.sunrise - timedelta(minutes=_ARUNODAYA_MINUTES)
    ghati = (
        {
            _K_SUNRISE: _fmt_dt(day.ghati_clock.sunrise, tz_name),
            'next_sunrise': _fmt_dt(day.ghati_clock.next_sunrise, tz_name),
            'seconds_per_ghati': round(day.ghati_clock.seconds_per_ghati, 3),
        }
        if day.ghati_clock
        else None
    )
    return {
        _K_METADATA: {
            _K_SAMVATSARA: day.samvatsara,
            'ayanam': day.ayanam,
            'rituvu': day.rituvu,
            _K_MAASAM: day.maasam,
            _K_PAKSHAM: day.paksham,
            _K_VAARAM: day.vaaram,
            _K_SOLAR_SIGN: day.solar_sign,
            'lunar_sign': day.lunar_sign,
            'solar_month_context': _solar_month_context(
                engine, target_date, location, day.solar_sign
            ),
        },
        _K_PANCHA_ANGA: _pancha_anga_payload(day, next_day, tz_name),
        'sky_markers': {
            'arunodaya': _fmt_dt(arunodaya, tz_name),
            _K_SUNRISE: _fmt_dt(day.sunrise, tz_name),
            'sunset': _fmt_dt(day.sunset, tz_name),
            'moonrise': _fmt_dt(day.moonrise, tz_name),
            'moonset': _fmt_dt(day.moonset, tz_name),
            'ghati_clock': ghati,
        },
        'windows': _windows_payload(day, tz_name),
        _K_ASSESSMENTS: _assessments_payload(day),
        'observances': _observances_payload(day, tz_name),
    }


def _compact_arc_day(day: PanchangamDay, tz_name: str) -> dict[str, Any]:
    named_ek = (
        ekadashi_name(day.maasam, day.paksham, day.solar_sign)
        if day.is_ekadashi
        else None
    )
    return {
        'date': day.date.isoformat(),
        _K_VAARAM: day.vaaram,
        _K_MAASAM: day.maasam,
        _K_PAKSHAM: day.paksham,
        _K_SOLAR_SIGN: day.solar_sign,
        _K_TITHI: day.tithi.name,
        'tithi_start': _fmt_dt(day.tithi.start, tz_name),
        'tithi_end': _fmt_dt(day.tithi.end, tz_name),
        _K_NAKSHATRA: day.nakshatra.name,
        _K_SUNRISE: _fmt_hm(day.sunrise, tz_name),
        _K_FESTIVALS: list(day.festivals),
        _K_IS_EKADASHI: day.is_ekadashi,
        _K_EKADASHI_NAME: named_ek,
        'is_pradosham': day.is_pradosham,
        _K_IS_POURNAMI: day.is_pournami,
        'is_amavasya': day.is_amavasya,
        'sankramanam': day.sankramanam,
    }


def _ekadashi_parana_notes(
    prev_day: PanchangamDay,
    curr_day: PanchangamDay,
    next_day: PanchangamDay,
    tz_name: str,
) -> list[str]:
    notes: list[str] = []
    if prev_day.is_ekadashi:
        prev_name = ekadashi_name(prev_day.maasam, prev_day.paksham, prev_day.solar_sign)
        hari_vasara_end = curr_day.tithi.start + (curr_day.tithi.end - curr_day.tithi.start) / 4
        parana_open = max(curr_day.sunrise, hari_vasara_end)
        notes.append(
            f'Dwadashi Parana day following {prev_name} Ekadashi: Hari Vasara ends '
            f'{_fmt_dt(hari_vasara_end, tz_name)}; Parana opens at '
            f'{_fmt_dt(parana_open, tz_name)} before {curr_day.tithi.name} ends '
            f'{_fmt_dt(curr_day.tithi.end, tz_name)}.'
        )
        if prev_name and 'Vaikunta' in prev_name:
            notes.append(
                'Mukkoti Dwadashi (Swami Pushkarini Teertha Mukkoti): dawn Sudarshana '
                'Chakra Snanam at Tirumala Swami Pushkarini.'
            )
    if curr_day.is_ekadashi:
        curr_name = ekadashi_name(curr_day.maasam, curr_day.paksham, curr_day.solar_sign)
        arunodaya = curr_day.sunrise - timedelta(minutes=_ARUNODAYA_MINUTES)
        shuddha = curr_day.tithi.start <= arunodaya
        rule_note = (
            'Arunodaya is free of Dashami (Smarta and Vaishnava unite).'
            if shuddha
            else 'Dashami touches Arunodaya (check Smarta vs. Vaishnava split).'
        )
        notes.append(f'{curr_name} Ekadashi fasting day today. {rule_note}')
    if next_day.is_ekadashi:
        next_name = ekadashi_name(next_day.maasam, next_day.paksham, next_day.solar_sign)
        notes.append(
            f'Dashami preparation eve before tomorrow\'s {next_name} Ekadashi '
            '(traditional Tulasi gathering and light sattvika supper).'
        )
    return notes


def _three_day_arc(engine: DrikGanitaEngine, target_date: date, location: Location) -> dict[str, Any]:
    prev_day = engine.calculate(target_date - timedelta(days=1), location)
    curr_day = engine.calculate(target_date, location)
    next_day = engine.calculate(target_date + timedelta(days=1), location)
    tz_name = location.timezone
    notes = _ekadashi_parana_notes(prev_day, curr_day, next_day, tz_name)
    if curr_day.solar_sign == 'Dhanu':
        notes.append(
            'Dhanurmasam active (Sun in Dhanu Rashi): dawn Tiruppavai and Bilva-leaf '
            'archana tradition.'
        )
    if curr_day.is_pradosham:
        notes.append('Pradosham evening observance active today.')
    if curr_day.sankramanam:
        notes.append(f'Solar Sankramanam today: Sun enters {curr_day.sankramanam}.')
    if curr_day.festivals:
        notes.append(f"Festivals today: {', '.join(curr_day.festivals)}.")
    return {
        'yesterday': _compact_arc_day(prev_day, tz_name),
        'today': _compact_arc_day(curr_day, tz_name),
        'tomorrow': _compact_arc_day(next_day, tz_name),
        'arc_notes': notes,
    }


def _compare_systems_for_city(target_date: date, location: Location) -> dict[str, Any]:
    engines = {
        'drik': DrikGanitaEngine(),
        'surya_siddhanta': SuryaSiddhantaEngine(),
        'vakya': VakyaEngine(),
    }
    by_sys: dict[str, dict[str, Any]] = {}
    for name, eng in engines.items():
        day = eng.calculate(target_date, location, include_eclipse=False)
        by_sys[name] = {
            _K_SAMVATSARA: day.samvatsara,
            _K_MAASAM: day.maasam,
            _K_PAKSHAM: day.paksham,
            _K_TITHI: day.tithi.name,
            _K_NAKSHATRA: day.nakshatra.name,
            'yoga': day.yoga.name,
            _K_IS_EKADASHI: day.is_ekadashi,
            _K_FESTIVALS: list(day.festivals),
        }
    tithis = {info[_K_TITHI] for info in by_sys.values()}
    nakshatras = {info[_K_NAKSHATRA] for info in by_sys.values()}
    divergences: list[str] = []
    if len(tithis) > 1:
        divergences.append(
            'Tithi differs across systems: '
            + ', '.join(f"{sys_name}={info[_K_TITHI]}" for sys_name, info in by_sys.items())
        )
    if len(nakshatras) > 1:
        divergences.append(
            'Nakshatra differs across systems: '
            + ', '.join(f"{sys_name}={info[_K_NAKSHATRA]}" for sys_name, info in by_sys.items())
        )
    return {
        'systems': by_sys,
        'all_agree_on_tithi': len(tithis) == 1,
        'all_agree_on_nakshatra': len(nakshatras) == 1,
        'divergences': divergences,
    }


def _planetary_sky(target_date: date, hyderabad: Location) -> dict[str, Any]:
    geopos = [hyderabad.lon, hyderabad.lat, 0.0]
    jd_sunrise = get_sunrise(local_midnight_jd(target_date, hyderabad.timezone), geopos)
    positions = graha_positions(jd_sunrise)
    ingresses = [
        {
            'planet': item.planet,
            'rashi': item.rashi,
            'enters_ist': _fmt_dt(item.enters, _IST_NAME),
            'exits_ist': _fmt_dt(item.exits, _IST_NAME),
        }
        for item in rashi_ingresses(
            target_date - timedelta(days=3),
            target_date + timedelta(days=7),
        )
    ]
    combustions = [
        {
            'planet': item.planet,
            'enters_ist': _fmt_dt(item.enters, _IST_NAME),
            'exits_ist': _fmt_dt(item.exits, _IST_NAME),
        }
        for item in combustion_periods(target_date, target_date, hyderabad)
    ]
    wars = [
        {
            'planet1': war.planet1,
            'planet2': war.planet2,
            'winner': war.winner,
            'loser': war.loser,
            'starts_ist': _fmt_dt(war.starts, _IST_NAME),
            'exact_ist': _fmt_dt(war.exact, _IST_NAME),
            'ends_ist': _fmt_dt(war.ends, _IST_NAME),
            'min_separation_arcmin': war.min_separation_arcmin,
        }
        for war in graha_yuddha_periods(
            target_date - timedelta(days=1),
            target_date + timedelta(days=1),
        )
    ]
    return {
        'graha_positions': positions,
        'nearby_ingresses': ingresses,
        'active_combustions': combustions,
        'active_graha_yuddha': wars,
    }


def _short_local_span(start: datetime, end: datetime, tz_name: str) -> str:
    zone = ZoneInfo(tz_name)
    s_loc = start.astimezone(zone)
    e_loc = end.astimezone(zone)
    return f"{s_loc.strftime(_SHORT_DAY_FMT)} `{s_loc.strftime(_TIME_FMT)}` → {e_loc.strftime(_SHORT_DAY_FMT)} `{e_loc.strftime(_TIME_FMT)}`"


def _diaspora_payload(
    engine: DrikGanitaEngine,
    target_date: date,
    india_tithi: str,
) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    shifts: list[str] = []
    table_lines = [
        f'| City | Sunrise ({target_date.strftime(_SHORT_DAY_FMT)}) | Sunrise Tithi & Local Span | Sunrise Nakshatra & Local Span | Brahma Muhurta · Rahu Kalam |',
        '| --- | --- | --- | --- | --- |',
    ]
    for name in BLOG_CITY_NAMES:
        loc = _city_by_name(name)
        day = engine.calculate(target_date, loc, include_eclipse=False)
        tz_lbl = _tz_label(day.sunrise, loc.timezone)
        differs = day.tithi.name != india_tithi
        if differs:
            shifts.append(
                f'{name} ({tz_lbl}) has {day.tithi.name} at local sunrise '
                f'({_fmt_hm(day.sunrise, loc.timezone)}), whereas India has {india_tithi}.'
            )
        brahma = f'`{_fmt_hm(day.brahma_muhurta.start, loc.timezone)}-{_fmt_hm(day.brahma_muhurta.end, loc.timezone)}`'
        rahu = f'`{_fmt_hm(day.rahu_kalam.start, loc.timezone)}-{_fmt_hm(day.rahu_kalam.end, loc.timezone)}`'
        tithi_span = _short_local_span(day.tithi.start, day.tithi.end, loc.timezone)
        nak_span = _short_local_span(day.nakshatra.start, day.nakshatra.end, loc.timezone)
        table_lines.append(
            f'| **{name}** (`{tz_lbl}`) | `{_fmt_hm(day.sunrise, loc.timezone)}` | '
            f'**{day.tithi.name}** ({tithi_span}) | **{day.nakshatra.name}** ({nak_span}) | '
            f'BM {brahma} · RK {rahu} |'
        )
        rows.append({
            'city': name,
            'timezone': loc.timezone,
            'tz_label': tz_lbl,
            _K_SUNRISE: _fmt_hm(day.sunrise, loc.timezone),
            'sunset': _fmt_hm(day.sunset, loc.timezone),
            'brahma_muhurta': _serialize_window(day.brahma_muhurta, loc.timezone),
            'rahu_kalam': _serialize_window(day.rahu_kalam, loc.timezone),
            _K_TITHI: {
                'name': day.tithi.name,
                _K_START: _fmt_dt(day.tithi.start, loc.timezone),
                'end': _fmt_dt(day.tithi.end, loc.timezone),
            },
            _K_NAKSHATRA: {
                'name': day.nakshatra.name,
                _K_START: _fmt_dt(day.nakshatra.start, loc.timezone),
                'end': _fmt_dt(day.nakshatra.end, loc.timezone),
            },
            _K_FESTIVALS: list(day.festivals),
            _K_IS_EKADASHI: day.is_ekadashi,
            'differs_from_india_tithi': differs,
        })
    return {
        'cities': rows,
        'diaspora_shifts': shifts,
        'markdown_table': '\n'.join(table_lines),
    }


def _tirumala_cues(
    tirupati_ref: dict[str, Any],
    arc: dict[str, Any],
) -> dict[str, Any]:
    meta = tirupati_ref[_K_METADATA]
    anga = tirupati_ref[_K_PANCHA_ANGA]
    obs = tirupati_ref['observances']
    alignments: list[str] = []

    if meta[_K_SOLAR_SIGN] == 'Dhanu':
        day_no = meta['solar_month_context']['sunrise_day_in_solar_sign']
        alignments.append(
            f'Dhanurmasa Vaikhanasa Agama liturgy at Ananda Nilayam (sunrise #{day_no} in Dhanu): '
            'morning Sahasranamarchana with Bilva leaves instead of Tulasi, Sri Andal\'s '
            'Tiruppavai replacing Suprabhatam, and Sri Krishna Swamy receiving Ekanta Seva.'
        )
    if anga[_K_NAKSHATRA]['name'] == 'Shravana':
        alignments.append(
            'Shravana Nakshatram — Lord Sri Venkateswara\'s monthly birth star, celebrated '
            'with special Snapana Tirumanjanam and procession at Tirumala.'
        )
    if anga[_K_NAKSHATRA]['name'] in ('Rohini', 'Punarvasu'):
        alignments.append(
            f"{anga[_K_NAKSHATRA]['name']} Nakshatram — sacred star alignment honoured in "
            'parivara shrines inside Tirumala temple.'
        )
    if obs[_K_IS_POURNAMI]:
        alignments.append(
            'Pournami Garuda Seva at Tirumala: Sri Malayappa Swamy rides Garuda Vahanam '
            'along the four Mada streets.'
        )
    if obs[_K_IS_EKADASHI]:
        alignments.append(
            f"Ekadashi observance at Tirumala ({obs[_K_EKADASHI_NAME]} Ekadashi)."
        )
    if arc['yesterday'][_K_EKADASHI_NAME] == 'Mokshada (Vaikunta)':
        alignments.append(
            'Swami Pushkarini Teertha Mukkoti (Mukkoti Dwadashi): dawn Sudarshana '
            'Chakrathalwar Snanam when 3.5 crore sacred tirthas enter Swami Pushkarini.'
        )
    return {
        'vaaram_seva': _VAARAM_TIRUMALA_SEVA.get(meta[_K_VAARAM], ''),
        'special_alignments': alignments,
    }


def _parse_recent_post(path: Path) -> dict[str, Any] | None:
    raw = path.read_text(encoding=_UTF8).replace('\r\n', '\n')
    if not raw.startswith('---\n'):
        return None
    end_idx = raw.find('\n---\n', 4)
    if end_idx == -1:
        return None
    attrs: dict[str, str] = {}
    for line in raw[4:end_idx].splitlines():
        if ':' in line and not line.lstrip().startswith('#'):
            key, val = line.split(':', 1)
            attrs[key.strip()] = val.strip().strip('\'"')
    body = raw[end_idx + 5 :]
    headings = [
        line.lstrip('#').strip()
        for line in body.splitlines()
        if line.strip().startswith('## ')
    ]
    return {
        'slug': attrs.get('slug', path.stem),
        'date': attrs.get('date', ''),
        'title': attrs.get('title', ''),
        'tags': [t.strip() for t in attrs.get('tags', '').split(',') if t.strip()],
        'summary': attrs.get('summary', ''),
        'headings': headings,
    }


def _recent_posts(posts_dir: Path) -> list[dict[str, Any]]:
    if not posts_dir.is_dir():
        return []
    posts = [
        parsed
        for md_path in sorted(posts_dir.glob('*.md'))
        if (parsed := _parse_recent_post(md_path)) is not None
    ]
    posts.sort(key=lambda item: str(item['date']), reverse=True)
    return posts[:30]


def build_daily_blog_brief(
    target_date: date,
    *,
    posts_dir: Path | None = None,
) -> dict[str, Any]:
    """Assemble the complete, deterministic Panchangam brief for `target_date`."""
    drik = DrikGanitaEngine()
    hyderabad = _city_by_name(_CITY_HYDERABAD)
    tirupati = _city_by_name(_CITY_TIRUPATI)

    hyd_ref = _full_city_panchangam(drik, target_date, hyderabad)
    tir_ref = _full_city_panchangam(drik, target_date, tirupati)
    arc = _three_day_arc(drik, target_date, tirupati)
    india_tithi = tir_ref[_K_PANCHA_ANGA][_K_TITHI]['name']

    return {
        'target_date': target_date.isoformat(),
        'previous_date': (target_date - timedelta(days=1)).isoformat(),
        'next_date': (target_date + timedelta(days=1)).isoformat(),
        'civil_weekday': target_date.strftime('%A'),
        'reference_panchangam': {
            _CITY_HYDERABAD: hyd_ref,
            _CITY_TIRUPATI: tir_ref,
        },
        'three_day_arc': arc,
        'system_comparison': {
            _CITY_HYDERABAD: _compare_systems_for_city(target_date, hyderabad),
            _CITY_TIRUPATI: _compare_systems_for_city(target_date, tirupati),
        },
        'planetary_sky': _planetary_sky(target_date, hyderabad),
        'diaspora_cities': _diaspora_payload(drik, target_date, india_tithi),
        _K_TIRUMALA_CUES: _tirumala_cues(tir_ref, arc),
        'recent_posts': _recent_posts(posts_dir or _DEFAULT_POSTS_DIR),
    }


def format_brief_markdown(brief: dict[str, Any]) -> str:
    """Render a scannable Markdown digest from `build_daily_blog_brief`."""
    tir = brief['reference_panchangam'][_CITY_TIRUPATI]
    meta = tir[_K_METADATA]
    anga = tir[_K_PANCHA_ANGA]
    shuddhi = tir[_K_ASSESSMENTS]['panchanga_shuddhi']
    lines = [
        f"# Daily Blog Panchangam Brief — {brief['target_date']} ({brief['civil_weekday']})",
        '',
        '## Core Tirupati Snapshot (Drik Ganita)',
        f"- **Samvatsara / Ayanam / Rituvu:** {meta[_K_SAMVATSARA]} · {meta['ayanam']} · {meta['rituvu']}",
        f"- **Lunar Maasam / Paksham:** {meta[_K_MAASAM]} · {meta[_K_PAKSHAM]}",
        f"- **Solar Sign:** {meta[_K_SOLAR_SIGN]} (Lunar Sign: {meta['lunar_sign']})",
        f"- **Vaaram:** {meta[_K_VAARAM]} (Disha Shoola: {anga[_K_VAARAM]['disha_shoola_direction']})",
        f"- **Tithi:** {anga[_K_TITHI]['name']} ({anga[_K_TITHI][_K_START]} → {anga[_K_TITHI]['end']}, family: {anga[_K_TITHI]['family']})",
        f"- **Nakshatra:** {anga[_K_NAKSHATRA]['name']} pada {anga[_K_NAKSHATRA]['pada']} ({anga[_K_NAKSHATRA][_K_START]} → {anga[_K_NAKSHATRA]['end']})",
        f"- **Yoga:** {anga['yoga']['name']} ({anga['yoga'][_K_START]} → {anga['yoga']['end']})",
        f"- **Panchanga Shuddhi:** {shuddhi['verdict']} ({shuddhi['shuddha_count']}/5) · Anandadi: {tir[_K_ASSESSMENTS]['anandadi_yoga']}",
        '',
        '## Three-Day Relational Arc',
    ]
    for note in brief['three_day_arc']['arc_notes'] or ['Standard daily transition without multi-day vrata split.']:
        lines.append(f'- {note}')
    lines.extend([
        '',
        '## Tirumala & Sri Venkateswara Liturgical Cues',
        f"- **Weekday Seva:** {brief[_K_TIRUMALA_CUES]['vaaram_seva']}",
    ])
    for alignment in brief[_K_TIRUMALA_CUES]['special_alignments']:
        lines.append(f'- {alignment}')
    lines.extend([
        '',
        '## Pre-Verified 12-City Timings Table',
        '',
        brief['diaspora_cities']['markdown_table'],
    ])
    return '\n'.join(lines) + '\n'


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--date', help='Target date in YYYY-MM-DD format')
    parser.add_argument(
        '--tomorrow',
        action='store_true',
        help='Use tomorrow in Asia/Kolkata when --date is omitted',
    )
    parser.add_argument(
        '--format',
        choices=('json', 'markdown'),
        default='json',
        help='Output format (default: json)',
    )
    parser.add_argument('--output', help='Optional file path to write output')
    args = parser.parse_args(argv)

    target = resolve_target_date(args.date, tomorrow=args.tomorrow)
    brief = build_daily_blog_brief(target)
    rendered = (
        json.dumps(brief, indent=2, ensure_ascii=False) + '\n'
        if args.format == 'json'
        else format_brief_markdown(brief)
    )
    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(rendered, encoding=_UTF8)
    else:
        sys.stdout.write(rendered)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
