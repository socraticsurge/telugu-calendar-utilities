"""LLM-generated Rasi Phalalu for all 12 rashis in a single daily run.

Single-call approach: Python pre-synthesizes all 9 sidereal transits per rasi
into slow backdrop, daily Moon tempo, supported life areas (tailwinds),
vedha/conjunction cross-currents, and friction areas (headwinds). The model
returns two short, scannable paragraphs plus concrete "Lean into" and
"Pace or avoid" guidance blocks for all 12 rashis in one structured JSON response.

Every transit cited by name in the prose is verified against computed gochara
before the result is accepted. The prose remains model interpretation and is
labelled as such in the output contract; it is not represented as engine-verified.
"""

import json
import os
import re
import time

from telugu_panchangam.gochara.rules import gochara_for, named_conditions
from telugu_panchangam.panchangam_names import RASHI_NAMES
from telugu_panchangam.personal.chandrabalam import chandra_position, chandra_verdict
from telugu_panchangam.personal.phalalu import HOUSE_MEANINGS

_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
PRIMARY_MODEL = 'gemini-helium'
FALLBACK_MODEL = 'gemini-3.5-flash-lite'
# Google AI Studio / Gemini thinking-model guidance recommends temperature 1.0
# so internal chain-of-thought reasoning does not loop or exhaust token budget.
TEMPERATURE = 1.0
_THINKING_LEVEL = 'MEDIUM'
_MAX_OUTPUT_TOKENS = 65536
_REQUEST_TIMEOUT = 180
_MAX_RETRIES = 3
_BASE_DELAY = 10.0
_VERIFY_RETRIES = 3
_SLOW_GRAHAS = ('Shani', 'Guru', 'Rahu', 'Ketu')
_MIN_CITED_GRAHAS = 2
_MAX_CITED_GRAHAS = 5
_MIN_PARAGRAPH_SENTENCES = 2

_GRAHA_ALIASES = {
    'sun': 'Surya',
    'moon': 'Chandra',
    'mars': 'Kuja',
    'mangala': 'Kuja',
    'mercury': 'Budha',
    'budh': 'Budha',
    'jupiter': 'Guru',
    'brihaspati': 'Guru',
    'bruhaspati': 'Guru',
    'venus': 'Shukra',
    'saturn': 'Shani',
    'sani': 'Shani',
    'north node': 'Rahu',
    'south node': 'Ketu',
}

LLM_PHALALU_PROVENANCE = 'daily_horoscope.llm_interpretation'

# Model prose must not manufacture precision or give individualized high-stakes
# directions from rasi-level transit facts.
_UNSUPPORTED_GUIDANCE = (
    re.compile(r'\b(?:morning|afternoon|evening|noon|midnight)\b', re.IGNORECASE),
    re.compile(r'\b\d+\s*(?:hours?|days?)\b', re.IGNORECASE),
    re.compile(
        r'\b(?:contracts?|agreements?|investments?|investing|legal|medical|medication|diagnosis|surgery)\b',
        re.IGNORECASE,
    ),
)


def _canonical_graha(name: str) -> str:
    """Map an English or synonym graha label to the engine's Sanskrit
    name; pass unknown names through unchanged so genuinely invented
    grahas are still rejected by _verify."""
    return _GRAHA_ALIASES.get(name.strip().lower(), name)


