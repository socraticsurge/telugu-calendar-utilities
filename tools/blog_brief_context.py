"""Three-day arc, 3-system comparison, planetary sky, and Tirumala cues for blog briefs."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from telugu_panchangam.engines.base import ekadashi_name
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine
from telugu_panchangam.engines.utils import get_sunrise, local_midnight_jd
from telugu_panchangam.engines.vakya import VakyaEngine
from telugu_panchangam.gochara.positions import graha_positions
from telugu_panchangam.graha_yuddha import graha_yuddha_periods
from telugu_panchangam.ingress import rashi_ingresses
from telugu_panchangam.maudhya_calendar import combustion_periods
from telugu_panchangam.models.panchangam_day import Location, PanchangamDay
from tools.blog_brief_sections import (
    ARUNODAYA_MINUTES,
    IST_NAME,
    K_EKADASHI_NAME,
    K_FESTIVALS,
    K_IS_EKADASHI,
    K_IS_POURNAMI,
    K_MAASAM,
    K_METADATA,
    K_NAKSHATRA,
    K_PAKSHAM,
    K_PANCHA_ANGA,
    K_SAMVATSARA,
    K_SOLAR_SIGN,
    K_SUNRISE,
    K_TITHI,
    K_VAARAM,
    fmt_dt,
    fmt_hm,
)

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


@dataclass(frozen=True)
class ThreeDayWindow:
    prev_day: PanchangamDay
    curr_day: PanchangamDay
    next_day: PanchangamDay
    tz_name: str


def _compact_arc_day(day: PanchangamDay, tz_name: str) -> dict[str, Any]:
    named_ek = (
        ekadashi_name(day.maasam, day.paksham, day.solar_sign)
        if day.is_ekadashi
        else None
    )
    return {
        'date': day.date.isoformat(),
        K_VAARAM: day.vaaram,
        K_MAASAM: day.maasam,
        K_PAKSHAM: day.paksham,
        K_SOLAR_SIGN: day.solar_sign,
        K_TITHI: day.tithi.name,
        'tithi_start': fmt_dt(day.tithi.start, tz_name),
        'tithi_end': fmt_dt(day.tithi.end, tz_name),
        K_NAKSHATRA: day.nakshatra.name,
        K_SUNRISE: fmt_hm(day.sunrise, tz_name),
        K_FESTIVALS: list(day.festivals),
        K_IS_EKADASHI: day.is_ekadashi,
        K_EKADASHI_NAME: named_ek,
        'is_pradosham': day.is_pradosham,
        K_IS_POURNAMI: day.is_pournami,
        'is_amavasya': day.is_amavasya,
        'sankramanam': day.sankramanam,
    }


def _post_ekadashi_notes(
    prev_day: PanchangamDay,
    curr_day: PanchangamDay,
    tz_name: str,
) -> list[str]:
    if not prev_day.is_ekadashi:
        return []
    prev_name = ekadashi_name(prev_day.maasam, prev_day.paksham, prev_day.solar_sign)
    hari_vasara_end = curr_day.tithi.start + (curr_day.tithi.end - curr_day.tithi.start) / 4
    parana_open = max(curr_day.sunrise, hari_vasara_end)
    notes = [
        f'Dwadashi Parana day following {prev_name} Ekadashi: Hari Vasara ends '
        f'{fmt_dt(hari_vasara_end, tz_name)}; Parana opens at '
        f'{fmt_dt(parana_open, tz_name)} before {curr_day.tithi.name} ends '
        f'{fmt_dt(curr_day.tithi.end, tz_name)}.'
    ]
    if prev_name and 'Vaikunta' in prev_name:
        notes.append(
            'Mukkoti Dwadashi (Swami Pushkarini Teertha Mukkoti): dawn Sudarshana '
            'Chakra Snanam at Tirumala Swami Pushkarini.'
        )
    return notes


def _current_or_eve_ekadashi_notes(window: ThreeDayWindow) -> list[str]:
    notes: list[str] = []
    curr_day, next_day = window.curr_day, window.next_day
    if curr_day.is_ekadashi:
        curr_name = ekadashi_name(curr_day.maasam, curr_day.paksham, curr_day.solar_sign)
        arunodaya = curr_day.sunrise - timedelta(minutes=ARUNODAYA_MINUTES)
        rule_note = (
            'Arunodaya is free of Dashami (Smarta and Vaishnava unite).'
            if curr_day.tithi.start <= arunodaya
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


def _calendar_feature_notes(curr_day: PanchangamDay) -> list[str]:
    notes: list[str] = []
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
    return notes


def three_day_arc(
    engine: DrikGanitaEngine,
    target_date: date,
    location: Location,
) -> dict[str, Any]:
    window = ThreeDayWindow(
        prev_day=engine.calculate(target_date - timedelta(days=1), location),
        curr_day=engine.calculate(target_date, location),
        next_day=engine.calculate(target_date + timedelta(days=1), location),
        tz_name=location.timezone,
    )
    notes = [
        *_post_ekadashi_notes(window.prev_day, window.curr_day, window.tz_name),
        *_current_or_eve_ekadashi_notes(window),
        *_calendar_feature_notes(window.curr_day),
    ]
    return {
        'yesterday': _compact_arc_day(window.prev_day, window.tz_name),
        'today': _compact_arc_day(window.curr_day, window.tz_name),
        'tomorrow': _compact_arc_day(window.next_day, window.tz_name),
        'arc_notes': notes,
    }


def _system_snapshot(eng: Any, target_date: date, location: Location) -> dict[str, Any]:
    day = eng.calculate(target_date, location, include_eclipse=False)
    return {
        K_SAMVATSARA: day.samvatsara,
        K_MAASAM: day.maasam,
        K_PAKSHAM: day.paksham,
        K_TITHI: day.tithi.name,
        K_NAKSHATRA: day.nakshatra.name,
        'yoga': day.yoga.name,
        K_IS_EKADASHI: day.is_ekadashi,
        K_FESTIVALS: list(day.festivals),
    }


def compare_systems_for_city(target_date: date, location: Location) -> dict[str, Any]:
    engines = {
        'drik': DrikGanitaEngine(),
        'surya_siddhanta': SuryaSiddhantaEngine(),
        'vakya': VakyaEngine(),
    }
    by_sys = {
        name: _system_snapshot(eng, target_date, location)
        for name, eng in engines.items()
    }
    tithis = {info[K_TITHI] for info in by_sys.values()}
    nakshatras = {info[K_NAKSHATRA] for info in by_sys.values()}
    divergences = [
        f'{label} differs across systems: '
        + ', '.join(f'{sys_name}={info[key]}' for sys_name, info in by_sys.items())
        for label, key, distinct in (
            ('Tithi', K_TITHI, tithis),
            ('Nakshatra', K_NAKSHATRA, nakshatras),
        )
        if len(distinct) > 1
    ]
    return {
        'systems': by_sys,
        'all_agree_on_tithi': len(tithis) == 1,
        'all_agree_on_nakshatra': len(nakshatras) == 1,
        'divergences': divergences,
    }


def planetary_sky(target_date: date, hyderabad: Location) -> dict[str, Any]:
    geopos = [hyderabad.lon, hyderabad.lat, 0.0]
    jd_sunrise = get_sunrise(local_midnight_jd(target_date, hyderabad.timezone), geopos)
    ingresses = [
        {
            'planet': item.planet,
            'rashi': item.rashi,
            'enters_ist': fmt_dt(item.enters, IST_NAME),
            'exits_ist': fmt_dt(item.exits, IST_NAME),
        }
        for item in rashi_ingresses(
            target_date - timedelta(days=3),
            target_date + timedelta(days=7),
        )
    ]
    combustions = [
        {
            'planet': item.planet,
            'enters_ist': fmt_dt(item.enters, IST_NAME),
            'exits_ist': fmt_dt(item.exits, IST_NAME),
        }
        for item in combustion_periods(target_date, target_date, hyderabad)
    ]
    wars = [
        {
            'planet1': war.planet1,
            'planet2': war.planet2,
            'winner': war.winner,
            'loser': war.loser,
            'starts_ist': fmt_dt(war.starts, IST_NAME),
            'exact_ist': fmt_dt(war.exact, IST_NAME),
            'ends_ist': fmt_dt(war.ends, IST_NAME),
            'min_separation_arcmin': war.min_separation_arcmin,
        }
        for war in graha_yuddha_periods(
            target_date - timedelta(days=1),
            target_date + timedelta(days=1),
        )
    ]
    return {
        'graha_positions': graha_positions(jd_sunrise),
        'nearby_ingresses': ingresses,
        'active_combustions': combustions,
        'active_graha_yuddha': wars,
    }


def _star_alignment_cue(nakshatra_name: str) -> list[str]:
    if nakshatra_name == 'Shravana':
        return [
            'Shravana Nakshatram — Lord Sri Venkateswara\'s monthly birth star, celebrated '
            'with special Snapana Tirumanjanam and procession at Tirumala.'
        ]
    if nakshatra_name in ('Rohini', 'Punarvasu'):
        return [
            f'{nakshatra_name} Nakshatram — sacred star alignment honoured in '
            'parivara shrines inside Tirumala temple.'
        ]
    return []


def _tithi_and_season_cues(
    meta: dict[str, Any],
    obs: dict[str, Any],
    prev_ekadashi: str | None,
) -> list[str]:
    cues: list[str] = []
    if meta[K_SOLAR_SIGN] == 'Dhanu':
        day_no = meta['solar_month_context']['sunrise_day_in_solar_sign']
        cues.append(
            f'Dhanurmasa Vaikhanasa Agama liturgy at Ananda Nilayam (sunrise #{day_no} in Dhanu): '
            'morning Sahasranamarchana with Bilva leaves instead of Tulasi, Sri Andal\'s '
            'Tiruppavai replacing Suprabhatam, and Sri Krishna Swamy receiving Ekanta Seva.'
        )
    if obs[K_IS_POURNAMI]:
        cues.append(
            'Pournami Garuda Seva at Tirumala: Sri Malayappa Swamy rides Garuda Vahanam '
            'along the four Mada streets.'
        )
    if obs[K_IS_EKADASHI]:
        cues.append(f'Ekadashi observance at Tirumala ({obs[K_EKADASHI_NAME]} Ekadashi).')
    if prev_ekadashi == 'Mokshada (Vaikunta)':
        cues.append(
            'Swami Pushkarini Teertha Mukkoti (Mukkoti Dwadashi): dawn Sudarshana '
            'Chakrathalwar Snanam when 3.5 crore sacred tirthas enter Swami Pushkarini.'
        )
    return cues


def tirumala_cues(
    tirupati_ref: dict[str, Any],
    arc: dict[str, Any],
) -> dict[str, Any]:
    meta = tirupati_ref[K_METADATA]
    anga = tirupati_ref[K_PANCHA_ANGA]
    obs = tirupati_ref['observances']
    alignments = [
        *_tithi_and_season_cues(meta, obs, arc['yesterday'][K_EKADASHI_NAME]),
        *_star_alignment_cue(anga[K_NAKSHATRA]['name']),
    ]
    return {
        'vaaram_seva': _VAARAM_TIRUMALA_SEVA.get(meta[K_VAARAM], ''),
        'special_alignments': alignments,
    }
