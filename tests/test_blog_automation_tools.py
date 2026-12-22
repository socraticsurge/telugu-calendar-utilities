"""Tests for the daily blog Panchangam brief generator and post verifier."""

from __future__ import annotations

import functools
import http.server
import json
import threading
import urllib.request
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from tools import preview_blog
from tools.blog_brief import (
    BLOG_CITY_NAMES,
    build_daily_blog_brief,
    format_brief_markdown,
    resolve_target_date,
)
from tools.blog_brief import main as brief_main
from tools.preview_blog import (
    NoCacheStaticHandler,
    ensure_preview_server,
    is_preview_healthy,
    resolve_preview_url,
)
from tools.verify_blog_post import main as verify_main
from tools.verify_blog_post import (
    sync_sitemap,
    verify_blog_post,
)

ROOT = Path(__file__).resolve().parents[1]
VAIKUNTHA_POST = ROOT / 'src' / 'blog' / 'posts' / 'vaikuntha-ekadashi-2026.md'


def test_resolve_target_date_handles_explicit_today_and_tomorrow():
    fixed_now = datetime(2026, 12, 21, 20, 0, tzinfo=ZoneInfo('Asia/Kolkata'))

    assert resolve_target_date('2026-12-25', now_ist=fixed_now) == date(2026, 12, 25)
    assert resolve_target_date(None, tomorrow=False, now_ist=fixed_now) == date(2026, 12, 21)
    assert resolve_target_date(None, tomorrow=True, now_ist=fixed_now) == date(2026, 12, 22)

    with pytest.raises(ValueError, match='YYYY-MM-DD'):
        resolve_target_date('21-12-2026', now_ist=fixed_now)


def test_brief_captures_full_panchangam_and_mukkoti_dwadashi_arc():
    """Dec 21, 2026 is Shukla Dwadashi immediately following Vaikuntha Ekadashi."""
    brief = build_daily_blog_brief(date(2026, 12, 21))

    assert brief['target_date'] == '2026-12-21'
    assert brief['previous_date'] == '2026-12-20'
    assert brief['next_date'] == '2026-12-22'
    assert brief['civil_weekday'] == 'Monday'

    tirupati = brief['reference_panchangam']['Tirupati']
    assert tirupati['metadata']['samvatsara'] == 'Parabhava'
    assert tirupati['metadata']['maasam'] == 'Margashira'
    assert tirupati['metadata']['paksham'] == 'Shukla'
    assert tirupati['metadata']['solar_sign'] == 'Dhanu'
    assert tirupati['metadata']['vaaram'] == 'Somavaram'
    assert tirupati['pancha_anga']['tithi']['name'] == 'Shukla Dwadashi'
    assert tirupati['pancha_anga']['tithi']['family'] == 'Bhadra'
    assert tirupati['pancha_anga']['tithi']['is_rikta'] is False
    assert tirupati['pancha_anga']['nakshatra']['name'] == 'Bharani'
    assert len(tirupati['windows']['horas']) == 24
    assert len(tirupati['windows']['lagna_transitions']) >= 12
    assert len(tirupati['assessments']['panchanga_shuddhi']['limbs']) == 5

    arc = brief['three_day_arc']
    assert arc['yesterday']['is_ekadashi'] is True
    assert arc['yesterday']['ekadashi_name'] == 'Mokshada (Vaikunta)'
    assert arc['today']['tithi'] == 'Shukla Dwadashi'
    arc_text = ' '.join(arc['arc_notes'])
    assert 'Mokshada (Vaikunta)' in arc_text
    assert 'Parana' in arc_text
    assert 'Hari Vasara' in arc_text
    assert 'Mukkoti Dwadashi' in arc_text


