"""Regression tests for the LLM Rasi Phalalu verifier's graha-name
tolerance.

The 2026-07-20 daily run failed with:
    Verification failed: Mesha: unknown graha 'Sun' in transits_cited
The model had labelled Surya in English. That's a naming drift, not an
astronomy error, so _verify normalizes the label before the membership
check while still verifying position and verdict exactly.
"""
import copy

import pytest

from telugu_panchangam.panchangam_names import RASHI_NAMES
from telugu_panchangam.personal import llm_phalalu
from telugu_panchangam.personal.llm_phalalu import (
    LLM_PHALALU_PROVENANCE,
    VerificationError,
    _canonical_graha,
    _compute_all_rashis,
    _generate_verified,
    _verify,
)


def test_canonical_graha_maps_english_and_synonyms():
    assert _canonical_graha('Sun') == 'Surya'
    assert _canonical_graha('moon') == 'Chandra'
    assert _canonical_graha('MARS') == 'Kuja'
    assert _canonical_graha('Jupiter') == 'Guru'
    assert _canonical_graha('Saturn') == 'Shani'
    # Already-canonical names pass through.
    assert _canonical_graha('Surya') == 'Surya'
    assert _canonical_graha('Rahu') == 'Rahu'
    # Genuinely unknown names pass through unchanged (still caught by _verify).
    assert _canonical_graha('Nibiru') == 'Nibiru'


# A plausible sky: every graha placed in some rasi. Values need only be
# internally consistent for _compute_all_rashis to produce verdicts.
_SKY = {
    'Surya': 'Karka', 'Chandra': 'Simha', 'Kuja': 'Vrishabha',
    'Budha': 'Mithuna', 'Guru': 'Karka', 'Shukra': 'Simha',
    'Shani': 'Meena', 'Rahu': 'Kumbha', 'Ketu': 'Simha',
}


def _all_rashis():
    return _compute_all_rashis(_SKY)


def _base_items(all_rashis=None):
    """Minimal valid response with one engine-verifiable claim per rasi."""
    all_rashis = all_rashis or _all_rashis()
    items = []
    for rasi in RASHI_NAMES:
        surya = all_rashis[rasi]['verdicts']['Surya']
        items.append({
            'rasi': rasi,
            'text': 'Surya provides the principal transit theme.',
            'advice': 'Review the day calmly and keep expectations flexible.',
            'transits_cited': [{
                'graha': 'Surya',
                'position': surya['position'],
                'verdict': surya['verdict'],
            }],
        })
    return items


def test_verify_accepts_english_graha_label():
    all_rashis = _all_rashis()
    surya = all_rashis['Mesha']['verdicts']['Surya']
    items = _base_items(all_rashis)
    # Cite Surya under its English name, with the correct position/verdict.
    for it in items:
        if it['rasi'] == 'Mesha':
            it['transits_cited'] = [{
                'graha': 'Sun',
                'position': surya['position'],
                'verdict': surya['verdict'],
            }]
    _verify(items, all_rashis)  # must not raise


def test_verify_still_rejects_invented_graha():
    all_rashis = _all_rashis()
    items = _base_items(all_rashis)
    for it in items:
        if it['rasi'] == 'Mesha':
            it['transits_cited'] = [{'graha': 'Nibiru', 'position': 1, 'verdict': 'good'}]
    with pytest.raises(VerificationError, match="unknown graha 'Nibiru'"):
        _verify(items, all_rashis)


def test_verify_still_catches_position_mismatch_under_alias():
    all_rashis = _all_rashis()
    surya = all_rashis['Mesha']['verdicts']['Surya']
    wrong = (surya['position'] % 12) + 1
    items = _base_items(all_rashis)
    for it in items:
        if it['rasi'] == 'Mesha':
            it['transits_cited'] = [{
                'graha': 'Sun', 'position': wrong, 'verdict': surya['verdict'],
            }]
    with pytest.raises(VerificationError, match="position mismatch"):
        _verify(items, all_rashis)


