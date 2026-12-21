"""Tests for the daily blog Panchangam brief generator and post verifier."""

from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from tools.blog_brief import (
    BLOG_CITY_NAMES,
    build_daily_blog_brief,
    format_brief_markdown,
    resolve_target_date,
)
from tools.blog_brief import main as brief_main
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


def test_brief_cli_writes_json_and_markdown(tmp_path: Path):
    json_out = tmp_path / 'brief.json'
    rc_json = brief_main(['--date', '2026-12-22', '--format', 'json', '--output', str(json_out)])
    assert rc_json == 0
    payload = json.loads(json_out.read_text(encoding='utf-8'))
    assert payload['target_date'] == '2026-12-22'

    md_out = tmp_path / 'brief.md'
    rc_md = brief_main(['--date', '2026-12-22', '--format', 'markdown', '--output', str(md_out)])
    assert rc_md == 0
    assert '2026-12-22' in md_out.read_text(encoding='utf-8')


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
    brief = build_daily_blog_brief(date(2026, 12, 21))
    table = brief['diaspora_cities']['markdown_table']
    return f"""---
title: "Mukkoti Dwadashi: Swami Pushkarini Chakra Snanam and Dwadashi Parana"
subtitle: Why Monday, December 21, 2026 completes the Vaikuntha Ekadashi vrata in Parabhava Samvatsara
slug: {slug}
date: 2026-12-21
author: Astro Chaganti
readingTime: 10 min read
category: Sacred Observances
tags: Mukkoti Dwadashi, Lord Venkateswara, Tirumala, Swami Pushkarini, Margashira
summary: "Puranic lore of Swami Pushkarini Teertha Mukkoti, Lord Sri Venkateswara's dawn Chakra Snanam at Tirumala, King Sankhana's redemption, and Drik-verified Dwadashi timings."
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

According to the *Varaha Purana* and *Skanda Purana* sections of the *Sri Venkatachala Mahatmyam*, **Lord Sri Venkateswara** sanctifies **Swami Pushkarini** at **Tirumala** at Arunodaya today.

![Golden Sudarshana Chakrathalwar immersed in Swami Pushkarini waters at Tirumala](/blog/images/tirumala-chakra-snanam.webp "Chakra Snanam at Swami Pushkarini reflecting the golden Ananda Nilayam Vimana.")

::: observance
Complete Dwadashi Parana after sunrise once Hari Vasara has elapsed, offering cooked sattvika food with Tulasi and usirikaya (amla).
:::

## Verified Panchangam Timings: December 21, 2026 (India & Diaspora)

{table}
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
        .replace('06:41', '07:59', 1)
        .replace('Parabhava', 'Prabhava తెలుగు')
    )
    post_path = posts_dir / 'mukkoti-dwadashi-2026.md'
    post_path.write_text(bad_md, encoding='utf-8')
    sitemap_path.write_text('<urlset></urlset>', encoding='utf-8')

    errors = verify_blog_post(post_path, images_dir=images_dir, sitemap_path=sitemap_path)
    joined = '\n'.join(errors)
    assert 'missing image file' in joined.lower()
    assert 'non-latin' in joined.lower() or 'telugu' in joined.lower()
    assert 'samvatsara' in joined.lower()
    assert 'sunrise' in joined.lower()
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