def test_brief_includes_three_systems_planetary_sky_12_cities_and_tirumala_cues():
    """Dec 20, 2026 covers Ekadashi diaspora Kshaya shift in San Jose and 9 grahas."""
    brief = build_daily_blog_brief(date(2026, 12, 20))

    systems = brief['system_comparison']['Tirupati']['systems']
    assert set(systems) == {'drik', 'surya_siddhanta', 'vakya'}
    assert brief['system_comparison']['Tirupati']['all_agree_on_tithi'] is True

    sky = brief['planetary_sky']
    assert len(sky['graha_positions']) == 9
    assert isinstance(sky['nearby_ingresses'], list)
    assert isinstance(sky['active_combustions'], list)
    assert isinstance(sky['active_graha_yuddha'], list)

    diaspora = brief['diaspora_cities']
    city_names = tuple(row['city'] for row in diaspora['cities'])
    assert city_names == BLOG_CITY_NAMES
    san_jose = next(row for row in diaspora['cities'] if row['city'] == 'San Jose')
    assert san_jose['differs_from_india_tithi'] is True
    assert any('San Jose' in note for note in diaspora['diaspora_shifts'])
    assert '| **Hyderabad**' in diaspora['markdown_table']
    assert '| **San Jose**' in diaspora['markdown_table']

    cues = brief['tirumala_cues']
    assert cues['vaaram_seva']
    assert any('Dhanurmasa' in item or 'Bilva' in item for item in cues['special_alignments'])
    assert any(post['slug'] == 'vaikuntha-ekadashi-2026' for post in brief['recent_posts'])

    md = format_brief_markdown(brief)
    assert '# Daily Blog Panchangam Brief — 2026-12-20' in md
    assert 'Mokshada (Vaikunta)' in md


def test_brief_cli_writes_json_and_markdown(capsys):
    rc_json = brief_main(['--date', '2026-12-22', '--format', 'json'])
    assert rc_json == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload['target_date'] == '2026-12-22'

    rc_md = brief_main(['--date', '2026-12-22', '--format', 'markdown'])
    assert rc_md == 0
    assert '2026-12-22' in capsys.readouterr().out


def test_published_vaikuntha_ekadashi_post_passes_verifier():
    errors = verify_blog_post(
        VAIKUNTHA_POST,
        images_dir=ROOT / 'src' / 'blog' / 'images',
        sitemap_path=ROOT / 'public' / 'sitemap.xml',
    )
    assert errors == []
    assert verify_main([str(VAIKUNTHA_POST)]) == 0


def _write_dummy_images(images_dir: Path, names: list[str]) -> None:
    images_dir.mkdir(parents=True, exist_ok=True)
    for name in names:
        (images_dir / name).write_bytes(b'RIFF\x24\x00\x00\x00WEBPVP8 ')


