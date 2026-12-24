"""Stable MCP projections of computed days; no engine calls or new rules."""

from datetime import datetime
from typing import Optional

import pytz

from telugu_panchangam.models.panchangam_day import PanchangamDay
from telugu_panchangam.panchangam_names import GANDA_MOOLA_NAKSHATRAS


def format_time(dt: datetime, tz_str: str) -> str:
    return dt.astimezone(pytz.timezone(tz_str)).strftime('%H:%M')


def span_to_dict(span, tz: str) -> dict:
    return {
        'name': span.name,
        'start': format_time(span.start, tz),
        'end': format_time(span.end, tz),
    }


def maudhya_to_dict(m) -> dict | None:
    if m is None:
        return None
    return {
        'graha': m.graha,
        'elongation_deg': round(m.elongation_deg, 3),
        'combust': m.combust,
        'threshold_deg': m.threshold_deg,
    }


def window_to_dict(window, tz: str) -> dict | None:
    if window is None:
        return None
    return {
        'start': format_time(window.start, tz),
        'end': format_time(window.end, tz),
    }


def panchaka_to_dict(p) -> dict | None:
    if p is None:
        return None
    return {
        'remainder': p.remainder,
        'name': p.name,
        'auspicious': p.auspicious,
        'avoid_for': p.avoid_for,
    }


def ghati_window_to_dict(gw, tz: str) -> dict | None:
    if gw is None:
        return None
    return {
        'name': gw.name,
        'start': format_time(gw.start, tz),
        'end': format_time(gw.end, tz),
        'start_ghati': round(gw.start_ghati, 4),
        'end_ghati': round(gw.end_ghati, 4),
    }


def eclipse_to_dict(eclipse, tz: str) -> Optional[dict]:
    if eclipse is None:
        return None
    return {
        'kind': eclipse.kind,
        'subtype': eclipse.subtype,
        'visible': eclipse.visible,
        'start': format_time(eclipse.start, tz),
        'end': format_time(eclipse.end, tz),
        'sutak': {
            'start': format_time(eclipse.sutak_start, tz),
            'end': format_time(eclipse.sutak_end, tz),
        }
        if eclipse.sutak_start is not None
        else None,
    }


def special_events(day: PanchangamDay) -> list[str]:
    events = list(day.festivals)
    if day.nakshatra.name in GANDA_MOOLA_NAKSHATRAS:
        events.append(f'Ganda Moola ({day.nakshatra.name})')
    if day.is_ekadashi:
        events.append('Ekadashi — fasting day')
    if day.is_amavasya:
        events.append('Amavasya')
    if day.is_pournami:
        events.append('Pournami')
    events.extend(_pradosham_events(day))
    events.extend(_sankramana_events(day))
    if day.eclipse:
        events.append(f'{day.eclipse.kind} Eclipse ({day.eclipse.subtype})')
    return events


def _pradosham_events(day: PanchangamDay) -> list[str]:
    if day.is_shani_pradosham:
        return ['Shani Pradosham']
    if day.is_soma_pradosham:
        return ['Soma Pradosham']
    if day.is_pradosham:
        return ['Pradosham']
    return []


def _sankramana_events(day: PanchangamDay) -> list[str]:
    if not day.sankramanam:
        return []
    if day.sankramanam == 'Makara' and 'Makara Sankranti' in day.festivals:
        return []
    return [f'{day.sankramanam} Sankramanam']


def window_fields(day: PanchangamDay, tz: str) -> dict:
    return {
        'auspicious': {
            'brahma_muhurta': window_to_dict(day.brahma_muhurta, tz),
            'abhijit_muhurta': window_to_dict(day.abhijit_muhurta, tz)
            if day.abhijit_muhurta
            else None,
            'amrita_kalam': [window_to_dict(w, tz) for w in day.amrita_kalam],
        },
        'inauspicious': {
            'rahu_kalam': window_to_dict(day.rahu_kalam, tz),
            'gulika_kalam': window_to_dict(day.gulika_kalam, tz),
            'yamagandam': window_to_dict(day.yamagandam, tz),
            'varjyam': [window_to_dict(w, tz) for w in day.varjyam],
            'durmuhurtham': [window_to_dict(w, tz) for w in day.durmuhurtham],
            'vishaghati': [ghati_window_to_dict(w, tz) for w in day.vishaghati],
        },
        'bhadra_mukha': ghati_window_to_dict(day.bhadra_mukha, tz),
        'bhadra_puchha': ghati_window_to_dict(day.bhadra_puchha, tz),
        'sankramana_avoidance': window_to_dict(day.sankramana_avoidance, tz),
    }


