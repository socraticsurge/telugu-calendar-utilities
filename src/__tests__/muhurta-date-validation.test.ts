// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const harness = vi.hoisted(() => ({
  loadFeed: vi.fn(),
  loadLagna: vi.fn(),
}));

vi.mock('../lib/calendar-loader', () => ({
  loadCalendarFeed: harness.loadFeed,
}));

vi.mock('../lib/lagna-loader', () => ({
  loadLagna: harness.loadLagna,
  lagnaDayFor: () => null,
}));

let findMuhurta: () => Promise<void>;
let initTarabalamPanel: (todayIso: string) => void;

beforeAll(async () => {
  const panelPath = '../panels/tarabalam';
  const panel = await import(/* @vite-ignore */ panelPath);
  findMuhurta = panel.findMuhurta;
  initTarabalamPanel = panel.initTarabalamPanel;
});

beforeEach(() => {
  document.body.innerHTML = `
    <select id="tp-city"><option value="Hyderabad" selected>Hyderabad</option></select>
    <input type="date" id="tb-from">
    <input type="date" id="tb-to">
    <select id="tb-mode"><option value="stars" selected>Stars</option></select>
    <select id="mu-activity"><option value="any" selected>Any</option></select>
    <div id="tb-profiles"></div>
    <p id="mu-context"></p>
    <output id="mu-result-announcement"></output>
    <div id="mu-result" aria-busy="false"></div>
  `;
  harness.loadFeed.mockReset();
  harness.loadLagna.mockReset();
  initTarabalamPanel('2026-12-24');
});

describe('Muhurtam date range validation', () => {
  test('blocks empty dates, clears malformed context text, and focuses the missing input', async () => {
    const fromInput = document.getElementById('tb-from') as HTMLInputElement;
    const toInput = document.getElementById('tb-to') as HTMLInputElement;
    document.getElementById('mu-context')!.textContent = 'previous search';
    fromInput.value = '';
    toInput.value = '';

    await findMuhurta();

    expect(harness.loadFeed).not.toHaveBeenCalled();
    expect(document.getElementById('mu-context')?.textContent).toBe('');
    expect(document.getElementById('mu-result')?.textContent)
      .toContain('Enter both From and To dates before searching.');
    expect(document.getElementById('mu-result-announcement')?.getAttribute('role')).toBe('alert');
    expect(fromInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(fromInput);
  });

  test('blocks reversed date ranges without fetching or returning slots for From alone', async () => {
    const fromInput = document.getElementById('tb-from') as HTMLInputElement;
    const toInput = document.getElementById('tb-to') as HTMLInputElement;
    fromInput.value = '2027-01-10';
    toInput.value = '2026-12-24';

    await findMuhurta();

    expect(harness.loadFeed).not.toHaveBeenCalled();
    expect(document.getElementById('mu-context')?.textContent).toBe('');
    expect(document.getElementById('mu-result')?.textContent)
      .toContain('Choose a To date on or after the From date.');
    expect(toInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(toInput);

    toInput.value = '2027-01-12';
    toInput.dispatchEvent(new Event('change', { bubbles: true }));
    expect(toInput.getAttribute('aria-invalid')).toBeNull();
  });

  test('blocks ranges longer than 60 days consistently with Tarabalam', async () => {
    const fromInput = document.getElementById('tb-from') as HTMLInputElement;
    const toInput = document.getElementById('tb-to') as HTMLInputElement;
    fromInput.value = '2026-12-24';
    toInput.value = '2027-04-01';

    await findMuhurta();

    expect(harness.loadFeed).not.toHaveBeenCalled();
    expect(document.getElementById('mu-result')?.textContent)
      .toContain('Pick a range of 1 to 60 days.');
    expect(toInput.getAttribute('aria-invalid')).toBe('true');
  });
});