def _valid_post_markdown(slug: str = 'mukkoti-dwadashi-2026') -> str:
    return f"""---
title: "Mukkoti Dwadashi: Swami Pushkarini Chakra Snanam and Dwadashi Parana"
subtitle: Why Monday, December 21, 2026 completes the Vaikuntha Ekadashi vrata in Parabhava Samvatsara
slug: {slug}
date: 2026-12-21
author: Astro Chaganti
readingTime: 10 min read
category: Sacred Observances
tags: Mukkoti Dwadashi, Lord Venkateswara, Tirumala, Swami Pushkarini, Margashira
summary: "Puranic lore of Swami Pushkarini Teertha Mukkoti, Lord Sri Venkateswara's dawn Chakra Snanam at Tirumala, and King Ambarisha's Dwadashi Parana."
heroImage: /blog/images/dwadashi-hero.webp
heroAlt: Dawn Chakra Snanam at Swami Pushkarini beside Ananda Nilayam Vimana in Tirumala
heroCaption: "Sudarshana Chakra Snanam at Swami Pushkarini on Mukkoti Dwadashi dawn."
---

On this winter Monday of **Parabhava Samvatsara**, **Margashira Shukla Dwadashi** dawns across India in **Bharani** Nakshatra.

::: shloka
śrīyah kāntāya kalyāṇa nidhaye nidhaye'rthinām
śrī veṅkaṭa nivāsāya śrīnivāsāya maṅgaḷam
~ Sri Venkatesa Mangalasasanam ("Auspiciousness unto Srinivasa, beloved of Sri Mahalakshmi, abode of blessings upon Venkatachala.")
:::

## The Purana Story of Dwadashi and Ambarisha

In the *Bhagavata Purana* (Ninth Skandha), King Ambarisha kept the Ekadashi fast and honoured **Dwadashi Parana** with unwavering devotion to Narayana.

![King Ambarisha offering tulasi water at dawn before a Vishnu shrine](/blog/images/ambarisha-dwadashi.webp "King Ambarisha honouring the sacred Dwadashi Parana threshold in the Bhagavata Purana.")

## Lord Sri Venkateswara and Swami Pushkarini Teertha Mukkoti at Tirumala

According to the *Varaha Purana* and *Skanda Purana* sections of the *Sri Venkatachala Mahatmyam*, **Lord Sri Venkateswara** sanctifies **Swami Pushkarini** at **Tirumala** at Arunodaya today. Check local timings on [Today's Panchangam](/).

![Golden Sudarshana Chakrathalwar immersed in Swami Pushkarini waters at Tirumala](/blog/images/tirumala-chakra-snanam.webp "Chakra Snanam at Swami Pushkarini reflecting the golden Ananda Nilayam Vimana.")

::: observance
Complete Dwadashi Parana after sunrise once Hari Vasara has elapsed, offering cooked sattvika food with Tulasi and usirikaya (amla).
:::
"""


def test_sync_sitemap_and_verify_generated_post(tmp_path: Path):
    posts_dir = tmp_path / 'posts'
    images_dir = tmp_path / 'images'
    sitemap_path = tmp_path / 'sitemap.xml'
    posts_dir.mkdir()

    _write_dummy_images(
        images_dir,
        ['dwadashi-hero.webp', 'ambarisha-dwadashi.webp', 'tirumala-chakra-snanam.webp'],
    )
    post_path = posts_dir / 'mukkoti-dwadashi-2026.md'
    post_path.write_text(_valid_post_markdown(), encoding='utf-8')

    xml = sync_sitemap(posts_dir=posts_dir, sitemap_path=sitemap_path)
    assert 'https://panchangam.astrochaganti.com/blog/' in xml
    assert 'https://panchangam.astrochaganti.com/blog/mukkoti-dwadashi-2026/' in xml

    errors = verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path)
    assert errors == []


def test_verifier_catches_missing_images_script_violations_and_wrong_sunrise(tmp_path: Path):
    posts_dir = tmp_path / 'posts'
    images_dir = tmp_path / 'images'
    sitemap_path = tmp_path / 'sitemap.xml'
    posts_dir.mkdir()
    _write_dummy_images(images_dir, ['dwadashi-hero.webp'])

    bad_md = (
        _valid_post_markdown()
        .replace('Parabhava', 'Prabhava తెలుగు')
        + '\n## Verified Panchangam Timings: December 21, 2026\nSunrise is 06:41 IST.\n'
    )
    post_path = posts_dir / 'mukkoti-dwadashi-2026.md'
    post_path.write_text(bad_md, encoding='utf-8')
    sitemap_path.write_text('<urlset></urlset>', encoding='utf-8')

    errors = verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path)
    joined = '\n'.join(errors)
    assert 'missing image file' in joined.lower()
    assert 'non-latin' in joined.lower() or 'telugu' in joined.lower()
    assert 'samvatsara' in joined.lower()
    assert 'verified panchangam timings' in joined.lower()
    assert 'clock timestamps' in joined.lower()
    assert 'sitemap' in joined.lower()
    assert verify_main([str(post_path)]) == 1


