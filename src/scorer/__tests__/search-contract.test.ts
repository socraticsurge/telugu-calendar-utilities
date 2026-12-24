import { expect, it } from 'vitest';
import {
  browserSearchWindow,
  searchFingerprint,
  validateBrowserSearchRange,
} from '../search-contract';

it('preserves browser limits independently of the 14-day MCP request limit', () => {
  expect(browserSearchWindow('2026-01-01', '2026-12-31').nDays).toBe(60);
  expect(browserSearchWindow('2026-01-02', '2026-01-01').nDays).toBe(1);
  expect(browserSearchWindow('2026-03-07', '2026-03-09').nDays).toBe(3);
  expect(browserSearchWindow('2026-01-01', '2026-01-01').from.getHours()).toBe(0);
});

it('fingerprints all inputs used for stale-result detection without mutation', () => {
  const request = { activity: 'any', from: '2026-07-18', to: '2026-07-19',
    city: 'Hyderabad', system: 'drik', chandraMode: 'stars', people: [],
    roleId: null, borrowingPurpose: null };
  expect(searchFingerprint(request)).toBe(JSON.stringify(request));
  expect(searchFingerprint({ ...request, city: 'New York' })).not.toBe(searchFingerprint(request));
});

it('rejects empty, malformed, reversed, and >60-day search ranges cleanly', () => {
  expect(validateBrowserSearchRange('', '2026-12-24')).toEqual({
    ok: false,
    invalidField: 'from',
    message: 'Enter both From and To dates before searching.',
  });
  expect(validateBrowserSearchRange('2026-12-24', '')).toEqual({
    ok: false,
    invalidField: 'to',
    message: 'Enter both From and To dates before searching.',
  });
  expect(validateBrowserSearchRange('2026-02-30', '2026-03-01')).toEqual({
    ok: false,
    invalidField: 'from',
    message: 'Enter both From and To dates before searching.',
  });
  expect(validateBrowserSearchRange('2027-01-10', '2026-12-24')).toEqual({
    ok: false,
    invalidField: 'to',
    message: 'Choose a To date on or after the From date.',
  });
  expect(validateBrowserSearchRange('2026-01-01', '2026-03-15')).toEqual({
    ok: false,
    invalidField: 'to',
    message: 'Pick a range of 1 to 60 days.',
  });
  const valid = validateBrowserSearchRange('2026-12-24', '2027-01-06');
  expect(valid.ok).toBe(true);
  if (valid.ok) expect(valid.nDays).toBe(14);
});