def test_verify_rejects_duplicate_rasi_entries():
    all_rashis = _all_rashis()
    items = _base_items(all_rashis)
    items[-1] = dict(items[0])
    with pytest.raises(VerificationError, match='Duplicate rasi'):
        _verify(items, all_rashis)


def test_verify_rejects_empty_citation_laundering():
    all_rashis = _all_rashis()
    items = _base_items(all_rashis)
    items[0]['transits_cited'] = []
    with pytest.raises(VerificationError, match='no engine-verifiable transit'):
        _verify(items, all_rashis)


@pytest.mark.parametrize('value', [
    'Sign the contract before the afternoon.',
    'Postpone the decision for 48 hours.',
    'Seek medication based on this transit.',
    'Plan important work for the morning hours.',
    'Make a major investment while the transit is supportive.',
])
def test_verify_rejects_precise_or_high_stakes_guidance(value):
    all_rashis = _all_rashis()
    items = _base_items(all_rashis)
    items[0]['advice'] = value
    with pytest.raises(VerificationError, match='unsupported precise or high-stakes'):
        _verify(items, all_rashis)


def test_verify_requires_citations_to_be_named_in_the_prose():
    all_rashis = _all_rashis()
    items = _base_items(all_rashis)
    items[0]['text'] = 'A quiet and reflective day may unfold.'
    with pytest.raises(VerificationError, match='is not named in text'):
        _verify(items, all_rashis)


def test_generate_verified_regenerates_on_verification_drift(monkeypatch):
    """A single non-deterministic prose/citation slip must not fail the run:
    _generate_verified regenerates and accepts the next clean response.
    This is the 2026-07-22/23 failure mode (Rahu/Shani cited but not named)."""
    all_rashis = _all_rashis()
    good = _base_items(all_rashis)
    drifted = copy.deepcopy(good)
    # First response: Mesha's prose omits the cited graha's name — a drift.
    drifted[0]['text'] = 'A quiet and reflective day may unfold.'

    responses = iter([drifted, good])
    calls = []

    def fake_generate(model, user_prompt):
        calls.append(model)
        return next(responses)

    monkeypatch.setattr(llm_phalalu, '_generate', fake_generate)
    items = _generate_verified('primary', 'prompt', all_rashis)
    assert items is good
    assert len(calls) == 2  # regenerated exactly once


def test_generate_verified_raises_after_exhausting_retries(monkeypatch):
    """If every attempt drifts, the last VerificationError propagates so
    CI/cron still fails loudly rather than publishing an unverified column."""
    all_rashis = _all_rashis()
    drifted = _base_items(all_rashis)
    drifted[0]['text'] = 'A quiet and reflective day may unfold.'

    calls = []

    def fake_generate(model, user_prompt):
        calls.append(model)
        return copy.deepcopy(drifted)

    monkeypatch.setattr(llm_phalalu, '_generate', fake_generate)
    with pytest.raises(VerificationError, match='is not named in text'):
        _generate_verified('primary', 'prompt', all_rashis)
    assert len(calls) == llm_phalalu._VERIFY_RETRIES


def test_generate_verified_fails_explicitly_when_retry_budget_is_zero(monkeypatch):
    """A configuration error must not fall through to ``raise None``."""
    monkeypatch.setattr(llm_phalalu, '_VERIFY_RETRIES', 0)
    all_rashis = _all_rashis()

    with pytest.raises(RuntimeError, match='without attempting verification'):
        _generate_verified('primary', 'prompt', all_rashis)


def test_llm_interpretation_has_a_distinct_provenance_claim():
    assert LLM_PHALALU_PROVENANCE == 'daily_horoscope.llm_interpretation'
    assert llm_phalalu.PRIMARY_MODEL == 'gemini-helium'
    assert llm_phalalu.FALLBACK_MODEL == 'gemini-3.5-flash-lite'