_SYSTEM = (
    '<role>\n'
    'You are a seasoned Jyotish columnist writing a lucid, practical daily Rasi Phalalu '
    'reading in clear English (no Telugu script). Address the reader warmly as "you".\n'
    '</role>\n\n'
    '<synthesis_method>\n'
    'Account for the ENTIRE 9-graha configuration supplied for each rasi — the slow structural '
    'backdrop (Shani, Guru, Rahu, Ketu), the daily Moon tempo (Chandra + lunar star), and the '
    'medium catalysts (Surya, Kuja, Budha, Shukra), including shared-house clusters and vedha '
    'cross-currents — by synthesizing them into everyday human situations rather than listing '
    'planets one by one:\n'
    '1. NEVER write a planet-by-planet roll-call ("Planet A in house X... Planet B in house Y...").\n'
    '2. Name ONLY 2 to 4 decisive grahas across the two paragraphs as astrological anchors, '
    'and translate the rest of the 9-graha brief directly into plain-English life themes '
    '(focused work, conversations, family/home rhythm, and personal energy).\n'
    '3. Write two short, scannable paragraphs per rasi:\n'
    '   - overview (3–4 sentences): What today feels like overall — mental bandwidth, emotional '
    'tone from Chandra, and the overarching slow-planet weather (including Sade Sati or Ashtama Shani if active).\n'
    '   - dynamics (3–4 sentences): Where momentum flows easily today versus where cross-currents '
    'or friction ask for patience — concrete, relatable situations at work, at home, or with people.\n'
    '4. Write two crisp, ready-to-implement daily guidance sentences (avoid repetitive "sit in quiet '
    'introspection" clichés; vary actions across rashis to match each chart\'s specific tailwinds):\n'
    '   - lean_into (1 sentence): One concrete everyday task, conversation style, or focus that '
    'today\'s supported houses make genuinely productive.\n'
    '   - mindful_of (1 sentence): One specific friction habit or overreaction to pace or avoid today.\n'
    '</synthesis_method>\n\n'
    '<guardrails>\n'
    '- Ground every astrological anchor strictly in the supplied houses and verdicts.\n'
    '- List in transits_cited ONLY the 2 to 4 grahas you explicitly named in overview or dynamics '
    '(each with its exact Sanskrit name, house 1–12, and verdict from the input data).\n'
    '- NEVER use intraday time-of-day words anywhere: morning, afternoon, evening, noon, midnight.\n'
    '- NEVER write numeric hour or day durations (e.g. "2 hours", "48 hours", "3 days").\n'
    '- NEVER mention high-stakes domains or words: contract, contracts, agreement, agreements, '
    'investment, investments, investing, legal, medical, medication, diagnosis, surgery.\n'
    '</guardrails>\n\n'
    '<style_exemplar>\n'
    'overview: "You have sharp focus beneath the surface today, even if outer demands tug your '
    'attention in two directions at once. With Chandra in your sign under vedha and Shani in your '
    'twelfth house during rising Sade Sati, your first instinct may be to rush replies or carry '
    'other people\'s urgency, so an unhurried pace serves you far better than speed. Keeping your '
    'schedule slightly lighter leaves room for clear thinking."\n'
    'dynamics: "Behind-the-scenes problem-solving, research, and untangling messy practical details '
    'flow smoothly, supported by Budha lending steady analytical clarity. Creative projects and '
    'exchanges with loved ones hold warm ideas, though mixed fifth-house energy warns against '
    'sounding impatient when others move slower than you. At home and in close partnerships, '
    'simple expectations keep minor differences from escalating."\n'
    'lean_into: "Carve out one uninterrupted block to clear a detailed analytical, writing, or planning task on your own."\n'
    'mindful_of: "Pause before correcting family members or partners when a casual conversation moves slower than you expected."\n'
    '</style_exemplar>'
)

_SCHEMA = {
    'type': 'array',
    'items': {
        'type': 'object',
        'properties': {
            'rasi': {
                'type': 'string',
                'description': 'Exact Sanskrit rasi name from the input.',
            },
            'overview': {
                'type': 'string',
                'description': (
                    'First short paragraph (3–4 sentences): overall feel, mental bandwidth, '
                    'and slow-planet backdrop in plain English.'
                ),
            },
            'dynamics': {
                'type': 'string',
                'description': (
                    'Second short paragraph (3–4 sentences): where practical momentum flows '
                    'versus where cross-currents or friction ask for patience.'
                ),
            },
            'lean_into': {
                'type': 'string',
                'description': (
                    'One concrete, everyday, low-stakes action or focus to lean into today.'
                ),
            },
            'mindful_of': {
                'type': 'string',
                'description': (
                    'One specific friction point or reactive habit to pace or avoid today.'
                ),
            },
            'transits_cited': {
                'type': 'array',
                'description': (
                    'Only the 2 to 4 headline grahas explicitly named in overview or dynamics.'
                ),
                'items': {
                    'type': 'object',
                    'properties': {
                        'graha': {'type': 'string'},
                        'position': {'type': 'integer'},
                        'verdict': {
                            'type': 'string',
                            'enum': ['favourable', 'blocked', 'adverse'],
                        },
                    },
                    'required': ['graha', 'position', 'verdict'],
                },
            },
        },
        'required': [
            'rasi',
            'overview',
            'dynamics',
            'lean_into',
            'mindful_of',
            'transits_cited',
        ],
    },
}


class VerificationError(Exception):
    pass


def _is_visible_text_part(part: object) -> bool:
    if not isinstance(part, dict) or part.get('thought'):
        return False
    return isinstance(part.get('text'), str)