def test_brief_covers_sankramanam_shravana_pournami_and_stdout(capsys, tmp_path: Path):
    """Exercise Sankramanam (Dec 16), Shravana festival (Dec 14), and Pournami (Dec 23)."""
    sankranti_brief = build_daily_blog_brief(date(2026, 12, 16), posts_dir=tmp_path / 'none')
    assert any('Sankramanam' in n for n in sankranti_brief['three_day_arc']['arc_notes'])
    assert sankranti_brief['recent_posts'] == []

    shravana_brief = build_daily_blog_brief(date(2026, 12, 14))
    assert any(
        'Shravana' in item for item in shravana_brief['tirumala_cues']['special_alignments']
    )
    assert any('Festivals today' in n for n in shravana_brief['three_day_arc']['arc_notes'])

    pournami_brief = build_daily_blog_brief(date(2026, 12, 24))
    assert any(
        'Garuda Seva' in item
        for item in pournami_brief['tirumala_cues']['special_alignments']
    )

    assert brief_main(['--date', '2026-12-19', '--format', 'markdown']) == 0
    captured = capsys.readouterr()
    assert 'Dashami preparation eve' in captured.out


def test_verifier_edge_cases_for_fences_frontmatter_images_and_tables(tmp_path: Path):
    missing_file = tmp_path / 'missing.md'
    assert 'does not exist' in verify_blog_post(missing_file)[0]

    no_fence = tmp_path / 'no-fence.md'
    no_fence.write_text('Plain body without frontmatter', encoding='utf-8')
    assert 'frontmatter' in verify_blog_post(no_fence)[0].lower()

    unclosed_fence = tmp_path / 'unclosed.md'
    unclosed_fence.write_text('---\ntitle: Test\n', encoding='utf-8')
    assert 'frontmatter' in verify_blog_post(unclosed_fence)[0].lower()

    edge_post = tmp_path / 'wrong-stem.md'
    edge_post.write_text(
        """---
title: "Edge Case Post"
subtitle: "Subtitle"
slug: expected-slug
date: not-a-date
author: Astro Chaganti
readingTime: 5 min read
category: Sacred Almanac
tags: Test
summary: "Summary"
heroImage: /assets/wrong-prefix.jpg
heroAlt: Hero alt
heroCaption: Hero caption
---

:::
::: unknownkind
No citation line and unclosed block

![](/blog/images/../traversal.jpg)
![Alt without caption](/blog/images/bad.bmp)
![Broken syntax](/blog/images/unclosed

| City | Sunrise |
| --- | --- |
| **Hyderabad** | no-time |
""",
        encoding='utf-8',
    )
    errs = '\n'.join(verify_blog_post(edge_post, images_dir=tmp_path))
    assert 'filename stem' in errs.lower()
    assert 'invalid frontmatter date' in errs.lower()
    assert 'must start with /blog/images/' in errs.lower()
    assert 'unexpected closing :::' in errs.lower()
    assert 'unsupported custom block' in errs.lower()
    assert 'unclosed :::' in errs.lower()
    assert 'missing alt text' in errs.lower()
    assert 'unsupported image extension' in errs.lower()
    assert 'malformed inline image' in errs.lower()
    assert 'venkateswara' in errs.lower()


def test_verifier_accepts_table_free_post_and_forbids_timings_table_from_dec_22(tmp_path: Path):
    posts_dir = tmp_path / 'posts'
    images_dir = tmp_path / 'images'
    sitemap_path = tmp_path / 'sitemap.xml'
    posts_dir.mkdir()
    _write_dummy_images(
        images_dir,
        ['dwadashi-hero.webp', 'ambarisha-dwadashi.webp', 'tirumala-chakra-snanam.webp'],
    )

    slug = 'trayodashi-padmaradhana-2026'
    table_free_md = (
        _valid_post_markdown(slug=slug)
        .replace('date: 2026-12-21', 'date: 2026-12-22', 1)
    )

    post_path = posts_dir / f'{slug}.md'
    post_path.write_text(table_free_md, encoding='utf-8')
    sync_sitemap(posts_dir=posts_dir, sitemap_path=sitemap_path)

    assert verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path) == []

    with_table_md = table_free_md + '\n## Verified Panchangam Timings: December 22, 2026\n'
    post_path.write_text(with_table_md, encoding='utf-8')
    errors = verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path)
    assert any('Verified Panchangam Timings' in err for err in errors)

    with_timestamp_md = table_free_md + '\nRohini begins at 10:45 IST today.\n'
    post_path.write_text(with_timestamp_md, encoding='utf-8')
    ts_errors = verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path)
    assert any('clock timestamps' in err for err in ts_errors)


