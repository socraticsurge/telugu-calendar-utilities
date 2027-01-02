"""Browser smoke cases for public pages; no automatic test collection."""

from __future__ import annotations

import mimetypes
from urllib.parse import unquote, urlsplit

from tests.browser_smoke.accessibility import _assert_no_horizontal_overflow
from tests.browser_smoke.chart_gateway import _install_muhurta_routes
from tests.browser_smoke.constants import DIST_DIR, MUHURTA_FIXTURE_DATE
from tests.browser_smoke.profile_support import _capture_console, _wait_for_profile_app

PUBLIC_SITE = 'https://panchangam.astrochaganti.com'


def _serve_public_site(page):
    """Serve dist/ at the public address and record every request."""
    requests = []

    def serve(route):
        url = urlsplit(route.request.url)
        requests.append(route.request)
        if f'{url.scheme}://{url.netloc}' != PUBLIC_SITE:
            route.abort('failed')
            return
        path = DIST_DIR / (unquote(url.path).lstrip('/') or 'index.html')
        if not path.is_file():
            route.fulfill(status=404, body='')
            return
        content_type = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        route.fulfill(status=200, content_type=content_type, body=path.read_bytes())

    page.route('**/*', serve)
    return requests


def _assert_only_static_site_requests(requests):
    for request in requests:
        assert request.url.startswith(f'{PUBLIC_SITE}/'), request.url
        assert request.method == 'GET', (request.method, request.url)
        assert request.post_data is None, request.url


def test_public_page_calculates_a_birth_chart_without_a_server(vite_build, browser):
    """A phone-sized public page finds a place and calculates inside the page."""
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
    captured = _capture_console(page)
    requests = _serve_public_site(page)
    try:
        page.goto(PUBLIC_SITE, wait_until='domcontentloaded', timeout=15000)
        _wait_for_profile_app(page)
        page.evaluate("window.switchTool('profiles')")
        panel = page.locator('#card-profiles')
        panel.get_by_role('button', name='Create profile', exact=True).click()
        page.fill('#profile-birth-date', '1990-04-15')
        page.fill('#profile-birth-time', '14:30')
        page.fill('#profile-birth-place', 'Hyderabad')
        panel.get_by_role('button', name='Find place', exact=True).click()
        panel.get_by_role('button', name='Hyderabad, Telangana, India').click()
        assert panel.get_by_role('link', name='GeoNames, CC BY 4.0').is_visible()
        panel.get_by_role('button', name='Calculate details', exact=True).click()
        page.locator('#profile-review-title').wait_for(state='visible', timeout=15000)

        review = panel.locator('.profiles-birth-review-host').inner_text()
        for fact in ('Jyeshtha', 'Vrischika', 'Simha'):
            assert fact in review
        _assert_no_horizontal_overflow(page, '390px in-page calculation')
        _assert_only_static_site_requests(requests)
    finally:
        page.close()
    assert not [message for kind, message in captured if kind == 'pageerror']


def test_public_page_screens_muhurtam_charts_without_a_server(vite_build, browser):
    """A public Muhurtam search screens real charts inside the page."""
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
    captured = _capture_console(page)
    requests = _serve_public_site(page)
    gateway_calls = _install_muhurta_routes(page, PUBLIC_SITE, 'positive')
    try:
        page.goto(f'{PUBLIC_SITE}/#tarabalam', wait_until='domcontentloaded', timeout=15000)
        _wait_for_profile_app(page)
        page.select_option('#mu-activity', 'purchase')
        page.fill('#tb-from', MUHURTA_FIXTURE_DATE)
        page.fill('#tb-to', MUHURTA_FIXTURE_DATE)
        page.get_by_role('button', name='Show Slots', exact=True).click()
        status = page.locator('#mu-result .mu-chart-status')
        status.wait_for(state='visible', timeout=20000)
        assert 'mu-chart-status--screened' in status.get_attribute('class')
        assert 'swisseph-wasm' in page.locator('#mu-result').text_content()
        assert gateway_calls == []
        _assert_only_static_site_requests(requests)
    finally:
        page.close()
    assert not [message for kind, message in captured if kind == 'pageerror']
