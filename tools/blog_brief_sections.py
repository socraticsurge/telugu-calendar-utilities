"""Single-city Panchangam serialization helpers for the daily blog brief."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from telugu_panchangam.cities import CITIES
from telugu_panchangam.engines.base import ekadashi_name
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.ingress import rashi_ingresses
from telugu_panchangam.models.panchangam_day import Location, PanchangamDay
from telugu_panchangam.panchanga_shuddhi import assess_shuddhi
from telugu_panchangam.panchangam_names import (
    GANDA_MOOLA_NAKSHATRAS,
    NAKSHATRA_NAMES,
)
from telugu_panchangam.personal.lagna_hora import get_horas, get_lagna_transitions
from telugu_panchangam.personal.tarabalam import taras_for_day
from telugu_panchangam.personal.tithi_class import is_rikta, tithi_family

IST_NAME = 'Asia/Kolkata'
TIME_FMT = '%H:%M'
ARUNODAYA_MINUTES = 96
_LOCAL_DT_FMT = '%Y-%m-%d %H:%M'

K_START = 'start'
K_TITHI = 'tithi'
K_NAKSHATRA = 'nakshatra'
K_VAARAM = 'vaaram'
K_AUSPICIOUS = 'auspicious'
K_FESTIVALS = 'festivals'
K_IS_EKADASHI = 'is_ekadashi'
K_EKADASHI_NAME = 'ekadashi_name'
K_IS_POURNAMI = 'is_pournami'
K_METADATA = 'metadata'
K_PANCHA_ANGA = 'pancha_anga'
K_ASSESSMENTS = 'assessments'
K_MAASAM = 'maasam'
K_PAKSHAM = 'paksham'
K_SOLAR_SIGN = 'solar_sign'
K_SUNRISE = 'sunrise'
K_SAMVATSARA = 'samvatsara'

_TZ_DISPLAY_OVERRIDES: dict[str, str] = {
    'Asia/Dubai': 'GST',
}


def city_by_name(name: str) -> Location:
    return next(city for city in CITIES if city.name == name)


def tz_label(dt: datetime, tz_name: str) -> str:
    if tz_name in _TZ_DISPLAY_OVERRIDES:
        return _TZ_DISPLAY_OVERRIDES[tz_name]
    return dt.astimezone(ZoneInfo(tz_name)).strftime('%Z') or tz_name


def fmt_dt(dt: datetime | None, tz_name: str) -> str | None:
    if dt is None:
        return None
    local_dt = dt.astimezone(ZoneInfo(tz_name))
    return f'{local_dt.strftime(_LOCAL_DT_FMT)} {tz_label(local_dt, tz_name)}'


def fmt_hm(dt: datetime | None, tz_name: str) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(ZoneInfo(tz_name)).strftime(TIME_FMT)


def serialize_window(window: Any, tz_name: str) -> dict[str, Any] | None:
    if window is None:
        return None
    return {
        'name': window.name,
        K_START: fmt_dt(window.start, tz_name),
        'end': fmt_dt(window.end, tz_name),
        'start_hm': fmt_hm(window.start, tz_name),
        'end_hm': fmt_hm(window.end, tz_name),
    }


def _serialize_ghati_window(window: Any, tz_name: str) -> dict[str, Any] | None:
    if window is None:
        return None
    base = serialize_window(window, tz_name) or {}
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
        K_START: fmt_dt(eclipse.start, tz_name),
        'end': fmt_dt(eclipse.end, tz_name),
        'sutak_start': fmt_dt(eclipse.sutak_start, tz_name),
        'sutak_end': fmt_dt(eclipse.sutak_end, tz_name),
    }


def _solar_month_context(
    engine: DrikGanitaEngine,
    target_date: date,
    location: Location,
) -> dict[str, Any]:
    current_day = engine.calculate(target_date, location, include_eclipse=False)
    current_sign = current_day.solar_sign
    ingresses = rashi_ingresses(
        target_date - timedelta(days=34),
        target_date + timedelta(days=1),
        planets=['Sun'],
    )
    matching = [ing for ing in ingresses if ing.rashi == current_sign]
    recent_ingress = fmt_dt(matching[-1].enters, location.timezone) if matching else None
    sunrise_days = 0
    for offset in range(33):
        probe = engine.calculate(
            target_date - timedelta(days=offset), location, include_eclipse=False
        )
        if probe.solar_sign != current_sign:
            break
        sunrise_days += 1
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
    return {
        K_TITHI: {
            'name': day.tithi.name,
            K_START: fmt_dt(day.tithi.start, tz_name),
            'end': fmt_dt(day.tithi.end, tz_name),
            'family': tithi_family(day.tithi.name),
            'is_rikta': is_rikta(day.tithi.name),
            'transitions_before_next_sunrise': changes_tithi,
            'has_intraday_kshaya_gap': changes_tithi and (day.tithi.end < next_day.tithi.start),
            'next_sunrise_tithi': next_day.tithi.name,
        },
        K_NAKSHATRA: {
            'name': day.nakshatra.name,
            K_START: fmt_dt(day.nakshatra.start, tz_name),
            'end': fmt_dt(day.nakshatra.end, tz_name),
            'pada': day.nakshatra_pada,
            'mukha': day.nakshatra_mukha,
            'in_panchaka_nakshatra': day.in_panchaka_nakshatra,
            'is_ganda_moola': day.nakshatra.name in GANDA_MOOLA_NAKSHATRAS,
            'transitions_before_next_sunrise': day.nakshatra.end < next_day.sunrise,
            'next_sunrise_nakshatra': next_day.nakshatra.name,
        },
        'yoga': serialize_window(day.yoga, tz_name),
        'karana': [serialize_window(span, tz_name) for span in day.karana],
        K_VAARAM: {
            'name': day.vaaram,
            'disha_shoola_direction': day.disha_shoola_direction,
        },
    }


def _windows_payload(day: PanchangamDay, tz_name: str) -> dict[str, Any]:
    return {
        K_AUSPICIOUS: {
            'brahma_muhurta': serialize_window(day.brahma_muhurta, tz_name),
            'abhijit_muhurta': serialize_window(day.abhijit_muhurta, tz_name),
            'amrita_kalam': [serialize_window(w, tz_name) for w in day.amrita_kalam],
        },
        'inauspicious': {
            'rahu_kalam': serialize_window(day.rahu_kalam, tz_name),
            'gulika_kalam': serialize_window(day.gulika_kalam, tz_name),
            'yamagandam': serialize_window(day.yamagandam, tz_name),
            'varjyam': [serialize_window(w, tz_name) for w in day.varjyam],
            'durmuhurtham': [serialize_window(w, tz_name) for w in day.durmuhurtham],
            'vishaghati': [_serialize_ghati_window(w, tz_name) for w in day.vishaghati],
            'bhadra_mukha': _serialize_ghati_window(day.bhadra_mukha, tz_name),
            'bhadra_puchha': _serialize_ghati_window(day.bhadra_puchha, tz_name),
            'sankramana_avoidance': serialize_window(day.sankramana_avoidance, tz_name),
        },
        'choghadiya': [serialize_window(w, tz_name) for w in day.choghadiya],
        'horas': [serialize_window(w, tz_name) for w in get_horas(day)],
        'lagna_transitions': [
            serialize_window(w, tz_name) for w in get_lagna_transitions(day)
        ],
    }


def _assessments_payload(day: PanchangamDay) -> dict[str, Any]:
    shuddhi = assess_shuddhi(day)
    auspicious_stars = [
        item['janma_nakshatra']
        for item in taras_for_day(day.nakshatra.name, NAKSHATRA_NAMES)
        if item[K_AUSPICIOUS]
    ]
    panchaka = (
        {
            'remainder': day.panchaka_rahita.remainder,
            'name': day.panchaka_rahita.name,
            K_AUSPICIOUS: day.panchaka_rahita.auspicious,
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
        K_FESTIVALS: list(day.festivals),
        'special_yogas': list(day.special_yogas),
        'special_notes': list(day.special_notes),
        K_IS_EKADASHI: day.is_ekadashi,
        K_EKADASHI_NAME: named_ek,
        'is_amavasya': day.is_amavasya,
        K_IS_POURNAMI: day.is_pournami,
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


def full_city_panchangam(
    engine: DrikGanitaEngine,
    target_date: date,
    location: Location,
) -> dict[str, Any]:
    day = engine.calculate(target_date, location)
    next_day = engine.calculate(target_date + timedelta(days=1), location)
    tz_name = location.timezone
    arunodaya = day.sunrise - timedelta(minutes=ARUNODAYA_MINUTES)
    ghati = (
        {
            K_SUNRISE: fmt_dt(day.ghati_clock.sunrise, tz_name),
            'next_sunrise': fmt_dt(day.ghati_clock.next_sunrise, tz_name),
            'seconds_per_ghati': round(day.ghati_clock.seconds_per_ghati, 3),
        }
        if day.ghati_clock
        else None
    )
    return {
        K_METADATA: {
            K_SAMVATSARA: day.samvatsara,
            'ayanam': day.ayanam,
            'rituvu': day.rituvu,
            K_MAASAM: day.maasam,
            K_PAKSHAM: day.paksham,
            K_VAARAM: day.vaaram,
            K_SOLAR_SIGN: day.solar_sign,
            'lunar_sign': day.lunar_sign,
            'solar_month_context': _solar_month_context(engine, target_date, location),
        },
        K_PANCHA_ANGA: _pancha_anga_payload(day, next_day, tz_name),
        'sky_markers': {
            'arunodaya': fmt_dt(arunodaya, tz_name),
            K_SUNRISE: fmt_dt(day.sunrise, tz_name),
            'sunset': fmt_dt(day.sunset, tz_name),
            'moonrise': fmt_dt(day.moonrise, tz_name),
            'moonset': fmt_dt(day.moonset, tz_name),
            'ghati_clock': ghati,
        },
        'windows': _windows_payload(day, tz_name),
        K_ASSESSMENTS: _assessments_payload(day),
        'observances': _observances_payload(day, tz_name),
    }
