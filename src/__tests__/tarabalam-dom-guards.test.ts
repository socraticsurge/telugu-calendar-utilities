// @vitest-environment jsdom

import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const feedHarness = vi.hoisted(() => ({
  loadFeed: vi.fn(),
}));

vi.mock('../lib/feed-loader', () => ({
  loadFeed: feedHarness.loadFeed,
}));

vi.mock('../selection-store', () => ({
  getSelection: () => ({ city: 'Hyderabad', system: 'drik', timeFmt: '12' }),
}));

let calcTarabalam: () => Promise<void>;
let renderTarabalam: () => void;
let shareTarabalamOnWhatsApp: () => void;
let tbSetMode: (mode: string, onInvalidate: () => void) => void;
let tbToggleShowAll: () => void;

beforeAll(async () => {
  // Keep the relaxed legacy panel module out of the strict-core tsconfig graph.
  const panelPath = '../panels/tarabalam-journey';
  const panel = await import(/* @vite-ignore */ panelPath);
  calcTarabalam = panel.calcTarabalam;
  renderTarabalam = panel.renderTarabalam;
  shareTarabalamOnWhatsApp = panel.shareTarabalamOnWhatsApp;
  tbSetMode = panel.tbSetMode;
  tbToggleShowAll = panel.tbToggleShowAll;
});

beforeEach(() => {
  document.body.innerHTML = '';
  feedHarness.loadFeed.mockReset();
});

function mountLegacyTarabalamDom(): void {
  document.body.innerHTML = `
    <input id="tb-name-0" value="Seeker">
    <input id="tb-nak-0" value="Rohini">
    <input id="tb-pada-0" value="2">
    <input id="tb-lagna-0" value="Kanya">
    <input id="tb-from" value="2026-08-29">
    <input id="tb-to" value="2026-08-30">
    <div id="tb-summary"></div>
    <select id="tb-mode"><option value="stars">stars</option><option value="strict">strict</option></select>
    <div id="tb-result"></div>
  `;
}

function twoDayTarabalamFeed() {
  return new Map([
    ['20260829', {
      summary: 'Day 1',
      description: 'Tithi: Shukla Panchami 06:00–18:00\nNakshatra: Ashwini 06:00–19:00\nChandra Rasi: Mesha',
    }],
    ['20260830', {
      summary: 'Day 2',
      description: 'Tithi: Shukla Shashthi 06:00–18:00\nNakshatra: Bharani 06:00–19:00\nChandra Rasi: Mesha',
    }],
  ]);
}

describe('legacy Tarabalam DOM guards', () => {
  test('do not throw when retired DOM containers are absent from index.html', async () => {
    await expect(calcTarabalam()).resolves.toBeUndefined();
    expect(() => renderTarabalam()).not.toThrow();
    expect(() => shareTarabalamOnWhatsApp()).not.toThrow();
  });

  test('computes and filters Tarabalam rows when legacy containers are mounted', async () => {
    mountLegacyTarabalamDom();
    feedHarness.loadFeed.mockResolvedValue(twoDayTarabalamFeed());

    await calcTarabalam();
    const resultBox = document.getElementById('tb-result')!;
    expect(resultBox.textContent).toContain('Bharani');

    tbSetMode('strict', () => {});
    const showAll = document.getElementById('tb-show-all') as HTMLInputElement;
    showAll.checked = true;
    tbToggleShowAll();
    expect(resultBox.textContent).toContain('Ashwini');
  });
});
