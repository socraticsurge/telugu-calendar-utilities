"""Preserved public MCP argument contracts, including introspection and defaults."""

from dataclasses import dataclass, fields
from inspect import signature
from typing import Optional


def with_request_signature(request_type):
    """Attach request_type's call signature (returning str) to a (*args, **kwargs) wrapper."""

    def decorator(function):
        function.__signature__ = signature(request_type, eval_str=True).replace(
            return_annotation=str
        )
        return function

    return decorator


def request_values(request) -> tuple:
    """Return shallow field values in declared field order."""
    return tuple(getattr(request, item.name) for item in fields(request))


@dataclass(frozen=True)
class PanchangamToolRequest:
    date_str: str
    city: str
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class DailyCityToolRequest:
    date_str: str
    city: str
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None


@dataclass(frozen=True)
class ShuddhiToolRequest:
    date_str: str
    city: str = "Hyderabad"
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None


@dataclass(frozen=True)
class PanchangamRangeToolRequest:
    start_date: str
    end_date: str
    city: str
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class SpecialDaysToolRequest:
    year: int
    month: int
    city: str
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None


@dataclass(frozen=True)
class TarabalamToolRequest:
    janma_nakshatras: list
    start_date: str
    days: int = 14
    city: str = "Hyderabad"
    system: str = "drik"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    janma_rasis: Optional[list] = None
    chandra_mode: str = "stars"


@dataclass(frozen=True)
class GrahaPositionsToolRequest:
    date_str: str
    city: str = "Hyderabad"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class GocharaToolRequest:
    date_str: str
    janma_rasi: str
    city: str = "Hyderabad"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class RasiPhalaluToolRequest:
    date_str: str
    janma_rasi: str
    city: str = "Hyderabad"
    janma_nakshatra: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class CombustionToolRequest:
    start_date: str
    end_date: str
    city: str = "Hyderabad"
    planets: Optional[list] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None


@dataclass(frozen=True)
class EclipseCalendarToolRequest:
    start_date: str
    end_date: str
    city: str = "Hyderabad"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None


@dataclass(frozen=True)
class FindMuhurtaRequest:
    start_date: str
    days: int = 7
    activity: str = "any"
    city: str = "Hyderabad"
    system: str = "drik"
    janma_nakshatras: Optional[list] = None
    janma_rasis: Optional[list] = None
    janma_lagnas: Optional[list] = None
    chandra_mode: str = "stars"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    timezone: Optional[str] = None
    ayanamsa: str = "lahiri"
    travel_direction: Optional[str] = None
    include_night: bool = False


@dataclass(frozen=True)
class PanchangamMcpRequest:
    date: str
    city: str
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class DailyCityMcpRequest:
    date: str
    city: str
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class SpecialDaysMcpRequest:
    year: int
    month: int
    city: str
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class PanchangamRangeMcpRequest:
    start_date: str
    end_date: str
    city: str
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class CombustionMcpRequest:
    start_date: str
    end_date: str
    city: str = "Hyderabad"
    planets: list[str] | None = None
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class EclipseCalendarMcpRequest:
    start_date: str
    end_date: str
    city: str = "Hyderabad"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class ShuddhiMcpRequest:
    date: str
    city: str = "Hyderabad"
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None


@dataclass(frozen=True)
class TarabalamMcpRequest:
    janma_nakshatras: list[str]
    start_date: str
    days: int = 14
    city: str = "Hyderabad"
    system: str = "drik"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    janma_rasis: list[str | None] | None = None
    chandra_mode: str = "stars"


@dataclass(frozen=True)
class GrahaPositionsMcpRequest:
    date: str
    city: str = "Hyderabad"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class GocharaMcpRequest:
    date: str
    janma_rasi: str
    city: str = "Hyderabad"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class RasiPhalaluMcpRequest:
    date: str
    janma_rasi: str
    city: str = "Hyderabad"
    janma_nakshatra: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"


@dataclass(frozen=True)
class FindMuhurtaMcpRequest:
    start_date: str
    days: int = 7
    activity: str = "any"
    city: str = "Hyderabad"
    system: str = "drik"
    janma_nakshatras: list[str] | None = None
    janma_rasis: list[str | None] | None = None
    janma_lagnas: list[str | None] | None = None
    chandra_mode: str = "stars"
    latitude: float | None = None
    longitude: float | None = None
    timezone: str | None = None
    ayanamsa: str = "lahiri"
    include_night: bool = False
