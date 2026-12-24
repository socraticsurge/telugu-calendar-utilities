import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { lagnaDayFor, loadLagna, resetLagnaCacheForTests } from '../lib/lagna-loader';

beforeEach(() => {
  resetLagnaCacheForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('lagna-loader', () => {
  test('evicts failed requests instead of permanently caching null for a city', async () => {
    const validPayload = {
      start: '2026-12-24',
      days: [{ date: '2026-12-24', sunrise: '06:40', lagna0: 8, transitions: [], cycleEnd: 1440 }],
    };
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('local network down'))
      .mockRejectedValueOnce(new Error('remote network down'))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => validPayload });
    vi.stubGlobal('fetch', fetchMock);

    expect(await loadLagna('Hyderabad')).toBeNull();

    const recovered = await loadLagna('Hyderabad');
    expect(recovered).toEqual(validPayload);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Subsequent call hits the positive cache with zero extra network calls.
    expect(await loadLagna('Hyderabad')).toEqual(validPayload);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  test('resolves day entries by explicit date or offset from start', () => {
    const payload = {
      start: '2026-12-24',
      days: [
        { sunrise: '06:40', lagna0: 8, transitions: [], cycleEnd: 1440 },
        { date: '2026-12-25', sunrise: '06:41', lagna0: 8, transitions: [], cycleEnd: 1440 },
      ],
    };
    expect(lagnaDayFor(payload, '2026-12-25')?.sunrise).toBe('06:41');
    expect(lagnaDayFor(payload, '2026-12-24')?.sunrise).toBe('06:40');
    expect(lagnaDayFor(payload, '2026-12-20')).toBeNull();
    expect(lagnaDayFor(null, '2026-12-24')).toBeNull();
  });
});
