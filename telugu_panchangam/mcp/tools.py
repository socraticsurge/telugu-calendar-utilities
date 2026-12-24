import calendar
import json
import logging
from datetime import date, datetime, timedelta
from typing import Optional

import pytz

from telugu_panchangam.cities import CITIES
from telugu_panchangam.eclipses import (
    get_eclipse_from_precomputed,
    list_eclipses_in_range,
)
from telugu_panchangam.engines.drik import DrikGanitaEngine
from telugu_panchangam.engines.surya_siddhanta import SuryaSiddhantaEngine
from telugu_panchangam.engines.utils import (
    _validate_ayanamsa,
    get_sunrise,
    jd_to_utc,
    local_midnight_jd,
)
from telugu_panchangam.engines.vakya import VakyaEngine
from telugu_panchangam.gochara.positions import graha_positions
from telugu_panchangam.gochara.rules import (
    GOCHARA_PROVENANCE,
    gochara_for,
    named_conditions,
)
from telugu_panchangam.graha_yuddha import YUDDHA_PLANETS, graha_yuddha_periods
from telugu_panchangam.ingress import INGRESS_PLANETS, rashi_ingresses
from telugu_panchangam.maudhya_calendar import PLANET_NAMES, combustion_periods
from telugu_panchangam.mcp.calendar_response import (
    combustion_payload,
    eclipse_calendar_payload,
    gochara_payload,
    graha_yuddha_payload,
    muhurta_details,
    panchanga_shuddhi_payload,
    panchangam_details,
    processed_eclipse_entry,
    range_day,
    rashi_ingresses_payload,
    rasi_phalalu_payload,
    span_to_dict,
    special_day_entry,
    supported_cities_payload,
    tarabalam_day_entry,
    tarabalam_payload,
    unprocessed_eclipse_entry,
)
from telugu_panchangam.mcp.calendar_response import (
    format_time as _fmt_time,
)
from telugu_panchangam.mcp.location import resolve_location, timezone_for_coordinates
from telugu_panchangam.mcp.muhurta_request import (
    CombustionToolRequest,
    DailyCityToolRequest,
    EclipseCalendarToolRequest,
    GocharaToolRequest,
    GrahaPositionsToolRequest,
    PanchangamRangeToolRequest,
    PanchangamToolRequest,
    RasiPhalaluToolRequest,
    ShuddhiToolRequest,
    SpecialDaysToolRequest,
    TarabalamToolRequest,
    with_request_signature,
)
from telugu_panchangam.mcp.muhurta_request import (
    FindMuhurtaRequest as _FindMuhurtaRequest,
)
from telugu_panchangam.mcp.muhurta_response import muhurta_response
from telugu_panchangam.models.panchangam_day import Location, PanchangamDay
from telugu_panchangam.panchanga_shuddhi import assess_shuddhi
from telugu_panchangam.panchangam_provenance import panchangam_provenance
from telugu_panchangam.personal.chandrabalam import (
    _rasi_index,
    chandra_position,
    chandra_verdict,
)
from telugu_panchangam.personal.lagna_hora import get_horas, get_lagna_transitions
from telugu_panchangam.personal.muhurta import ACTIVITIES
from telugu_panchangam.personal.muhurta_search import search_muhurta
from telugu_panchangam.personal.phalalu import rasi_phalalu
from telugu_panchangam.personal.search_contract import SearchOptions, SearchPeriod
from telugu_panchangam.personal.tarabalam import _nak_index, taras_for_day

_CALCULATION_FAILED_ERROR = (
    'Calculation failed. Please check your inputs and try again.'
)
_DATE_RANGE_LIMIT_ERROR = (
    'Date range exceeds 366-day limit. Use multiple calls for longer spans.'
)
_END_DATE_ORDER_ERROR = 'end_date must be >= start_date.'
_TOOL_CALL_FAILED_LOG = 'tool call failed'

_log = logging.getLogger(__name__)
_MAX_NAME = 80

_ENGINES = {
    'drik': DrikGanitaEngine(),
    'surya_siddhanta': SuryaSiddhantaEngine(),
    'vakya': VakyaEngine(),
}

_ENGINE_CLASSES = {
    'drik': DrikGanitaEngine,
    'surya_siddhanta': SuryaSiddhantaEngine,
    'vakya': VakyaEngine,
}