def day_flags(day: PanchangamDay) -> dict:
    return {
        'in_panchaka_nakshatra': day.in_panchaka_nakshatra,
        'is_khar_maasa': day.is_khar_maasa,
        'khar_maasa_name': day.khar_maasa_name,
        'is_pitru_paksha': day.is_pitru_paksha,
        'simha_stha_guru': day.simha_stha_guru,
        'simha_stha_shukra': day.simha_stha_shukra,
        'guru_maudhya': maudhya_to_dict(day.guru_maudhya),
        'shukra_maudhya': maudhya_to_dict(day.shukra_maudhya),
        'anandadi_yoga': day.anandadi_yoga,
        'disha_shoola_direction': day.disha_shoola_direction,
        'nakshatra_mukha': day.nakshatra_mukha,
        'panchaka_rahita': panchaka_to_dict(day.panchaka_rahita),
    }


def ghati_clock(clock, tz: str) -> dict | None:
    if clock is None:
        return None
    return {
        'sunrise': format_time(clock.sunrise, tz),
        'next_sunrise': format_time(clock.next_sunrise, tz),
        'seconds_per_ghati': clock.seconds_per_ghati,
    }


def special_fields(day: PanchangamDay, tz: str) -> dict:
    specials = special_events(day)
    return {
        'eclipse': eclipse_to_dict(day.eclipse, tz),
        'special_yogas': day.special_yogas,
        'special_days': specials,
        'is_special': bool(specials),
    }


def panchangam_details(day: PanchangamDay, tz: str) -> dict:
    return {
        'metadata': {
            'samvatsara': day.samvatsara,
            'ayanam': day.ayanam,
            'rituvu': day.rituvu,
            'maasam': day.maasam,
            'paksham': day.paksham,
            'vaaram': day.vaaram,
            'solar_sign': day.solar_sign,
            'lunar_sign': day.lunar_sign,
        },
        'pancha_anga': {
            'tithi': span_to_dict(day.tithi, tz),
            'nakshatra': span_to_dict(day.nakshatra, tz),
            'nakshatra_pada': day.nakshatra_pada,
            'yoga': span_to_dict(day.yoga, tz),
            'karana': [span_to_dict(k, tz) for k in day.karana],
        },
        'sky': {
            'sunrise': format_time(day.sunrise, tz),
            'sunset': format_time(day.sunset, tz),
            'moonrise': format_time(day.moonrise, tz),
            'moonset': format_time(day.moonset, tz),
        },
        **window_fields(day, tz),
        'choghadiya': [span_to_dict(w, tz) for w in day.choghadiya],
        **special_fields(day, tz),
        'ghati_clock': ghati_clock(day.ghati_clock, tz),
        **day_flags(day),
    }


def muhurta_details(day: PanchangamDay, tz: str) -> dict:
    return {
        **window_fields(day, tz),
        'nakshatra_pada': day.nakshatra_pada,
        'ghati_clock': ghati_clock(day.ghati_clock, tz),
        **day_flags(day),
    }


def range_day(d, day: PanchangamDay, tz: str) -> dict:
    return {
        'date': d.isoformat(),
        'vaaram': day.vaaram,
        'tithi': day.tithi.name,
        'nakshatra': day.nakshatra.name,
        'yoga': day.yoga.name,
        'sunrise': format_time(day.sunrise, tz),
        'sunset': format_time(day.sunset, tz),
        **window_fields(day, tz),
        'nakshatra_pada': day.nakshatra_pada,
        'ghati_clock': ghati_clock(day.ghati_clock, tz),
        **special_fields(day, tz),
        **day_flags(day),
    }


_TIMEZONE_COUNTRY = {
    'Asia/Kolkata': 'India',
    'America/Chicago': 'USA',
    'America/Los_Angeles': 'USA',
    'America/New_York': 'USA',
    'Europe/London': 'UK',
    'Australia/Sydney': 'Australia',
    'Asia/Dubai': 'UAE',
}


def supported_cities_payload(cities) -> list[dict]:
    return [
        {
            'name': city.name,
            'latitude': city.lat,
            'longitude': city.lon,
            'timezone': city.timezone,
            'country': _TIMEZONE_COUNTRY.get(city.timezone, 'Unknown'),
        }
        for city in cities
    ]