def _first_candidate_parts(candidates: list) -> list:
    content = candidates[0].get('content')
    if not isinstance(content, dict):
        return []
    return content.get('parts') or []


def _extract_candidate_text(payload: dict) -> str:
    """Join non-thought text parts from the first Gemini candidate."""
    candidates = payload.get('candidates')
    if not candidates:
        raise ValueError(f'No candidates returned by Gemini API: {payload!r}')
    parts = _first_candidate_parts(candidates)
    return ''.join(part['text'] for part in parts if _is_visible_text_part(part))


def _post(model: str, body: dict) -> str:
    """POST to the Gemini REST API and return the text of the first candidate."""
    import requests  # lazy: only the network path needs the [llm] extra

    api_key = os.environ['rasiphalalu']
    url = f'{_API_BASE}/{model}:generateContent'
    resp = requests.post(
        url,
        headers={
            'Content-Type': 'application/json',
            'x-goog-api-key': api_key,
        },
        json=body,
        timeout=_REQUEST_TIMEOUT,
    )
    resp.raise_for_status()
    return _extract_candidate_text(resp.json())


_RETRYABLE = {429, 500, 502, 503, 504}
_FALLBACK_STATUSES = {402, 403, 404, 429, 500, 502, 503, 504}


def _call_with_retry(model: str, body: dict) -> str:
    """Call _post(), retrying up to _MAX_RETRIES times on transient errors."""
    import requests  # lazy: only the network path needs the [llm] extra

    for attempt in range(_MAX_RETRIES):
        try:
            return _post(model, body)
        except requests.HTTPError as e:
            if e.response.status_code in _RETRYABLE and attempt < _MAX_RETRIES - 1:
                delay = _BASE_DELAY * (2**attempt)
                print(
                    f'429 rate limit, retrying in {delay:.0f}s (attempt {attempt + 1}/{_MAX_RETRIES})'
                )
                time.sleep(delay)
                continue
            raise
    raise RuntimeError('unreachable: retry loop exited without return or raise')


def _generation_config_for(model: str) -> dict:
    config: dict = {
        'temperature': TEMPERATURE,
        'maxOutputTokens': _MAX_OUTPUT_TOKENS,
        'responseMimeType': 'application/json',
        'responseSchema': _SCHEMA,
    }
    if model == PRIMARY_MODEL:
        config['thinkingConfig'] = {'thinkingLevel': _THINKING_LEVEL}
    return config


def _generate(model: str, user_prompt: str) -> list[dict]:
    body = {
        'systemInstruction': {'parts': [{'text': _SYSTEM}]},
        'contents': [{'role': 'user', 'parts': [{'text': user_prompt}]}],
        'generationConfig': _generation_config_for(model),
    }
    text = _call_with_retry(model, body)
    start = text.find('[')
    end = text.rfind(']')
    if start == -1 or end == -1:
        raise ValueError(f'No JSON array found in model response: {text[:200]!r}')
    return json.loads(text[start : end + 1])


def _sentence_count(paragraph: str) -> int:
    return len([s for s in re.split(r'[.!?]+', paragraph) if s.strip()])


def _verify_paragraph_lengths(rasi: str, item: dict) -> None:
    for field in ('overview', 'dynamics'):
        value = item.get(field, '').strip()
        count = _sentence_count(value)
        if count < _MIN_PARAGRAPH_SENTENCES:
            raise VerificationError(
                f'{rasi}: {field} needs at least {_MIN_PARAGRAPH_SENTENCES} sentences, got {count}'
            )


def _verify_guidance_blocks_present(rasi: str, item: dict) -> None:
    for field in ('lean_into', 'mindful_of'):
        if not item.get(field, '').strip():
            raise VerificationError(f'{rasi}: empty {field}')


def _verify_anchor_citation_count(rasi: str, citations: list[dict]) -> None:
    cited_grahas = {_canonical_graha(c['graha']) for c in citations}
    if not (_MIN_CITED_GRAHAS <= len(cited_grahas) <= _MAX_CITED_GRAHAS):
        raise VerificationError(
            f'{rasi}: expected {_MIN_CITED_GRAHAS}–{_MAX_CITED_GRAHAS} key anchor '
            f'citations (not a planet roll-call), got {len(cited_grahas)}'
        )


def _verify_synthesized_item_layout(item: dict) -> None:
    rasi = item['rasi']
    _verify_paragraph_lengths(rasi, item)
    _verify_guidance_blocks_present(rasi, item)
    _verify_anchor_citation_count(rasi, item['transits_cited'])


