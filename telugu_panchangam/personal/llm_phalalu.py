"""LLM-generated Rasi Phalalu for all 12 rashis in a single daily run.

Single-call approach: the model writes rich prose for all 12 rashis and
returns structured JSON in one shot. response_schema enforces the shape;
every cited transit is verified against computed gochara before the
result is accepted. The prose remains model interpretation and is labelled
as such in the output contract; it is not represented as engine-verified.

Uses the Gemini REST API directly (x-goog-api-key header), same pattern
as astro-unified-core. No google-genai SDK dependency.

Retry strategy:
  Each call is retried up to 3 times with exponential backoff on 429.
  If the primary model is exhausted after retries, the fallback model
  is used.

Raises VerificationError if the model cites a position or verdict that
does not match the engine output.
"""

import json
import os
import re
import time

from telugu_panchangam.gochara.rules import gochara_for, named_conditions
from telugu_panchangam.panchangam_names import RASHI_NAMES
from telugu_panchangam.personal.chandrabalam import chandra_position, chandra_verdict

_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
PRIMARY_MODEL = 'gemini-helium'
FALLBACK_MODEL = 'gemini-3.5-flash-lite'
TEMPERATURE = 0.4
_MAX_RETRIES = 3
_BASE_DELAY = 10.0
# Verification failures are usually non-deterministic prose/citation drift
# (the model cites a graha it forgot to name in the paragraph, or vice versa).
# A fresh generation almost always resolves it, so regenerate before giving up.
_VERIFY_RETRIES = 3

# The engine names grahas in Sanskrit; the model occasionally labels one
# in English (or a Sanskrit synonym) in transits_cited — e.g. "Sun" for
# "Surya". That's a naming drift, not an astronomy error, so verification
# normalizes the label before the membership check. Position and verdict
# are still verified exactly against the engine.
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
# directions from rasi-level transit facts. These checks are deliberately narrow
# and deterministic; they complement, rather than pretend to semantically prove,
# the prompt's grounding instruction.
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
    'You are a wise Jyotish astrologer writing a daily column for Telugu readers. '
    'Write ONLY in English — do not use Telugu script. '
    '\n\n'
    'For each of the 12 rashis, write ONE flowing paragraph of 10–14 sentences that reads like '
    "a real astrologer's column — practical, warm, personal. Follow this structure:\n"
    '1. Open with the overall tone of the day for this rasi.\n'
    '2. Walk through relevant life areas only when they follow from the supplied house placements. '
    'Describe reflective themes, not promised events or professional advice.\n'
    '3. Name the most significant transit causing this energy, described in plain human terms '
    "(e.g. 'Saturn moving through your twelfth house pulls your attention inward').\n"
    '4. If Sade Sati, Ashtama Shani, or vedha applies, mention its practical implication in one sentence.\n'
    '5. Offer low-stakes reflective guidance only. Never give medical, legal, investment or contract advice.\n'
    '6. Close with one grounded, encouraging sentence.\n'
    '\n'
    "Tone: warm, direct — address the reader as 'you'. Like advice from a knowledgeable elder. "
    'Never a mere list of verdicts. Each rasi must read distinctly from the others.\n'
    '\n'
    "In addition to the paragraph, write a single 'advice' sentence: the ONE most important "
    'low-stakes action or mindset for this rasi today. Do not invent intraday timing, guaranteed '
    'outcomes, waiting periods, or medical, legal, investment, negotiation or contract advice. '
    'This appears separately as a highlighted callout, so it must stand alone and be self-contained.\n'
    '\n'
    'You MUST ground every astrological statement in the data provided. Do not invent or change '
    "graha positions, precise event timing, promised outcomes, or facts about the reader's health, "
    'finances, family, relationships or work. Use possibility language and distinguish interpretation.\n'
    '\n'
    'Return your response as a JSON array — one object per rasi — with these fields:\n'
    "  'rasi': the rasi name\n"
    "  'text': your paragraph (the full astrologer column text)\n"
    "  'advice': one concrete, self-contained sentence — the single most useful thing to do or avoid today\n"
    "  'transits_cited': array of grahas you discussed, each with 'graha', 'position' (house 1–12), "
    "and 'verdict' (exactly one of: favourable, blocked, adverse — copied from the input data)\n"
    '\n'
    "CRITICAL: 'transits_cited' and the paragraph must agree. Every graha you list in "
    "'transits_cited' MUST be named explicitly by name in that rasi's 'text' (its Sanskrit or "
    "common English name, e.g. 'Shani' or 'Saturn'). Do not cite a graha you did not name in "
    'the prose, and do not name a graha in the prose without citing it.'
)