def _get_engine(system: str, ayanamsa: str = 'lahiri'):
    """Return the cached singleton for Lahiri; instantiate fresh for others."""
    if ayanamsa == 'lahiri':
        return _ENGINES[system]
    return _ENGINE_CLASSES[system](ayanamsa=ayanamsa)


def _run_json_tool(compute) -> str:
    """Shared validation and error-redaction boundary across all MCP tools."""
    try:
        payload = compute()
        return payload if isinstance(payload, str) else json.dumps(payload)
    except ValueError as e:
        return json.dumps({'error': str(e)})
    except Exception:
        _log.exception(_TOOL_CALL_FAILED_LOG)
        return json.dumps({'error': _CALCULATION_FAILED_ERROR})


def _parse_date(date_str: str) -> date:
    try:
        return datetime.strptime(date_str, '%Y-%m-%d').date()
    except ValueError:
        raise ValueError(f"Invalid date '{date_str}'. Expected YYYY-MM-DD.")


def _validate_system(system: str) -> None:
    if system not in _ENGINES:
        raise ValueError(
            f"Invalid system '{system}'. Must be one of: drik, surya_siddhanta, vakya."
        )


def _validate_city_name(city) -> None:
    if isinstance(city, str) and len(city) > _MAX_NAME:
        raise ValueError('City name too long.')


def _coordinate_location(city, latitude, longitude, timezone) -> Location:
    if not (-90.0 <= float(latitude) <= 90.0):
        raise ValueError('latitude must be between -90 and 90.')
    if not (-180.0 <= float(longitude) <= 180.0):
        raise ValueError('longitude must be between -180 and 180.')
    resolved_tz = (
        timezone_for_coordinates(float(latitude), float(longitude))
        if timezone is None
        else timezone
    )
    return Location(
        name=city or 'Custom',
        lat=float(latitude),
        lon=float(longitude),
        timezone=resolved_tz,
    )


def _named_location(city) -> Location:
    lat, lon, tz = resolve_location(city)
    return Location(name=city, lat=lat, lon=lon, timezone=tz)


def _resolve_city(
    city: str,
    latitude: Optional[float],
    longitude: Optional[float],
    timezone: Optional[str],
) -> Location:
    _validate_city_name(city)
    if latitude is not None and longitude is not None:
        return _coordinate_location(city, latitude, longitude, timezone)
    return _named_location(city)


def _resolve_city_with_alt(
    city: str,
    latitude: Optional[float],
    longitude: Optional[float],
    timezone: Optional[str],
) -> Location:
    """Like _resolve_city but preserves altitude from CITIES for heliacal accuracy."""
    _validate_city_name(city)
    if latitude is not None and longitude is not None:
        return _coordinate_location(city, latitude, longitude, timezone)
    known = next((c for c in CITIES if c.name.lower() == (city or '').lower()), None)
    return known if known else _named_location(city)


def _location_for(request) -> Location:
    return _resolve_city(
        request.city, request.latitude, request.longitude, request.timezone
    )


def _sunrise_jd(day_date: date, loc: Location) -> float:
    return get_sunrise(
        local_midnight_jd(day_date, loc.timezone), [loc.lon, loc.lat, 0.0]
    )


def _date_interval(start_date, end_date, max_days, limit_error):
    start = _parse_date(start_date)
    end = _parse_date(end_date)
    if end < start:
        raise ValueError(_END_DATE_ORDER_ERROR)
    if (end - start).days > max_days:
        raise ValueError(limit_error)
    return start, end


def _validate_planets(planets, valid) -> None:
    if planets is None:
        return
    bad = [planet for planet in planets if planet not in set(valid)]
    if bad:
        raise ValueError(f'Unknown planet(s): {bad}. Valid: {valid}')


def _validate_name(value, kind) -> None:
    if not isinstance(value, str) or len(value) > _MAX_NAME:
        raise ValueError(f'Invalid {kind} name.')


def tool_list_supported_cities() -> str:
    return json.dumps(supported_cities_payload(CITIES))