def _verify_synthesized_layout(items: list[dict]) -> None:
    """Enforce scannable 2-paragraph structure, 2 guidance blocks, and anti-roll-call cap."""
    for item in items:
        _verify_synthesized_item_layout(item)


def _generate_verified(
    model: str,
    user_prompt: str,
    all_rashis: dict,
    *,
    require_synthesized_layout: bool = False,
) -> list[dict]:
    """Generate and verify, regenerating on VerificationError or truncated JSON."""
    last_err: Exception | None = None
    for attempt in range(_VERIFY_RETRIES):
        try:
            items = _generate(model, user_prompt)
            _verify(items, all_rashis)
            if require_synthesized_layout:
                _verify_synthesized_layout(items)
            return items
        except (VerificationError, ValueError) as e:
            last_err = e
            print(f'Verification failed (attempt {attempt + 1}/{_VERIFY_RETRIES}): {e}')
    if last_err is None:
        raise RuntimeError('Verification loop exited without attempting verification')
    raise last_err


def _compute_all_rashis(sky: dict[str, str]) -> dict:
    result = {}
    for rasi in RASHI_NAMES:
        verdicts = {v['graha']: v for v in gochara_for(rasi, sky)}
        moon_pos = chandra_position(rasi, sky['Chandra'])
        result[rasi] = {
            'verdicts': verdicts,
            'conditions': named_conditions(rasi, sky),
            'moon_house': moon_pos,
            'moon_verdict': chandra_verdict(moon_pos),
        }
    return result


def _format_sky(positions: list[dict]) -> str:
    lines = []
    for p in positions:
        retro = ' (retrograde)' if p.get('retrograde') else ''
        ingress = (
            f', moves to {p["next_rasi"]} on {p["rasi_until"]} (IST)'
            if p.get('rasi_until')
            else ''
        )
        lines.append(
            f'  {p["graha"]}: {p["rasi"]}, {p["nakshatra"]} pada {p["pada"]}{retro}{ingress}'
        )
    return '\n'.join(lines)


def _house_clusters(verdicts: dict) -> str:
    by_house: dict[int, list[str]] = {}
    for graha, v in verdicts.items():
        by_house.setdefault(v['position'], []).append(f'{graha} [{v["verdict"]}]')
    clusters = [
        f'house {house} ({HOUSE_MEANINGS[house]}: {", ".join(entries)})'
        for house, entries in sorted(by_house.items())
        if len(entries) > 1
    ]
    return '; '.join(clusters) if clusters else 'none (all 9 grahas in distinct houses)'


def _domain_group(verdicts: dict, target_verdict: str) -> str:
    entries = []
    for graha, v in verdicts.items():
        if v['verdict'] != target_verdict:
            continue
        domain = HOUSE_MEANINGS[v['position']]
        vedha = f', vedha by {v["vedha_by"]}' if v['vedha_by'] else ''
        entries.append(f'{domain} (house {v["position"]}, {graha}{vedha})')
    return '; '.join(entries) if entries else 'none'


def _slow_backdrop_summary(verdicts: dict, sky_meta: dict) -> str:
    parts = []
    for graha in _SLOW_GRAHAS:
        v = verdicts[graha]
        retro = ' retrograde' if sky_meta.get(graha, {}).get('retrograde') else ''
        parts.append(
            f'{graha}{retro} in house {v["position"]} ({HOUSE_MEANINGS[v["position"]]}, {v["verdict"]})'
        )
    return '; '.join(parts)


def _format_graha_verdict_line(graha: str, verdict: dict, sky_meta: dict) -> str:
    vedha = f' [vedha by {verdict["vedha_by"]}]' if verdict['vedha_by'] else ''
    meta = sky_meta.get(graha)
    if not meta:
        return f'  {graha}: house {verdict["position"]} → {verdict["verdict"]}{vedha}'
    retro = ', retrograde' if meta.get('retrograde') else ''
    star = f'{meta["nakshatra"]} pada {meta["pada"]}'
    return (
        f'  {graha} ({meta["rasi"]}, {star}{retro}): '
        f'house {verdict["position"]} → {verdict["verdict"]}{vedha}'
    )