def _install_requests_stub(monkeypatch):
    import sys
    import types

    class FakeRequestException(Exception):
        pass

    class FakeHTTPError(FakeRequestException):
        def __init__(self, msg, response=None):
            super().__init__(msg)
            self.response = response

    stub = types.SimpleNamespace(
        RequestException=FakeRequestException,
        HTTPError=FakeHTTPError,
        Response=types.SimpleNamespace,
    )
    monkeypatch.setitem(sys.modules, 'requests', stub)
    return stub


def test_extract_candidate_text_skips_thinking_parts():
    payload = {
        'candidates': [
            {
                'content': {
                    'parts': [
                        {'thought': True, 'text': 'internal reasoning'},
                        {'thought': True, 'text': '', 'thoughtSignature': 'sig'},
                        {'text': '[{"rasi": "Mesha"}]'},
                    ]
                }
            }
        ]
    }
    assert llm_phalalu._extract_candidate_text(payload) == '[{"rasi": "Mesha"}]'


def test_extract_candidate_text_rejects_missing_candidates():
    with pytest.raises(ValueError, match='No candidates returned'):
        llm_phalalu._extract_candidate_text({})


@pytest.mark.parametrize('status_code', [402, 429, 503])
def test_generate_rasi_phalalu_falls_back_on_billing_quota_or_transient_error(
    monkeypatch, status_code
):
    requests_stub = _install_requests_stub(monkeypatch)
    all_rashis = _all_rashis()
    valid_items = _base_items(all_rashis)
    models_called = []

    def fake_generate_verified(model, user_prompt, rashis):
        models_called.append(model)
        if model == llm_phalalu.PRIMARY_MODEL:
            resp = requests_stub.Response(status_code=status_code)
            raise requests_stub.HTTPError(f'{status_code} error', response=resp)
        return copy.deepcopy(valid_items)

    monkeypatch.setattr(llm_phalalu, '_generate_verified', fake_generate_verified)
    positions = [
        {'graha': graha, 'rasi': rasi, 'nakshatra': 'Ashwini', 'pada': 1}
        for graha, rasi in _SKY.items()
    ]
    result = llm_phalalu.generate_rasi_phalalu('2026-12-19', positions)

    assert models_called == [llm_phalalu.PRIMARY_MODEL, llm_phalalu.FALLBACK_MODEL]
    assert result['model_used'] == llm_phalalu.FALLBACK_MODEL


def test_generate_rasi_phalalu_falls_back_on_malformed_primary_response(monkeypatch):
    _install_requests_stub(monkeypatch)
    all_rashis = _all_rashis()
    valid_items = _base_items(all_rashis)
    models_called = []

    def fake_generate_verified(model, user_prompt, rashis):
        models_called.append(model)
        if model == llm_phalalu.PRIMARY_MODEL:
            raise ValueError("No JSON array found in model response: ''")
        return copy.deepcopy(valid_items)

    monkeypatch.setattr(llm_phalalu, '_generate_verified', fake_generate_verified)
    positions = [
        {'graha': graha, 'rasi': rasi, 'nakshatra': 'Ashwini', 'pada': 1}
        for graha, rasi in _SKY.items()
    ]
    result = llm_phalalu.generate_rasi_phalalu('2026-12-19', positions)

    assert models_called == [llm_phalalu.PRIMARY_MODEL, llm_phalalu.FALLBACK_MODEL]
    assert result['model_used'] == llm_phalalu.FALLBACK_MODEL


def test_generate_rasi_phalalu_reraises_bad_request_without_fallback(monkeypatch):
    requests_stub = _install_requests_stub(monkeypatch)

    def fake_generate_verified(model, user_prompt, rashis):
        resp = requests_stub.Response(status_code=400)
        raise requests_stub.HTTPError('400 bad request', response=resp)

    monkeypatch.setattr(llm_phalalu, '_generate_verified', fake_generate_verified)
    positions = [
        {'graha': graha, 'rasi': rasi, 'nakshatra': 'Ashwini', 'pada': 1}
        for graha, rasi in _SKY.items()
    ]
    with pytest.raises(requests_stub.HTTPError):
        llm_phalalu.generate_rasi_phalalu('2026-12-19', positions)