_SCHEMA = {
    'type': 'array',
    'items': {
        'type': 'object',
        'properties': {
            'rasi': {'type': 'string'},
            'text': {'type': 'string'},
            'advice': {'type': 'string'},
            'transits_cited': {
                'type': 'array',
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
        'required': ['rasi', 'text', 'advice', 'transits_cited'],
    },
}


class VerificationError(Exception):
    pass


def _extract_candidate_text(payload: dict) -> str:
    """Join non-thought text parts from the first Gemini candidate."""
    candidates = payload.get('candidates') or []
    if not candidates:
        raise ValueError(f'No candidates returned by Gemini API: {payload!r}')
    parts = (candidates[0].get('content') or {}).get('parts') or []
    return ''.join(
        part['text']
        for part in parts
        if isinstance(part, dict)
        and not part.get('thought')
        and isinstance(part.get('text'), str)
    )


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
        timeout=120,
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


def _generate(model: str, user_prompt: str) -> list[dict]:
    body = {
        'systemInstruction': {'parts': [{'text': _SYSTEM}]},
        'contents': [{'role': 'user', 'parts': [{'text': user_prompt}]}],
        'generationConfig': {
            'temperature': TEMPERATURE,
            'maxOutputTokens': 16384,
            'responseMimeType': 'application/json',
            'responseSchema': _SCHEMA,
        },
    }
    text = _call_with_retry(model, body)
    start = text.find('[')
    end = text.rfind(']')
    if start == -1 or end == -1:
        raise ValueError(f'No JSON array found in model response: {text[:200]!r}')
    return json.loads(text[start : end + 1])


def _generate_verified(model: str, user_prompt: str, all_rashis: dict) -> list[dict]:
    """Generate and verify, regenerating on VerificationError.

    Verification drift (a graha cited but not named in the prose, or a
    stray citation) is non-deterministic, so a fresh generation from the
    same model usually passes. HTTP errors are NOT caught here — they
    propagate so the caller can fall back to the secondary model.
    """
    last_err = None
    for attempt in range(_VERIFY_RETRIES):
        items = _generate(model, user_prompt)
        try:
            _verify(items, all_rashis)
            return items
        except VerificationError as e:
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


def _format_verdicts(all_rashis: dict) -> str:
    lines = []
    for rasi, data in all_rashis.items():
        lines.append(f'\n{rasi}:')
        lines.append(f'  Moon: house {data["moon_house"]} ({data["moon_verdict"]})')
        if data['conditions']:
            lines.append(f'  Special conditions: {", ".join(data["conditions"])}')
        for graha, v in data['verdicts'].items():
            vedha = f' [vedha by {v["vedha_by"]}]' if v['vedha_by'] else ''
            lines.append(f'  {graha}: house {v["position"]} → {v["verdict"]}{vedha}')
    return '\n'.join(lines)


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


def _verify_item_fields(item: dict, all_rashis: dict) -> tuple[str, dict]:
    rasi = item['rasi']
    if rasi not in all_rashis:
        raise VerificationError(f'Unknown rasi in response: {rasi!r}')
    if not item.get('text', '').strip():
        raise VerificationError(f'{rasi}: empty interpretation text')
    if not item.get('advice', '').strip():
        raise VerificationError(f'{rasi}: empty advice')
    if not item.get('transits_cited'):
        raise VerificationError(f'{rasi}: no engine-verifiable transit citations')
    return rasi, all_rashis[rasi]['verdicts']


def _verify_guidance(rasi: str, item: dict) -> None:
    for field in ('text', 'advice'):
        if any(pattern.search(item[field]) for pattern in _UNSUPPORTED_GUIDANCE):
            raise VerificationError(
                f'{rasi}: unsupported precise or high-stakes guidance in {field}'
            )


def _graha_is_named(graha: str, text: str) -> bool:
    aliases = {graha.lower()}
    aliases.update(
        alias for alias, canonical in _GRAHA_ALIASES.items() if canonical == graha
    )
    return any(
        re.search(rf'\b{re.escape(label)}\b', text, re.IGNORECASE) for label in aliases
    )


def _verify_citation(rasi: str, cited: dict, computed: dict, text: str) -> None:
    graha = _canonical_graha(cited['graha'])
    if graha not in computed:
        raise VerificationError(
            f'{rasi}: unknown graha {cited["graha"]!r} in transits_cited'
        )
    expected = computed[graha]
    if expected['position'] != cited['position']:
        raise VerificationError(
            f'{rasi}/{graha}: position mismatch — '
            f'computed {expected["position"]}, cited {cited["position"]}'
        )
    cited_verdict = cited['verdict'].split()[0].rstrip(',')
    if expected['verdict'] != cited_verdict:
        raise VerificationError(
            f'{rasi}/{graha}: verdict mismatch — '
            f'computed {expected["verdict"]!r}, cited {cited["verdict"]!r}'
        )
    if not _graha_is_named(graha, text):
        raise VerificationError(
            f'{rasi}: cited graha {cited["graha"]!r} is not named in text'
        )


def _verify(items: list[dict], all_rashis: dict) -> None:
    _verify_collection_shape(items)
    for item in items:
        rasi, computed = _verify_item_fields(item, all_rashis)
        _verify_guidance(rasi, item)
        for cited in item['transits_cited']:
            _verify_citation(rasi, cited, computed, item['text'])


def generate_rasi_phalalu(date_str: str, positions: list[dict]) -> dict:
    """Generate and verify LLM-written Rasi Phalalu for all 12 rashis.

    Parameters
    ----------
    date_str : str
        ISO date string (e.g. '2026-06-19').
    positions : list[dict]
        Output of graha_positions() — nine graha dicts with rasi, nakshatra, etc.

    Returns
    -------
    dict
        {'date': str, 'model_used': str, 'rashis': {rasi: {'text': str, 'transits_cited': [...]}}}

    Raises
    ------
    VerificationError
        If any cited transit position or verdict doesn't match the engine output.
    """
    import requests  # lazy: only the network path needs the [llm] extra

    sky = {p['graha']: p['rasi'] for p in positions}
    all_rashis = _compute_all_rashis(sky)

    sky_text = _format_sky(positions)
    verdicts_text = _format_verdicts(all_rashis)

    user_prompt = (
        f'Today is {date_str}.\n\n'
        f"== Today's sky (sidereal, Lahiri ayanamsa) ==\n{sky_text}\n\n"
        f'== Computed gochara house positions and verdicts for each rasi ==\n'
        f'{verdicts_text}\n\n'
        'Write the daily Rasi Phalalu column for all 12 rashis.'
    )

    model_used = PRIMARY_MODEL
    try:
        print(f'Generating with {PRIMARY_MODEL}')
        items = _generate_verified(PRIMARY_MODEL, user_prompt, all_rashis)
    except requests.HTTPError as e:
        status = getattr(e.response, 'status_code', None)
        if status not in _FALLBACK_STATUSES:
            raise
        print(
            f'Primary model unavailable (HTTP {status}) — falling back to {FALLBACK_MODEL}'
        )
        model_used = FALLBACK_MODEL
        items = _generate_verified(FALLBACK_MODEL, user_prompt, all_rashis)
    except (requests.RequestException, ValueError) as e:
        print(
            f'Primary model failed ({type(e).__name__}: {e}) — falling back to {FALLBACK_MODEL}'
        )
        model_used = FALLBACK_MODEL
        items = _generate_verified(FALLBACK_MODEL, user_prompt, all_rashis)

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
            'model_interpretation': ['text', 'advice'],
        },
        'rashis': {
            item['rasi']: {
                'text': item['text'],
                'advice': item.get('advice', ''),
                'transits_cited': item['transits_cited'],
            }
            for item in items
        },
    }
