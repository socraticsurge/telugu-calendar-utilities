import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import reference from '../../tests/fixtures/birth_profile_reference.json';
import gold from '../../tests/fixtures/election_chart_gold_gateway_oracle.json';
import { degreeInRasi } from '../lib/browser-chart/chart';
import { calculationTransport } from '../lib/calculation-transport';
import { deriveBirthProfile, searchBirthPlaces } from '../lib/birth-profile-api';
import { deriveElectionCharts } from '../lib/election-chart-api';
import live from './fixtures/live-gateway-charts.json';

const ROOT = resolve(import.meta.dirname, '../..');
const publicPage = { activationFlag: 'true', locationLike: { hostname: 'astrochaganti.com' } };

/** Serve this site's own files and fail on any other request. */
function siteFiles() {
  return vi.fn<typeof fetch>(async input => {
    const url = String(input);
    if (!url.startsWith('/')) throw new Error(`Unexpected request to ${url}`);
    return new Response(await readFile(resolve(ROOT, `.${url.split('?')[0]}`)));
  });
}

beforeEach(() => { vi.stubGlobal('fetch', siteFiles()); });
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

interface ServiceBirth {
  nakshatra: string; pada: number; janma_rashi: string; lagna: string; lagna_degree: number;
  planets: object[];
}

async function expectBirth(
  input: { date_of_birth: string; time_of_birth: string; latitude: number; longitude: number; timezone: string },
  expected: ServiceBirth,
): Promise<void> {
  const result = await deriveBirthProfile({
    dateOfBirth: input.date_of_birth,
    timeOfBirth: input.time_of_birth,
    latitude: input.latitude,
    longitude: input.longitude,
    timezone: input.timezone,
  }, publicPage);
  expect(result).toMatchObject({
    nakshatra: expected.nakshatra,
    pada: expected.pada,
    janmaRashi: expected.janma_rashi,
    lagna: expected.lagna,
    lagnaDegree: expected.lagna_degree,
    planets: expected.planets,
    engine: { name: 'DashaFlow', ayanamsha: 'Lahiri', ephemeris: 'moshier' },
  });
}

describe('charts calculated in the browser match the service', () => {
  test.each(live.births)('live birth chart $input.date_of_birth $input.timezone', async ({ input, data }) => {
    await expectBirth(input, data);
  });

  test.each(reference.cases)('reference birth chart $id', async ({ input, expected }) => {
    await expectBirth(input, expected);
  });

  test.each(live.elections)('live Muhurtam charts $location.timezone', async ({ location, charts }) => {
    const instants = charts.map(({ instant }) => instant);
    const result = await deriveElectionCharts({ location, instants }, publicPage);
    expect(result.charts).toEqual(charts);
  });

  test.each(gold.cases)('recorded Muhurtam chart $id', async ({ location, chart }) => {
    const result = await deriveElectionCharts({ location, instants: [chart.instant] }, publicPage);
    expect(result.charts).toEqual([chart]);
  });
});

const HYDERABAD = { latitude: 17.38405, longitude: 78.45636, timezone: 'UTC' };
const WASHINGTON = { latitude: 38.89511, longitude: -77.03637, timezone: 'UTC' };
const SYDNEY = { latitude: -33.86785, longitude: 151.20732, timezone: 'UTC' };

async function lagnaAt(location: typeof HYDERABAD, instant: string) {
  const { charts: [{ lagna }] } = await deriveElectionCharts({ location, instants: [instant] }, publicPage);
  return lagna;
}

// Values from the dated pages linked in docs/reference/54-muhurtam-election-chart-screening.md.
// Lagna may differ by 0.30 degrees, the tolerance set when the service was verified.
test.each([
  { city: 'Hyderabad', location: HYDERABAD, instant: '2026-08-27T08:18:00.000Z', rashi: 'Vrischika', degree: 27 + 32 / 60 },
  { city: 'Hyderabad', location: HYDERABAD, instant: '2026-08-27T22:09:00.000Z', rashi: 'Karka', degree: 7 + 5 / 60 },
  { city: 'Washington, D.C.', location: WASHINGTON, instant: '2026-07-14T07:30:00.000Z', rashi: 'Vrishabha', degree: 24 + 10 / 60 },
])('$city Lagna at $instant agrees with Drik Panchang', async ({ location, instant, rashi, degree }) => {
  const lagna = await lagnaAt(location, instant);
  expect(lagna.rashi).toBe(rashi);
  expect(Math.abs(lagna.degree - degree)).toBeLessThanOrEqual(0.3);
});