def _project_day(request, project, include_ayanamsa: bool = False) -> dict:
    d = _parse_date(request.date_str)
    _validate_system(request.system)
    loc = _location_for(request)
    ayanamsa = getattr(request, 'ayanamsa', 'lahiri')
    day = _get_engine(request.system, ayanamsa).calculate(d, loc)
    result = {
        'date': request.date_str,
        'city': request.city,
        'system': request.system,
    }
    if include_ayanamsa:
        result['ayanamsa'] = ayanamsa
    result.update(project(day, loc.timezone))
    return result


def _daily_panchangam(day, tz):
    return {
        **panchangam_details(day, tz),
        'provenance': panchangam_provenance(day.system),
    }


def _daily_muhurta(day, tz):
    return {**muhurta_details(day, tz), 'provenance': panchangam_provenance(day.system)}


def _daily_horas(day, tz):
    return {'horas': [span_to_dict(window, tz) for window in get_horas(day)]}


def _daily_lagnas(day, tz):
    return {
        'lagnas': [span_to_dict(window, tz) for window in get_lagna_transitions(day)]
    }


@with_request_signature(PanchangamToolRequest)
def tool_get_panchangam(*args, **kwargs) -> str:
    request = PanchangamToolRequest(*args, **kwargs)
    return _run_json_tool(
        lambda: _project_day(request, _daily_panchangam, include_ayanamsa=True)
    )


@with_request_signature(DailyCityToolRequest)
def tool_get_muhurta(*args, **kwargs) -> str:
    request = DailyCityToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _project_day(request, _daily_muhurta))


@with_request_signature(DailyCityToolRequest)
def tool_get_daily_horas(*args, **kwargs) -> str:
    request = DailyCityToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _project_day(request, _daily_horas))


@with_request_signature(DailyCityToolRequest)
def tool_get_lagna_transitions(*args, **kwargs) -> str:
    request = DailyCityToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _project_day(request, _daily_lagnas))


def _compute_panchangam_range(request: PanchangamRangeToolRequest) -> dict:
    start, end = _date_interval(
        request.start_date,
        request.end_date,
        30,
        'Date range exceeds 31-day limit. Use multiple calls for longer spans.',
    )
    _validate_system(request.system)
    loc = _location_for(request)
    days_count = (end - start).days + 1
    calculated = _get_engine(request.system, request.ayanamsa).calculate_bulk(
        start, days_count, loc
    )
    days = [
        range_day(start + timedelta(days=index), day, loc.timezone)
        for index, day in enumerate(calculated)
    ]
    return {
        'start_date': request.start_date,
        'end_date': request.end_date,
        'city': request.city,
        'system': request.system,
        'ayanamsa': request.ayanamsa,
        'days': days,
        'provenance': panchangam_provenance(request.system),
    }


@with_request_signature(PanchangamRangeToolRequest)
def tool_get_panchangam_range(*args, **kwargs) -> str:
    """Return a compact Panchangam summary for each day in [start_date, end_date]. Maximum span: 31 days."""
    request = PanchangamRangeToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_panchangam_range(request))


def _is_notable_day(day: PanchangamDay) -> bool:
    return any(
        (
            day.is_ekadashi,
            day.is_amavasya,
            day.is_pournami,
            day.is_pradosham,
            day.is_sankranti,
            day.eclipse is not None,
        )
    )


def _month_eclipses(year: int, month: int, timezone: str):
    start = date(year, month, 1)
    next_month = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return list_eclipses_in_range(
        local_midnight_jd(start, timezone), local_midnight_jd(next_month, timezone)
    )


def _compute_special_days(request: SpecialDaysToolRequest) -> dict:
    if not 1 <= request.month <= 12:
        raise ValueError(f'Invalid month {request.month}. Must be 1–12.')
    _validate_system(request.system)
    loc = _location_for(request)
    engine = _ENGINES[request.system]
    _, days_in_month = calendar.monthrange(request.year, request.month)
    precomputed = _month_eclipses(request.year, request.month, loc.timezone)
    special_days = []
    for day_num in range(1, days_in_month + 1):
        d = date(request.year, request.month, day_num)
        day = engine.calculate(d, loc, include_eclipse=False)
        day.eclipse = get_eclipse_from_precomputed(d, precomputed, loc)
        if _is_notable_day(day):
            special_days.append(special_day_entry(d, day))
    return {
        'year': request.year,
        'month': request.month,
        'city': request.city,
        'system': request.system,
        'special_days': special_days,
    }