def special_day_entry(day_date, day: PanchangamDay) -> dict:
    return {
        'date': day_date.isoformat(),
        'tithi': day.tithi.name,
        'events': special_events(day),
        'special_yogas': day.special_yogas,
    }


def tarabalam_day_entry(
    day_date, day: PanchangamDay, taras: list, tz_and_good: tuple[str, bool]
) -> dict:
    tz_str, all_good = tz_and_good
    return {
        'date': day_date.isoformat(),
        'vaaram': day.vaaram,
        'nakshatra': day.nakshatra.name,
        'nakshatra_until': format_time(day.nakshatra.end, tz_str),
        'tithi': day.tithi.name,
        'taras': taras,
        'good_for_all': all_good,
    }


def tarabalam_payload(request, out_days: list[dict], good_dates: list[str]) -> dict:
    return {
        'janma_nakshatras': list(request.janma_nakshatras),
        'city': request.city,
        'system': request.system,
        'tara_convention': 'auspicious: 2 Sampat, 4 Kshema, 6 Sadhana, 8 Mitra, 9 Parama Mitra; '
        'avoid: 1 Janma, 3 Vipat, 5 Pratyak, 7 Naidhana. '
        'Day labelled by the sunrise nakshatra; it changes at nakshatra_until.',
        'chandra_convention': 'when janma_rasis given: positions 1,3,6,7,10,11 good; '
        '2,5,9 workable with remedial puja; 4,8,12 avoid (8 is Ashtama Chandra). '
        f'chandra_mode={request.chandra_mode}: stars=chandra annotates only, '
        'puja_ok=moon-avoid days dropped, strict=moon must be good.',
        'days': out_days,
        'good_for_all_dates': good_dates,
    }


def gochara_payload(
    request, positions: list[dict], verdicts: dict, meta: tuple[object, list[str]]
) -> dict:
    provenance, conditions = meta
    merged = [
        {
            **pos,
            'position_from_janma_rasi': verdicts[pos['graha']]['position'],
            'verdict': verdicts[pos['graha']]['verdict'],
            'vedha_by': verdicts[pos['graha']]['vedha_by'],
        }
        for pos in positions
    ]
    return {
        'date': request.date_str,
        'city': request.city,
        'janma_rasi': request.janma_rasi,
        'convention': 'Transit houses are counted from the natal Moon sign. '
        'Brihat Samhita 104.4 supports favourable houses for the '
        'seven classical grahas. Phaladeepika 26.3-8 supports '
        'the Vedha pairs and classical exemptions. The configured '
        'Rahu/Ketu houses (3, 6, 11) conflict with Phaladeepika '
        '26.2, which treats both like Surya and therefore includes '
        'the 10th; node Vedha remains unverified. Phaladeepika '
        '26.1 and 26.22-23 support the Moon-sign reference and '
        'underlying Shani-house effects, not the conventional '
        'condition names, phase labels or advice. '
        'Positions are at sunrise. Gochara is one factor — not a muhurta.',
        'provenance': provenance,
        'conditions': conditions,
        'gochara': merged,
    }


def rasi_phalalu_payload(base_reading: dict, request, day_nak: str) -> dict:
    return {
        **base_reading,
        'date': request.date_str,
        'city': request.city,
        'day_nakshatra': day_nak,
        'disclaimer': 'Every line is rendered from computed gochara/chandrabalam/'
        'tarabalam facts (Brihat Samhita conventions, sunrise positions). '
        'This is a daily reading, not a horoscope consultation or a muhurta.',
    }


def format_local_datetime(dt: Optional[datetime], tz_str: str) -> Optional[str]:
    if dt is None:
        return None
    return dt.astimezone(pytz.timezone(tz_str)).strftime('%Y-%m-%d %H:%M')


def format_utc_datetime(dt: Optional[datetime]) -> Optional[str]:
    return dt.strftime('%Y-%m-%d %H:%M UTC') if dt else None


