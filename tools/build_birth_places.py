#!/usr/bin/env python3
"""Build the static birthplace list from GeoNames downloads.

Download these four files from https://download.geonames.org/export/dump/ and
extract them into one directory: ``cities500.txt``, ``IN.txt``,
``admin1CodesASCII.txt`` and ``admin2Codes.txt``. Then run::

    python tools/build_birth_places.py <directory>

The list holds every Indian place in ``cities500``, every populated place in
Andhra Pradesh and Telangana, and every other city of at least 15,000 people.
GeoNames data is licensed under CC BY 4.0; the browser shows the credit beside
each set of results.

Output format, one record per line, sorted by population:

    R <tab> district <tab> state <tab> country code <tab> timezone
    P <tab> region number <tab> latitude <tab> longitude <tab> name [<tab> alias|alias]
"""
from __future__ import annotations

import argparse
import re
import unicodedata
from collections.abc import Iterator
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'src/data/birth-places.txt'
TELUGU_STATES = frozenset({'02', '40'})
WORLD_MINIMUM_POPULATION = 15_000
WORLD_ALIAS_POPULATION = 500_000
MAXIMUM_ALIASES = 16
# Unaccented, starting with a capital, and free of the output's alias separator.
SEARCHABLE_NAME = re.compile(r'[A-Z][\x00-\x7b\x7d-\x7f]*')
Region = tuple[str, str, str, str]
# Historical, abandoned and destroyed places, and parts of a larger place.
SKIPPED_FEATURES = frozenset({'PPLCH', 'PPLH', 'PPLQ', 'PPLW', 'PPLX'})


def fold(text: str) -> str:
    """Match the browser's search key: unaccented lowercase letters and digits."""
    plain = unicodedata.normalize('NFD', text)
    return re.sub(r'[^a-z0-9]', '', plain.lower())


def read_rows(path: Path) -> Iterator[list[str]]:
    with path.open(encoding='utf-8') as source:
        for line in source:
            yield line.rstrip('\n').split('\t')


def read_names(path: Path) -> dict[str, str]:
    return {row[0]: row[2] for row in read_rows(path)}


def is_listed_city(row: list[str]) -> bool:
    if row[7] in SKIPPED_FEATURES:
        return False
    return row[8] == 'IN' or int(row[14]) >= WORLD_MINIMUM_POPULATION


def is_telugu_state_place(row: list[str]) -> bool:
    if row[7] in SKIPPED_FEATURES:
        return False
    return row[6] == 'P' and row[10] in TELUGU_STATES


def selected_rows(source: Path) -> list[list[str]]:
    places = {row[0]: row for row in filter(is_listed_city, read_rows(source / 'cities500.txt'))}
    for row in filter(is_telugu_state_place, read_rows(source / 'IN.txt')):
        places.setdefault(row[0], row)
    return sorted(places.values(), key=lambda row: (-int(row[14]), row[2], int(row[0])))


def is_searchable_name(alias: str) -> bool:
    """Lowercase and all-capital entries are machine transliterations and codes."""
    if alias.isupper() or len(fold(alias)) < 4:
        return False
    return SEARCHABLE_NAME.fullmatch(alias) is not None


def aliases(row: list[str]) -> list[str]:
    if row[8] != 'IN' and int(row[14]) < WORLD_ALIAS_POPULATION:
        return []
    by_key: dict[str, str] = {}
    for alias in filter(is_searchable_name, row[3].split(',')):
        by_key.setdefault(fold(alias), alias)
    by_key.pop(fold(row[2]), None)
    return list(by_key.values())[:MAXIMUM_ALIASES]


def region_of(row: list[str], states: dict[str, str], districts: dict[str, str]) -> Region:
    country, state = row[8], f'{row[8]}.{row[10]}'
    # Districts separate the many villages that share a name; only Indian
    # records need them, and they would double the size of the world list.
    district = districts.get(f'{state}.{row[11]}', '') if country == 'IN' else ''
    return district, states.get(state, ''), country, row[17]


def place_record(row: list[str], region_number: int) -> str:
    name = row[2] or row[1]
    record = ['P', str(region_number), f'{float(row[4]):.3f}', f'{float(row[5]):.3f}', name]
    if extra := aliases(row):
        record.append('|'.join(extra))
    return '\t'.join(record)


def build(source: Path) -> str:
    states = read_names(source / 'admin1CodesASCII.txt')
    districts = read_names(source / 'admin2Codes.txt')
    regions: dict[Region, int] = {}
    places = []
    for row in selected_rows(source):
        number = regions.setdefault(region_of(row, states, districts), len(regions))
        places.append(place_record(row, number))
    header = ['\t'.join(('R', *region)) for region in regions]
    return '\n'.join([*header, *places]) + '\n'


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('source', type=Path, help='directory with the GeoNames files')
    OUTPUT.write_text(build(parser.parse_args().source), encoding='utf-8')


if __name__ == '__main__':
    main()