// Drik Panchang shows the next sign at these minutes; screening guards such boundaries.
test.each([
  { city: 'Hyderabad', location: HYDERABAD, instant: '2026-01-15T04:49:00.000Z', rashi: 'Kumbha', degree: 29.98 },
  { city: 'Sydney', location: SYDNEY, instant: '2026-05-28T04:35:00.000Z', rashi: 'Kanya', degree: 29.48 },
])('$city Lagna at $instant keeps the known boundary difference', async ({ location, instant, rashi, degree }) => {
  const lagna = await lagnaAt(location, instant);
  expect(lagna.rashi).toBe(rashi);
  expect(lagna.degree).toBeCloseTo(degree, 1);
});

test('a degree that rounds to 30 stays inside its sign', () => {
  expect(degreeInRasi(59.9999)).toBeLessThan(30);
  expect(degreeInRasi(59.9999)).toBeCloseTo(30, 9);
  expect(degreeInRasi(30)).toBe(0);
});

describe('place search', () => {
  const firstLabel = async (query: string) =>
    (await searchBirthPlaces(query, publicPage)).results[0]?.label;

  test.each([
    ['Vijayawada', 'Vijayawada, '],
    ['vizag', 'Visakhapatnam, '],
    ['Bezawada', 'Vijayawada, '],
    ['Rajahmundry', 'Rajamahendravaram, '],
    ['Hyderabad', 'Hyderabad, '],
    ['Hyderabad, Pakistan', 'Hyderabad, Sindh, Pakistan'],
    ['Guntur Andhra Pradesh', 'Guntur, '],
    ['Annavaram, Kakinada', 'Annavaram, '],
    ['New York', 'New York City, New York, United States'],
    ['São Paulo', 'Sao Paulo, Sao Paulo, Brazil'],
  ])('%s finds %s', async (query, expected) => {
    expect(await firstLabel(query)).toContain(expected);
  });

  test('returns coordinates, a time zone and the GeoNames credit', async () => {
    const { results, attributions } = await searchBirthPlaces('Vijayawada', publicPage);
    expect(results[0]).toMatchObject({ latitude: 16.507, longitude: 80.647, timezone: 'Asia/Kolkata' });
    expect(results.length).toBeLessThanOrEqual(5);
    expect(attributions).toEqual([{ label: 'GeoNames, CC BY 4.0', url: 'https://www.geonames.org/' }]);
  });

  test.each(['zzzzqq', ', ,', 'తెలుగు'])('%j finds nothing', async query => {
    expect((await searchBirthPlaces(query, publicPage)).results).toEqual([]);
  });
});

describe('transport', () => {
  test('public pages calculate locally and loopback pages keep the gateway', () => {
    expect(calculationTransport({ hostname: 'localhost' })).toBe(globalThis.fetch);
    expect(calculationTransport({ hostname: 'astrochaganti.com' })).not.toBe(globalThis.fetch);
  });

  test('a failed download is reported and the next attempt retries it', async () => {
    vi.resetModules();
    const api = await import('../lib/birth-profile-api');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 404 })));
    await expect(api.searchBirthPlaces('Guntur', publicPage)).rejects.toMatchObject({ code: 'network' });
    vi.stubGlobal('fetch', siteFiles());
    expect((await api.searchBirthPlaces('Guntur', publicPage)).results).not.toHaveLength(0);
  });

  test('a stalled download ends at the deadline', async () => {
    vi.resetModules();
    const api = await import('../lib/birth-profile-api');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(() => new Promise(() => undefined)));
    await expect(api.searchBirthPlaces('Guntur', { ...publicPage, timeoutMs: 5 }))
      .rejects.toMatchObject({ code: 'timeout' });
  });
});