@with_request_signature(SpecialDaysToolRequest)
def tool_get_special_days(*args, **kwargs) -> str:
    request = SpecialDaysToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_special_days(request))


def _validate_tarabalam_rashis(
    janma_rasis: Optional[list], janma_nakshatras: list
) -> None:
    if janma_rasis is None:
        return
    if len(janma_rasis) != len(janma_nakshatras):
        raise ValueError(
            'janma_rasis must align with janma_nakshatras '
            '(use null for people whose rashi is unknown).'
        )
    for rashi in janma_rasis:
        if rashi:
            _validate_name(rashi, 'rashi')
            _rasi_index(rashi)


def _validate_tarabalam_inputs(request: TarabalamToolRequest) -> None:
    if request.chandra_mode not in ('stars', 'puja_ok', 'strict'):
        raise ValueError("chandra_mode must be 'stars', 'puja_ok' or 'strict'.")
    if not 1 <= len(request.janma_nakshatras) <= 4:
        raise ValueError('Provide 1 to 4 janma nakshatras.')
    if not 1 <= request.days <= 60:
        raise ValueError('days must be between 1 and 60.')
    for nakshatra in request.janma_nakshatras:
        _validate_name(nakshatra, 'nakshatra')
        _nak_index(nakshatra)
    _validate_tarabalam_rashis(request.janma_rasis, request.janma_nakshatras)


def _tarabalam_is_good(tara: dict, chandra_mode: str) -> bool:
    if not tara['auspicious']:
        return False
    verdict = tara.get('chandra', {}).get('verdict')
    if verdict is None or chandra_mode == 'stars':
        return True
    return verdict != 'bad' if chandra_mode == 'puja_ok' else verdict == 'good'


def _annotate_chandra(
    taras: list, janma_rasis: Optional[list], lunar_sign: str
) -> None:
    if janma_rasis is None:
        return
    for tara, rasi in zip(taras, janma_rasis):
        if rasi:
            position = chandra_position(rasi, lunar_sign)
            tara['chandra'] = {
                'position': position,
                'verdict': chandra_verdict(position),
            }


def _compute_tarabalam_days(request: TarabalamToolRequest) -> dict:
    _validate_tarabalam_inputs(request)
    start = _parse_date(request.start_date)
    _validate_system(request.system)
    loc = _location_for(request)
    calculated = _ENGINES[request.system].calculate_bulk(
        start, request.days, loc, include_eclipse=False
    )
    out_days = []
    good_dates = []
    for index, day in enumerate(calculated):
        d = start + timedelta(days=index)
        taras = taras_for_day(day.nakshatra.name, request.janma_nakshatras)
        _annotate_chandra(taras, request.janma_rasis, day.lunar_sign)
        all_good = all(
            _tarabalam_is_good(tara, request.chandra_mode) for tara in taras
        )
        if all_good:
            good_dates.append(d.isoformat())
        out_days.append(tarabalam_day_entry(d, day, taras, (loc.timezone, all_good)))
    return tarabalam_payload(request, out_days, good_dates)


@with_request_signature(TarabalamToolRequest)
def tool_find_tarabalam_days(*args, **kwargs) -> str:
    request = TarabalamToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_tarabalam_days(request))


def _compute_graha_positions(request: GrahaPositionsToolRequest) -> dict:
    _validate_ayanamsa(request.ayanamsa)
    d = _parse_date(request.date_str)
    loc = _location_for(request)
    jd_sunrise = _sunrise_jd(d, loc)
    return {
        'date': request.date_str,
        'city': request.city,
        'at': 'sunrise',
        'sunrise': _fmt_time(jd_to_utc(jd_sunrise), loc.timezone),
        'ayanamsa': request.ayanamsa,
        'grahas': graha_positions(jd_sunrise, request.ayanamsa),
    }


@with_request_signature(GrahaPositionsToolRequest)
def tool_get_graha_positions(*args, **kwargs) -> str:
    request = GrahaPositionsToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_graha_positions(request))


def _sunrise_positions(request) -> list[dict]:
    d = _parse_date(request.date_str)
    loc = _location_for(request)
    return graha_positions(_sunrise_jd(d, loc), request.ayanamsa)