def _format_rasi_verdicts(rasi: str, data: dict, sky_meta: dict) -> list[str]:
    verdicts = data['verdicts']
    lines = [
        f'\n{rasi}:',
        f'  Moon & daily tempo: house {data["moon_house"]} ({HOUSE_MEANINGS[data["moon_house"]]}, chandrabalam={data["moon_verdict"]}, gochara={verdicts["Chandra"]["verdict"]})',
        f'  Slow backdrop: {_slow_backdrop_summary(verdicts, sky_meta)}',
        f'  Tailwinds (supported areas): {_domain_group(verdicts, "favourable")}',
        f'  Cross-currents (vedha-blocked): {_domain_group(verdicts, "blocked")}',
        f'  Headwinds (areas to pace): {_domain_group(verdicts, "adverse")}',
        f'  Shared-house clusters: {_house_clusters(verdicts)}',
    ]
    if data['conditions']:
        lines.append(f'  Special conditions: {", ".join(data["conditions"])}')
    for graha, v in verdicts.items():
        lines.append(_format_graha_verdict_line(graha, v, sky_meta))
    return lines


def _format_verdicts(
    all_rashis: dict,
    positions: list[dict] | None = None,
) -> str:
    sky_meta = {p['graha']: p for p in (positions or [])}
    lines: list[str] = []
    for rasi, data in all_rashis.items():
        lines.extend(_format_rasi_verdicts(rasi, data, sky_meta))
    return '\n'.join(lines)


def _item_prose_text(item: dict) -> str:
    if 'overview' in item or 'dynamics' in item:
        return f"{item.get('overview', '').strip()}\n\n{item.get('dynamics', '').strip()}".strip()
    return item.get('text', '').strip()


def _item_guidance_fields(item: dict) -> list[str]:
    if 'lean_into' in item or 'mindful_of' in item:
        return [
            item.get('overview', ''),
            item.get('dynamics', ''),
            item.get('lean_into', ''),
            item.get('mindful_of', ''),
        ]
    return [item.get('text', ''), item.get('advice', '')]


def _verify_collection_shape(items: list[dict]) -> None:
    if len(items) != len(RASHI_NAMES):
        raise VerificationError(
            f'Expected exactly {len(RASHI_NAMES)} rasi entries, got {len(items)}'
        )
    returned_rashis = {item['rasi'] for item in items}
    if len(returned_rashis) != len(items):
        raise VerificationError('Duplicate rasi entries in LLM response')
    missing = set(RASHI_NAMES) - returned_rashis
    if missing:
        raise VerificationError(f'Missing rashis in LLM response: {missing}')


def _require_verified(condition: bool, message: str) -> None:
    if not condition:
        raise VerificationError(message)


def _has_synthesized_guidance(item: dict) -> bool:
    lean_into = bool(item.get('lean_into', '').strip())
    mindful_of = bool(item.get('mindful_of', '').strip())
    return lean_into and mindful_of


def _has_item_guidance(item: dict) -> bool:
    if item.get('advice', '').strip():
        return True
    return _has_synthesized_guidance(item)


def _verify_item_fields(item: dict, all_rashis: dict) -> tuple[str, dict, str]:
    rasi = item['rasi']
    _require_verified(rasi in all_rashis, f'Unknown rasi in response: {rasi!r}')
    prose = _item_prose_text(item)
    _require_verified(bool(prose), f'{rasi}: empty interpretation text')
    _require_verified(_has_item_guidance(item), f'{rasi}: empty advice')
    _require_verified(
        bool(item.get('transits_cited')),
        f'{rasi}: no engine-verifiable transit citations',
    )
    return rasi, all_rashis[rasi]['verdicts'], prose


def _verify_guidance(rasi: str, item: dict) -> None:
    for content in _item_guidance_fields(item):
        if any(pattern.search(content) for pattern in _UNSUPPORTED_GUIDANCE):
            raise VerificationError(
                f'{rasi}: unsupported precise or high-stakes guidance'
            )


def _graha_is_named(graha: str, text: str) -> bool:
    aliases = {graha.lower()}
    aliases.update(
        alias for alias, canonical in _GRAHA_ALIASES.items() if canonical == graha
    )
    return any(
        re.search(rf'\b{re.escape(label)}\b', text, re.IGNORECASE) for label in aliases
    )


def _verify_citation_match(
    rasi: str, graha: str, cited: dict, expected: dict
) -> None:
    _require_verified(
        expected['position'] == cited['position'],
        f'{rasi}/{graha}: position mismatch — '
        f'computed {expected["position"]}, cited {cited["position"]}',
    )
    cited_verdict = cited['verdict'].split()[0].rstrip(',')
    _require_verified(
        expected['verdict'] == cited_verdict,
        f'{rasi}/{graha}: verdict mismatch — '
        f'computed {expected["verdict"]!r}, cited {cited["verdict"]!r}',
    )


