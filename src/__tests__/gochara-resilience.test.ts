// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createGuestProfileStore } from '../lib/guest-profile-store';

const GRAHAS = [
  'Surya', 'Chandra', 'Kuja', 'Budha', 'Guru', 'Shukra', 'Shani', 'Rahu', 'Ketu',
];
const RASIS = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrischika', 'Dhanu', 'Makara', 'Kumbha', 'Meena',
];

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = `
    <select id="go-view"></select>
    <div id="go-profile-state"></div>
    <div id="go-conditions"></div>
    <div id="go-chart"></div>
    <div id="go-note"></div>
    <div id="go-moves"></div>
    <div id="go-phalalu"></div>
    <div id="go-legend"></div>
  `;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

describe('Gochara resilience and storage hygiene', () => {
  test('treats non-OK HTTP responses or malformed payloads as unavailable and retries cleanly', async () => {
    const validSky = {
      start: '2026-12-24',
      grahas: GRAHAS,
      rasis: RASIS,
      days: [[8, 2, 3, 7, 3, 9, 11, 10, 4]],
      retro: [[false, false, true, false, true, false, false, true, true]],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Internal Server Error' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => validSky,
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
      });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() });

    const panelPath = '../panels/gochara';
    const panel = await import(/* @vite-ignore */ panelPath);

    await panel.loadGochara();
    expect(document.getElementById('go-chart')?.textContent)
      .toContain('Sky data unavailable');
    expect(panel.goHasData()).toBe(false);

    await panel.loadGochara();
    expect(panel.goHasData()).toBe(true);
    expect(document.getElementById('go-chart')?.textContent).toContain('Gochara');
  });

  test('does not rewrite selection storage on passive chart rerenders when the controller is active', async () => {
    const setItem = vi.fn();
    const storage = {
      getItem: vi.fn(() => '0'),
      setItem,
    };
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () => String(input) === 'gochara.json'
        ? {
          start: '2026-12-24',
          grahas: GRAHAS,
          rasis: RASIS,
          days: [[8, 2, 3, 7, 3, 9, 11, 10, 4]],
          retro: [[false, false, false, false, false, false, false, false, false]],
        }
        : { rashis: {} },
    })));

    const panelPath = '../panels/gochara';
    const panel = await import(/* @vite-ignore */ panelPath);
    const store = createGuestProfileStore({ getItem: () => null, setItem: () => {} });
    panel.initGocharaProfiles(store, {
      createProfile: () => {},
      editProfile: () => {},
      manageProfiles: () => {},
    });
    await panel.loadGochara();
    setItem.mockClear();

    panel.renderGochara();
    expect(setItem).not.toHaveBeenCalled();
  });
});