def test_preview_url_resolution_and_static_handler_health(tmp_path: Path):
    posts_dir = tmp_path / 'posts'
    dist_dir = tmp_path / 'dist'
    (dist_dir / 'blog').mkdir(parents=True)
    posts_dir.mkdir()
    (posts_dir / 'sample-post-2026.md').write_text('---\nslug: sample-post-2026\n---\n', encoding='utf-8')
    (dist_dir / 'blog' / 'index.html').write_text('<h1>Sacred Almanac</h1>', encoding='utf-8')

    assert resolve_preview_url(None, port=4173, posts_dir=posts_dir) == 'http://127.0.0.1:4173/blog/'
    assert (
        resolve_preview_url('sample-post-2026.md', port=4173, posts_dir=posts_dir)
        == 'http://127.0.0.1:4173/blog/sample-post-2026/'
    )
    with pytest.raises(ValueError, match='1024..65535'):
        resolve_preview_url(None, port=80, posts_dir=posts_dir)
    with pytest.raises(ValueError, match='Unknown blog post slug'):
        resolve_preview_url('nonexistent-slug', port=4173, posts_dir=posts_dir)

    handler = functools.partial(NoCacheStaticHandler, directory=str(dist_dir))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as httpd:
        port = int(httpd.server_address[1])
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            assert is_preview_healthy(port) is True
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/blog/') as resp:
                assert resp.headers.get('Cache-Control') == 'no-store'
        finally:
            httpd.shutdown()
    assert is_preview_healthy(port) is False


def test_preview_server_lifecycle_and_cli(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys):
    missing_dist = tmp_path / 'empty-dist'
    monkeypatch.setattr(preview_blog, 'is_preview_healthy', lambda _port=4173: False)
    with pytest.raises(FileNotFoundError, match='npm run build'):
        ensure_preview_server(port=4199, dist_dir=missing_dist)

    built_dist = tmp_path / 'built-dist'
    (built_dist / 'blog').mkdir(parents=True)
    (built_dist / 'blog' / 'index.html').write_text('ok', encoding='utf-8')
    spawned: list[list[str]] = []
    opened: list[str] = []

    monkeypatch.setattr(
        preview_blog.subprocess,
        'Popen',
        lambda cmd, **_kw: spawned.append(list(cmd)),
    )
    monkeypatch.setattr(preview_blog, '_wait_until_healthy', lambda _port, attempts=30: True)
    assert ensure_preview_server(port=4199, dist_dir=built_dist) is True
    assert '--daemon' in spawned[0]

    monkeypatch.setattr(preview_blog, 'ensure_preview_server', lambda *, port=4173: True)
    monkeypatch.setattr(preview_blog.webbrowser, 'open', lambda url: opened.append(url) or True)
    rc = preview_blog.main(['--slug', 'vaikuntha-ekadashi-2026', '--port', '4199', '--open'])
    assert rc == 0
    assert opened == ['http://127.0.0.1:4199/blog/vaikuntha-ekadashi-2026/']
    assert 'vaikuntha-ekadashi-2026' in capsys.readouterr().out

    monkeypatch.setattr(preview_blog, 'ensure_preview_server', lambda *, port=4173: False)
    assert preview_blog.main(['--port', '4199']) == 1

