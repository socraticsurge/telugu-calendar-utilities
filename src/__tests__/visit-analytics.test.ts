// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  createVisitAnalytics, gcEvent, initAnalyticsNotice, setVisitAnalytics,
} from '../lib/analytics';

const ID = 'G-TEST';
const page = window as unknown as { dataLayer?: unknown[][] } & Record<string, unknown>;
const googleScripts = () => document.querySelectorAll('script[src*="googletagmanager"]').length;
const sent = () => (page.dataLayer ?? [])
  .filter(([kind]) => kind === 'event').map(([, name, params]) => (
    name === 'page_view' ? `view:${(params as { page_title: string }).page_title}` : name));

beforeEach(() => {
  localStorage.clear();
  document.head.replaceChildren();
  document.body.innerHTML = '<div id="settings" hidden><button>Change</button></div>';
  page.dataLayer = [];
  page.gtag = (...args: unknown[]) => page.dataLayer!.push(args);
});
afterEach(() => setVisitAnalytics(null));

function start(tool = 'today') {
  const visits = createVisitAnalytics(ID, localStorage, tool);
  setVisitAnalytics(visits);
  const settings = document.getElementById('settings')!;
  initAnalyticsNotice(visits, settings);
  const notice = document.querySelector<HTMLElement>('.analytics-notice')!;
  const [allow, decline] = notice.querySelectorAll('button');
  return { allow, decline, notice, settings };
}

test('loads nothing from Google before an answer or after a refusal', () => {
  const { decline, notice } = start();
  gcEvent('tab-gochara');
  expect([googleScripts(), sent()]).toEqual([0, []]);
  decline.click();
  gcEvent('share-today');
  expect([googleScripts(), sent(), notice.hidden]).toEqual([0, [], true]);
});

test('counts fixed page and event names once allowed', () => {
  const { allow } = start();
  allow.click();
  gcEvent('tab-gochara');
  gcEvent('share-phalalu');
  expect(googleScripts()).toBe(1);
  expect(sent()).toEqual(['view:today', 'view:gochara', 'share_phalalu']);
});

test('sends nothing and switches Google off while Profiles is open', () => {
  localStorage.setItem('pc-analytics-choice', 'allowed');
  start('profiles');
  gcEvent('consult-click');
  expect([googleScripts(), sent(), page[`ga-disable-${ID}`]]).toEqual([0, [], true]);
  gcEvent('tab-today');
  expect([sent(), page[`ga-disable-${ID}`]]).toEqual([['view:today'], false]);
  gcEvent('tab-profiles');
  expect([sent(), page[`ga-disable-${ID}`]]).toEqual([['view:today'], true]);
});

test('withdrawing the choice stops counting and removes the cookies', () => {
  localStorage.setItem('pc-analytics-choice', 'allowed');
  document.cookie = '_ga=1; Path=/';
  const { decline, notice, settings } = start();
  expect([notice.hidden, settings.hidden]).toEqual([true, false]);
  settings.querySelector('button')!.click();
  expect(notice.hidden).toBe(false);
  decline.click();
  gcEvent('tab-gochara');
  expect([sent(), document.cookie]).toEqual([['view:today'], '']);
});

test('still works for the visit when storage is blocked', () => {
  const blocked = () => { throw new Error('blocked'); };
  const visits = createVisitAnalytics(ID, { getItem: blocked, setItem: blocked }, 'today');
  expect(visits.choice()).toBeNull();
  visits.choose('allowed');
  expect(visits.choice()).toBe('allowed');
});

test('limits the tag globally and never sends the address or the referring page', () => {
  Object.defineProperty(document, 'referrer', {
    configurable: true, value: 'https://example.org/private?text=secret',
  });
  history.replaceState(null, '', '/?q=secret#gochara');
  localStorage.setItem('pc-analytics-choice', 'allowed');
  start('gochara');
  gcEvent('tab-about');
  gcEvent('consult-click');
  const [first] = page.dataLayer!;
  expect(first).toEqual(['set', {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: `${location.origin}/gochara`,
    page_title: 'gochara',
    page_referrer: 'https://example.org',
  }]);
  expect(page.dataLayer!.at(-1)).toEqual(['event', 'consult_click', {
    page_location: `${location.origin}/about`, page_title: 'about',
  }]);
  expect(JSON.stringify(page.dataLayer)).not.toContain('secret');
});
