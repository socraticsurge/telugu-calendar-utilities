"""The birthplace list keeps the selection and format the browser search relies on."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

from tools import build_birth_places


def _row(number: int, name: str, **values: str) -> str:
    """One GeoNames record; the column order is documented in its readme.txt."""
    fields = {
        'ascii': name, 'aliases': '', 'latitude': '16.50', 'longitude': '80.64', 'kind': 'P',
        'feature': 'PPL', 'country': 'IN', 'state': '02', 'district': '510', 'population': '0',
        'timezone': 'Asia/Kolkata', **values,
    }
    return '\t'.join((
        str(number), name, fields['ascii'], fields['aliases'], fields['latitude'],
        fields['longitude'], fields['kind'], fields['feature'], fields['country'], '',
        fields['state'], fields['district'], '', '', fields['population'], '', '',
        fields['timezone'], '2026-01-01',
    ))


def _france(number: int, name: str, population: str, **values: str) -> str:
    return _row(number, name, country='FR', state='11', district='75', population=population,
                timezone='Europe/Paris', **values)


@pytest.fixture
def geonames(tmp_path: Path) -> Path:
    vijayawada = _row(1, 'Vijayawāda', ascii='Vijayawada', population='1000000',
                      aliases='Bezawada,BZA,bejavada,Bezawāda,Vijayawada,Bezawada,Bez')
    files = {
        'cities500.txt': [
            vijayawada,
            _row(2, 'Pune', state='16', district='521', population='3000000'),
            _france(3, 'Paris', '2000000', aliases='Lutetia'),
            _france(4, 'Meaux', '50000', aliases='Meldis'),
            _france(5, 'Smallville', '14999'),
            _row(6, 'Old Town', feature='PPLX', population='90000'),
        ],
        'IN.txt': [
            vijayawada,
            _row(7, 'Annavaram', latitude='17.28123'),
            _row(8, 'Lost Village', feature='PPLQ'),
            _row(9, 'Krishna River', kind='H', feature='STM'),
            _row(10, 'Hamlet Elsewhere', state='16'),
        ],
        'admin1CodesASCII.txt': [
            'IN.02\tAndhra Pradesh\tAndhra Pradesh\t1', 'IN.16\tMaharashtra\tMaharashtra\t2',
            'FR.11\tIle-de-France\tIle-de-France\t3',
        ],
        'admin2Codes.txt': ['IN.02.510\tKrishna\tKrishna\t4', 'FR.11.75\tParis\tParis\t5'],
    }
    for name, lines in files.items():
        (tmp_path / name).write_text('\n'.join(lines) + '\n', encoding='utf-8')
    return tmp_path


def test_list_holds_the_selected_places_from_largest_to_smallest(geonames: Path) -> None:
    assert build_birth_places.build(geonames).splitlines() == [
        'R\t\tMaharashtra\tIN\tAsia/Kolkata',
        'R\t\tIle-de-France\tFR\tEurope/Paris',
        'R\tKrishna\tAndhra Pradesh\tIN\tAsia/Kolkata',
        'P\t0\t16.500\t80.640\tPune',
        'P\t1\t16.500\t80.640\tParis\tLutetia',
        'P\t2\t16.500\t80.640\tVijayawada\tBezawada',
        'P\t1\t16.500\t80.640\tMeaux',
        'P\t2\t17.281\t80.640\tAnnavaram',
    ]


def test_command_writes_the_browser_data_file(
    geonames: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    output = tmp_path / 'birth-places.txt'
    monkeypatch.setattr(build_birth_places, 'OUTPUT', output)
    monkeypatch.setattr(sys, 'argv', ['build_birth_places.py', str(geonames)])

    build_birth_places.main()

    assert output.read_text(encoding='utf-8') == build_birth_places.build(geonames)
