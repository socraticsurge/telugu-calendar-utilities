// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

interface FestivalEvent {
  summary: string;
  description: string;
}

interface TodayPanelModule {
  renderUpcoming(events: Map<string, FestivalEvent>): void;
}

async function importTodayPanel(): Promise<TodayPanelModule> {
  const panelPath = '../panels/today';
  return await import(/* @vite-ignore */ panelPath) as TodayPanelModule;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 7, 29, 12, 0, 0));
  vi.resetModules();
  document.body.innerHTML = '<div id="upcoming-result"></div>';
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('leads the year list with the next observance and a Panchangam action', async () => {
  const panel = await importTodayPanel();
  const events = new Map<string, FestivalEvent>([
    ['20260828', {
      summary: '🪔 Previous festival',
      description: '⚡ Previous festival',
    }],
    ['20260831', {
      summary: '🪔 Sankashti Chaturthi',
      description: '⚡ Sankashti Chaturthi',
    }],
    ['20260902', {
      summary: '⚡ Aja Ekadashi',
      description: '⚡ Aja Ekadashi — fasting day',
    }],
  ]);

  panel.renderUpcoming(events);

  const next = document.querySelector('.upcoming-next');
  expect(next).not.toBeNull();
  expect(next?.textContent).toContain('Next observance');
  expect(next?.textContent).toContain('Mon, Aug 31');
  expect(next?.textContent).toContain('Sankashti Chaturthi');
  expect(next?.textContent).not.toContain('Previous festival');
  expect(next?.querySelector('.upcoming-next-action')?.getAttribute('onclick'))
    .toBe("switchTool('today'); openFestivalDate('2026-08-31')");
  expect(document.querySelector('#upcoming-result')?.textContent)
    .toContain('Previous festival');
});

test('includes upcoming year observances from multi-year feeds in late December', async () => {
  vi.setSystemTime(new Date(2026, 11, 31, 12, 0, 0));
  const panel = await importTodayPanel();
  const events = new Map<string, FestivalEvent>([
    ['20261224', {
      summary: '⚡ Pournami',
      description: '⚡ Pournami',
    }],
    ['20270114', {
      summary: '🪔 Makara Sankranti',
      description: '⚡ Makara Sankranti',
    }],
  ]);

  panel.renderUpcoming(events);

  const next = document.querySelector('.upcoming-next');
  expect(next).not.toBeNull();
  expect(next?.textContent).toContain('Next observance');
  expect(next?.textContent).toContain('Thu, Jan 14, 2027');
  expect(next?.textContent).toContain('Makara Sankranti');
  expect(next?.querySelector('.upcoming-next-action')?.getAttribute('onclick'))
    .toBe("switchTool('today'); openFestivalDate('2027-01-14')");
  const headers = Array.from(document.querySelectorAll('.upcoming-month-header'))
    .map(node => (node.textContent ?? '').trim());
  expect(headers).toEqual(['December 2026', 'January 2027']);
});