def _compute_gochara(request: GocharaToolRequest) -> dict:
    _validate_ayanamsa(request.ayanamsa)
    _rasi_index(request.janma_rasi)
    positions = _sunrise_positions(request)
    sky = {p['graha']: p['rasi'] for p in positions}
    verdicts = {v['graha']: v for v in gochara_for(request.janma_rasi, sky)}
    conditions = named_conditions(request.janma_rasi, sky)
    return gochara_payload(
        request, positions, verdicts, (GOCHARA_PROVENANCE, conditions)
    )


@with_request_signature(GocharaToolRequest)
def tool_get_gochara(*args, **kwargs) -> str:
    request = GocharaToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_gochara(request))


def _compute_rasi_phalalu(request: RasiPhalaluToolRequest) -> dict:
    _validate_ayanamsa(request.ayanamsa)
    _rasi_index(request.janma_rasi)
    if request.janma_nakshatra:
        _nak_index(request.janma_nakshatra)
    positions = _sunrise_positions(request)
    sky = {p['graha']: p['rasi'] for p in positions}
    day_nak = next(p['nakshatra'] for p in positions if p['graha'] == 'Chandra')
    base = rasi_phalalu(
        request.janma_rasi,
        sky,
        janma_nakshatra=request.janma_nakshatra,
        day_nakshatra=day_nak if request.janma_nakshatra else None,
    )
    return rasi_phalalu_payload(base, request, day_nak)


@with_request_signature(RasiPhalaluToolRequest)
def tool_get_rasi_phalalu(*args, **kwargs) -> str:
    request = RasiPhalaluToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_rasi_phalalu(request))


def _compute_combustion_calendar(request: CombustionToolRequest) -> dict:
    start, end = _date_interval(
        request.start_date, request.end_date, 365, _DATE_RANGE_LIMIT_ERROR
    )
    _validate_planets(request.planets, PLANET_NAMES)
    loc = _resolve_city_with_alt(
        request.city, request.latitude, request.longitude, request.timezone
    )
    periods = combustion_periods(start, end, loc, planets=request.planets)
    return combustion_payload(request, loc.timezone, periods)


@with_request_signature(CombustionToolRequest)
def tool_get_combustion_calendar(*args, **kwargs) -> str:
    """Return Asta (combustion entry) and Udaya (emergence) periods for the five classical planets."""
    request = CombustionToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_combustion_calendar(request))


def _validate_nakshatras(values: Optional[list]) -> None:
    if not values:
        return
    if len(values) > 4:
        raise ValueError('Provide at most 4 janma nakshatras.')
    for value in values:
        _validate_name(value, 'nakshatra')
        _nak_index(value)


def _validate_aligned_rashis(
    label: str, values: Optional[list], janma_nakshatras: Optional[list]
) -> None:
    if values is None:
        return
    unknown_kind = 'lagna' if label == 'janma_lagnas' else 'rashi'
    if not janma_nakshatras or len(values) != len(janma_nakshatras):
        raise ValueError(
            f'{label} must align with janma_nakshatras '
            f'(use null for people whose {unknown_kind} is unknown).'
        )
    kind = 'lagna rashi' if label == 'janma_lagnas' else 'rashi'
    for value in values:
        if value is not None:
            _validate_name(value, kind)
            _rasi_index(value)


def _validate_muhurta_inputs(request: _FindMuhurtaRequest) -> None:
    if not 1 <= request.days <= 14:
        raise ValueError('days must be between 1 and 14.')
    if request.activity not in ACTIVITIES:
        raise ValueError(f'activity must be one of {ACTIVITIES}.')
    if request.chandra_mode not in ('stars', 'puja_ok', 'strict'):
        raise ValueError("chandra_mode must be 'stars', 'puja_ok' or 'strict'.")
    _validate_nakshatras(request.janma_nakshatras)
    _validate_aligned_rashis(
        'janma_rasis', request.janma_rasis, request.janma_nakshatras
    )
    _validate_aligned_rashis(
        'janma_lagnas', request.janma_lagnas, request.janma_nakshatras
    )