def combustion_payload(request, tz_str: str, periods: list) -> dict:
    return {
        'start_date': request.start_date,
        'end_date': request.end_date,
        'city': request.city,
        'timezone': tz_str,
        'note': (
            'Heliacal Asta (planet becomes invisible near the Sun) and Udaya '
            '(re-emergence) computed via Swiss Ephemeris sky-visibility criterion. '
            'This matches the Drik Panchang Asta/Udaya calendar, not the fixed '
            'BPHS elongation Maudhya thresholds used in per-day combustion flags. '
            'Accuracy: within 1-2 days of Drik Panchang for most events; '
            'Mars ±2 days. ongoing=true means the planet is still combust at end_date.'
        ),
        'periods': [
            {
                'planet': period.planet,
                'asta': format_local_datetime(period.enters, tz_str),
                'udaya': (
                    format_local_datetime(period.exits, tz_str)
                    if period.exits
                    else None
                ),
                'ongoing': period.exits is None,
            }
            for period in periods
        ],
    }


def graha_yuddha_payload(start_date: str, end_date: str, wars: list) -> dict:
    return {
        'start_date': start_date,
        'end_date': end_date,
        'threshold': '1° ecliptic longitude',
        'victor_rule': 'higher ecliptic latitude at closest approach',
        'note': (
            'Graha Yuddha (planetary war) occurs when two of the five tara '
            'grahas come within 1° of each other in ecliptic longitude. The '
            'vanquished planet loses astrological strength for the duration. '
            'Sun, Moon, Rahu, and Ketu are exempt by classical convention. '
            'ongoing=true means the war extends beyond the scan horizon.'
        ),
        'wars': [
            {
                'planet1': war.planet1,
                'planet2': war.planet2,
                'winner': war.winner,
                'loser': war.loser,
                'starts': format_utc_datetime(war.starts),
                'exact': format_utc_datetime(war.exact),
                'ends': format_utc_datetime(war.ends),
                'ongoing': war.ends is None,
                'min_separation_arcmin': war.min_separation_arcmin,
            }
            for war in wars
        ],
    }


def rashi_ingresses_payload(
    start_date: str, end_date: str, ayanamsa: str, events: list
) -> dict:
    return {
        'start_date': start_date,
        'end_date': end_date,
        'ayanamsa': ayanamsa,
        'note': (
            'Sidereal (Lahiri) rashi ingresses — when each planet crosses a '
            'sign boundary. Retrograde ingresses (planet re-enters a sign it '
            'recently left) are included. exits = next sign change for that '
            'planet, even if it falls outside the requested range; null if '
            'the planet stays in the same sign for > 3 years.'
        ),
        'ingresses': [
            {
                'planet': event.planet,
                'rashi': event.rashi,
                'enters': format_utc_datetime(event.enters),
                'exits': format_utc_datetime(event.exits),
            }
            for event in events
        ],
    }


def unprocessed_eclipse_entry(
    eclipse_date, raw_eclipse: dict, start_end_utc: tuple[datetime, datetime], tz_str: str
) -> dict:
    start_utc, end_utc = start_end_utc
    return {
        'date': eclipse_date.isoformat(),
        'kind': raw_eclipse['kind'],
        'subtype': raw_eclipse['subtype'],
        'visible': False,
        'start': format_time(start_utc, tz_str),
        'end': format_time(end_utc, tz_str),
        'sutak': None,
    }


def processed_eclipse_entry(eclipse_date, info, tz_str: str) -> dict:
    return {'date': eclipse_date.isoformat(), **(eclipse_to_dict(info, tz_str) or {})}


def eclipse_calendar_payload(request, eclipses: list[dict]) -> dict:
    return {
        'start_date': request.start_date,
        'end_date': request.end_date,
        'city': request.city,
        'note': (
            'visible=true means the eclipse is observable from the given city. '
            'sutak (ritual impurity period) is only populated for visible eclipses: '
            '12 hours before a Solar eclipse, 9 hours before a Lunar eclipse.'
        ),
        'eclipses': eclipses,
    }


def panchanga_shuddhi_payload(request, result) -> dict:
    return {
        'date': request.date_str,
        'city': request.city,
        'system': request.system,
        'verdict': result.verdict,
        'shuddha_count': result.shuddha_count,
        'note': (
            'Panchanga Shuddhi measures the purity of each of the five Panchangam '
            'limbs at sunrise. shuddha_count (0-5) is the number of pure limbs; '
            'Sarva Shuddha (5) is ideal for auspicious works. '
            'Values marked "mixed" neither help nor harm; "ashuddha" are to be avoided.'
        ),
        'limbs': [
            {
                'limb': limb.limb,
                'value': limb.value,
                'quality': limb.quality,
                'shuddha': limb.shuddha,
                'reason': limb.reason,
            }
            for limb in result.limbs
        ],
    }
