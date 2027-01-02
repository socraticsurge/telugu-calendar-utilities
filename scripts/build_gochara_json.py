"""Builds gochara.json: daily graha rasis for the static site's Gochara tab.

Positions are taken at Hyderabad sunrise (rasi-level data varies by
minutes across cities — far below the one-day resolution shown).
Exact next-ingress dates use IST (Asia/Kolkata), independently of the viewer.
Legacy sunrise rows remain available; they are not exact ingress dates.

    { "start": "YYYY-MM-DD", "days": [[rasiIdx*9 ints], ...],
      "retro": [[9 bools], ...], "grahas": [names] }
"""
import json
import os
from datetime import date, timedelta

from telugu_panchangam.engines.utils import get_sunrise, local_midnight_jd
from telugu_panchangam.generate import default_feed_span
from telugu_panchangam.gochara.positions import GRAHA_NAMES, graha_positions
from telugu_panchangam.panchangam_names import RASHI_NAMES

HYD_GEO = [78.4744, 17.3850, 0.0]
DAYS_AHEAD = 550  # ~18 months, matching the feed window


def build(start: date, days: int) -> dict:
    day_rows, retro_rows, ingress_rows = [], [], []
    for i in range(days):
        d = start + timedelta(days=i)
        jd = get_sunrise(local_midnight_jd(d, 'Asia/Kolkata'), HYD_GEO)
        positions = graha_positions(jd)
        day_rows.append([RASHI_NAMES.index(p['rasi']) for p in positions])
        retro_rows.append([1 if p['retrograde'] else 0 for p in positions])
        ingress_rows.append([
            [p['rasi_until'], RASHI_NAMES.index(p['next_rasi'])]
            if p['rasi_until'] and p['next_rasi'] else None
            for p in positions
        ])
    return {
        'start': start.isoformat(),
        'grahas': GRAHA_NAMES,
        'rasis': RASHI_NAMES,
        'days': day_rows,
        'retro': retro_rows,
        'ingressTimeBasis': 'Asia/Kolkata',
        'ingresses': ingress_rows,
    }


if __name__ == '__main__':
    out_dir = os.environ.get('GOCHARA_OUT', 'public')
    os.makedirs(out_dir, exist_ok=True)
    data = build(*default_feed_span(date.today()))
    path = os.path.join(out_dir, 'gochara.json')
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    print(f'Wrote {path}: {len(data["days"])} days from {data["start"]}')
