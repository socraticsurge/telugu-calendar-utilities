// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const harness = vi.hoisted(() => ({
  selection: { city: 'Hyderabad', system: 'drik', timeFmt: '12' },
  loadFeed: vi.fn(),
  loadLagna: vi.fn(),
}));

vi.mock('../selection-store', () => ({
  getSelection: () => harness.selection,
}));

vi.mock('../lib/calendar-loader', () => ({
  loadCalendarFeed: harness.loadFeed,
}));

vi.mock('../lib/lagna-loader', () => ({
  loadLagna: harness.loadLagna,
  lagnaDayFor: () => null,
}));

let initTodayPanel: (todayIso: string) => void;
let loadPreview: () => Promise<void>;
let openFestivalDate: (isoDate: string) => void;

beforeAll(async () => {
  const panelPath = '../panels/today';
  const module = await import(/* @vite-ignore */ panelPath);
  initTodayPanel = module.initTodayPanel;
  loadPreview = module.loadPreview;
  openFestivalDate = module.openFestivalDate;
});

function sampleFeed() {
  return new Map([
    ['20260829', {
      summary: '🪔 Day One — Shukla Panchami',
      description: 'Parabhava Nama Samvatsara · Shravana Maasam · Shukla Paksham · Shanivaram\nTithi: Shukla Panchami 06:00–18:00',
    }],
    ['20260830', {
      summary: 'Day Two',
      description: 'Parabhava Nama Samvatsara · Shravana Maasam · Shukla Paksham · Ravivaram\nTithi: Shukla Shashthi 06:00–18:00',
    }],
    ['20260831', {
      summary: '⚡ Day Three',
      description: 'Parabhava Nama Samvatsara · Shravana Maasam · Shukla Paksham · Somavaram\nTithi: Shukla Saptami 06:00–18:00',
    }],
  ]);
}

function datePickerInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input.tp-date-input');
  if (!input) throw new Error('Expected Today date picker input');
  return input;
}

function selectDateOnPicker(isoDate: string): void {
  const input = datePickerInput();
  input.value = isoDate;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function todayResultElement(): HTMLElement {
  const result = document.getElementById('tp-result');
  if (!result) throw new Error('Expected #tp-result container');
  return result;
}

beforeEach(() => {
  document.body.innerHTML = `
    <select id="tp-city"><option selected>Hyderabad</option></select>
    <select id="tp-system"><option selected>Drik</option></select>
    <div id="tp-result" aria-busy="false"></div>
    <div id="upcoming-result"></div>
  `;
  harness.selection.city = 'Hyderabad';
  harness.selection.system = 'drik';
  harness.selection.timeFmt = '12';
  harness.loadFeed.mockReset();
  harness.loadLagna.mockReset();
  harness.loadFeed.mockResolvedValue(sampleFeed());
  harness.loadLagna.mockResolvedValue(null);
  initTodayPanel('2026-08-29');
});

describe('Today panel calendar date picker', () => {
  test('exposes an associated label, current value, and feed min/max bounds', async () => {
    await loadPreview();

    const input = datePickerInput();
    const label = document.querySelector<HTMLLabelElement>('label[for="tp-date-input"]');
    expect(label).not.toBeNull();
    expect(label!.textContent).toBe('Change date');
    expect(input.id).toBe('tp-date-input');
    expect(input.value).toBe('2026-08-29');
    expect(input.min).toBe('2026-08-29');
    expect(input.max).toBe('2026-08-31');
  });

  test('supports repeated consecutive date selections in place without refetching', async () => {
    await loadPreview();
    expect(harness.loadFeed).toHaveBeenCalledTimes(1);

    for (const [iso, expectedTithi] of [
      ['2026-08-30', 'Shukla Shashthi'],
      ['2026-08-31', 'Shukla Saptami'],
      ['2026-08-29', 'Shukla Panchami'],
    ]) {
      selectDateOnPicker(iso);
      const result = todayResultElement();
      expect(result.textContent).toContain(expectedTithi);
      expect(datePickerInput().value).toBe(iso);
      expect(result.getAttribute('aria-busy')).toBe('false');
    }

    openFestivalDate('2026-08-31');
    expect(datePickerInput().value).toBe('2026-08-31');
    expect(todayResultElement().textContent).toContain('Shukla Saptami');
    expect(harness.loadFeed).toHaveBeenCalledTimes(1);
  });

  test('opens the native picker when clicking either the date input or the date header', async () => {
    await loadPreview();

    const input = datePickerInput();
    const showPicker = vi.fn();
    Object.defineProperty(input, 'showPicker', { configurable: true, value: showPicker });

    input.click();
    expect(showPicker).toHaveBeenCalledTimes(1);

    const dateHeaderText = document.querySelector<HTMLElement>('.preview-head .tp-date-text')!;
    dateHeaderText.click();
    expect(showPicker).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(input);
  });

  test('resets cleanly back to today with a populated input value when cleared', async () => {
    await loadPreview();

    selectDateOnPicker('2026-08-31');
    expect(todayResultElement().textContent).toContain('Shukla Saptami');

    selectDateOnPicker('');
    expect(datePickerInput().value).toBe('2026-08-29');
    expect(todayResultElement().textContent).toContain('Shukla Panchami');
  });

  test('keeps the date picker and offers one-click recovery on out-of-range dates', async () => {
    await loadPreview();
    selectDateOnPicker('2029-01-01');

    const pickerInput = datePickerInput();
    expect(pickerInput.value).toBe('2029-01-01');
    expect(pickerInput.min).toBe('2026-08-29');
    expect(pickerInput.max).toBe('2026-08-31');

    const status = document.querySelector<HTMLElement>('#tp-result [role="status"]');
    expect(status).not.toBeNull();
    expect(status!.textContent).toContain('Preview unavailable for this date');
    expect(status!.textContent).toContain('2026-08-29 to 2026-08-31');
    expect(status!.textContent).not.toContain('subscription link below');

    const reset = document.querySelector<HTMLButtonElement>('.tp-date-reset');
    expect(reset).not.toBeNull();
    reset!.click();

    expect(datePickerInput().value).toBe('2026-08-29');
    expect(todayResultElement().textContent).toContain('Shukla Panchami');
  });

  test('escapes feed-derived text fields so HTML-like values stay inert', async () => {
    harness.loadFeed.mockResolvedValueOnce(new Map([
      ['20260829', {
        summary: '⚡ Special',
        description: [
          '<img src=x onerror=alert(1)> Nama Samvatsara · Chaitra Maasam · Shukla Paksham · Shanivaram',
          'Tithi: <script>bad</script> 06:00–18:00',
          '⚡ <b onmouseover=alert(1)>Vrat</b>',
        ].join('\n'),
      }],
    ]));

    await loadPreview();

    expect(document.querySelector('#tp-result img')).toBeNull();
    expect(document.querySelector('#tp-result script')).toBeNull();
    expect(todayResultElement().textContent).toContain('<script>bad</script>');
  });
});