def _compute_find_muhurta(request: _FindMuhurtaRequest) -> str:
    _validate_muhurta_inputs(request)
    start = _parse_date(request.start_date)
    _validate_system(request.system)
    loc = _location_for(request)
    engine = _get_engine(request.system, request.ayanamsa)
    options = SearchOptions(
        activity=request.activity,
        janma_nakshatras=request.janma_nakshatras,
        janma_rasis=request.janma_rasis,
        janma_lagnas=request.janma_lagnas,
        chandra_mode=request.chandra_mode,
        travel_direction=request.travel_direction,
        include_night=request.include_night,
    )
    result = search_muhurta(SearchPeriod(start, request.days), loc, engine, options)
    slots = [
        {
            **slot,
            'start': _fmt_time(slot['start'], loc.timezone),
            'end': _fmt_time(slot['end'], loc.timezone),
        }
        for slot in result.slots
    ]
    return muhurta_response(request, slots, result.dropped_days)


@with_request_signature(_FindMuhurtaRequest)
def tool_find_muhurta(*args, **kwargs) -> str:
    """Find ranked auspicious muhurta slots over a date span."""
    request = _FindMuhurtaRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_find_muhurta(request))


def tool_get_graha_yuddha(
    start_date: str,
    end_date: str,
    planets: Optional[list] = None,
) -> str:
    """Return Graha Yuddha (planetary war) periods in a date range."""

    def compute():
        start, end = _date_interval(
            start_date, end_date, 365, _DATE_RANGE_LIMIT_ERROR
        )
        _validate_planets(planets, YUDDHA_PLANETS)
        wars = graha_yuddha_periods(start, end, planets=planets)
        return graha_yuddha_payload(start_date, end_date, wars)

    return _run_json_tool(compute)


def tool_get_rashi_ingresses(
    start_date: str,
    end_date: str,
    planets: Optional[list] = None,
    ayanamsa: str = 'lahiri',
) -> str:
    """Return all rashi ingress (sign-change) events in a date range."""

    def compute():
        _validate_ayanamsa(ayanamsa)
        start, end = _date_interval(
            start_date, end_date, 365, _DATE_RANGE_LIMIT_ERROR
        )
        _validate_planets(planets, INGRESS_PLANETS)
        events = rashi_ingresses(start, end, planets=planets, ayanamsa=ayanamsa)
        return rashi_ingresses_payload(start_date, end_date, ayanamsa, events)

    return _run_json_tool(compute)


def _project_eclipse(raw_eclipse: dict, loc: Location, tz_obj) -> dict:
    eclipse_date = jd_to_utc(raw_eclipse['jd_max']).astimezone(tz_obj).date()
    info = get_eclipse_from_precomputed(eclipse_date, [raw_eclipse], loc)
    if info is None:
        bounds = (jd_to_utc(raw_eclipse['jd_start']), jd_to_utc(raw_eclipse['jd_end']))
        return unprocessed_eclipse_entry(eclipse_date, raw_eclipse, bounds, loc.timezone)
    return processed_eclipse_entry(eclipse_date, info, loc.timezone)


def _compute_eclipse_calendar(request: EclipseCalendarToolRequest) -> dict:
    start, end = _date_interval(
        request.start_date,
        request.end_date,
        730,
        'Date range exceeds 730-day limit.',
    )
    loc = _location_for(request)
    jd_start = local_midnight_jd(start, loc.timezone)
    jd_end = local_midnight_jd(end, loc.timezone) + 1.0
    precomputed = list_eclipses_in_range(jd_start, jd_end)
    tz_obj = pytz.timezone(loc.timezone)
    eclipses = [_project_eclipse(ec, loc, tz_obj) for ec in precomputed]
    return eclipse_calendar_payload(request, eclipses)


@with_request_signature(EclipseCalendarToolRequest)
def tool_get_eclipse_calendar(*args, **kwargs) -> str:
    """Return all solar and lunar eclipses in a date range with per-city visibility."""
    request = EclipseCalendarToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_eclipse_calendar(request))


def _compute_panchanga_shuddhi(request: ShuddhiToolRequest) -> dict:
    d = _parse_date(request.date_str)
    _validate_system(request.system)
    loc = _location_for(request)
    day = _get_engine(request.system).calculate(d, loc)
    return panchanga_shuddhi_payload(request, assess_shuddhi(day))


@with_request_signature(ShuddhiToolRequest)
def tool_get_panchanga_shuddhi(*args, **kwargs) -> str:
    """Panchanga Shuddhi — five-limb purity assessment for muhurta planning."""
    request = ShuddhiToolRequest(*args, **kwargs)
    return _run_json_tool(lambda: _compute_panchanga_shuddhi(request))