def _verify_citation(rasi: str, cited: dict, computed: dict, text: str) -> None:
    graha = _canonical_graha(cited['graha'])
    _require_verified(
        graha in computed,
        f'{rasi}: unknown graha {cited["graha"]!r} in transits_cited',
    )
    _verify_citation_match(rasi, graha, cited, computed[graha])
    _require_verified(
        _graha_is_named(graha, text),
        f'{rasi}: cited graha {cited["graha"]!r} is not named in text',
    )


def _verify(items: list[dict], all_rashis: dict) -> None:
    _verify_collection_shape(items)
    for item in items:
        rasi, computed, prose = _verify_item_fields(item, all_rashis)
        _verify_guidance(rasi, item)
        for cited in item['transits_cited']:
            _verify_citation(rasi, cited, computed, prose)


def _serialized_paragraphs(item: dict) -> tuple[list[str], str]:
    overview = item.get('overview', '').strip()
    dynamics = item.get('dynamics', '').strip()
    paragraphs = [p for p in (overview, dynamics) if p]
    text = '\n\n'.join(paragraphs) if paragraphs else item.get('text', '').strip()
    return paragraphs, text


def _serialize_rasi_item(item: dict) -> dict:
    paragraphs, text = _serialized_paragraphs(item)
    lean_into = item.get('lean_into', '').strip()
    mindful_of = item.get('mindful_of', '').strip()
    has_blocks = bool(lean_into or mindful_of)
    advice = f'{lean_into} {mindful_of}'.strip() if has_blocks else item.get('advice', '').strip()
    serialized = {
        'text': text,
        'advice': advice,
        'transits_cited': item['transits_cited'],
    }
    if paragraphs:
        serialized['paragraphs'] = paragraphs
    if has_blocks:
        serialized['guidance'] = {'lean_into': lean_into, 'mindful_of': mindful_of}
    return serialized


def _generate_with_fallback(
    user_prompt: str, all_rashis: dict
) -> tuple[str, list[dict]]:
    import requests  # lazy: only the network path needs the [llm] extra

    try:
        print(f'Generating with {PRIMARY_MODEL}')
        items = _generate_verified(
            PRIMARY_MODEL,
            user_prompt,
            all_rashis,
            require_synthesized_layout=True,
        )
        return PRIMARY_MODEL, items
    except requests.HTTPError as e:
        status = getattr(e.response, 'status_code', None)
        if status not in _FALLBACK_STATUSES:
            raise
        print(
            f'Primary model unavailable (HTTP {status}) — falling back to {FALLBACK_MODEL}'
        )
    except (requests.RequestException, ValueError, VerificationError) as e:
        print(
            f'Primary model failed ({type(e).__name__}: {e}) — falling back to {FALLBACK_MODEL}'
        )
    items = _generate_verified(
        FALLBACK_MODEL,
        user_prompt,
        all_rashis,
        require_synthesized_layout=True,
    )
    return FALLBACK_MODEL, items


def generate_rasi_phalalu(date_str: str, positions: list[dict]) -> dict:
    """Generate and verify LLM-written Rasi Phalalu for all 12 rashis."""
    sky = {p['graha']: p['rasi'] for p in positions}
    all_rashis = _compute_all_rashis(sky)

    sky_text = _format_sky(positions)
    verdicts_text = _format_verdicts(all_rashis, positions)

    user_prompt = (
        f'Today is {date_str}.\n\n'
        f"== Today's sky (sidereal, Lahiri ayanamsa) ==\n{sky_text}\n\n"
        f'== Pre-synthesized 9-graha gochara brief and exact house verdicts per rasi ==\n'
        f'{verdicts_text}\n\n'
        'Synthesize the two short scannable paragraphs (overview, dynamics) and '
        'practical daily guidance (lean_into, mindful_of) for all 12 rashis.'
    )

    model_used, items = _generate_with_fallback(user_prompt, all_rashis)

    return {
        'date': date_str,
        'model_used': model_used,
        'provenance': {
            'claim_id': LLM_PHALALU_PROVENANCE,
            'engine_verified': [
                'transits_cited.graha',
                'transits_cited.position',
                'transits_cited.verdict',
            ],
            'model_interpretation': [
                'paragraphs',
                'text',
                'guidance',
                'advice',
            ],
        },
        'rashis': {item['rasi']: _serialize_rasi_item(item) for item in items},
    }
