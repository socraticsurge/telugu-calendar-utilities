// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createGuestProfileStore, type GuestProfileStore } from '../lib/guest-profile-store';

interface GocharaProfileActions {
  createProfile: () => void;
  editProfile: (profileId: string) => void;
  manageProfiles: () => void;
}

interface GocharaProfileController {
  selectProfile(id: string): boolean;
  destroy(): void;
}

interface GocharaPanelModule {
  loadGochara(): Promise<void>;
  renderGochara(): void;
  initGocharaProfiles(
    store: GuestProfileStore,
    actions: GocharaProfileActions,
  ): GocharaProfileController;
  shareGocharaOnWhatsApp(): void;
}

interface GocharaFeedPayload {
  start: string;
  grahas: string[];
  rasis: string[];
  days: number[][];
  retro: boolean[][];
}

interface PhalaluFeedPayload {
  date: string;
  rashis: Record<string, {
    paragraphs?: string[];
    text: string;
    guidance?: {
      lean_into: string;
      mindful_of: string;
    };
    advice?: string;
  }>;
}

const GRAHAS = [
  'Surya', 'Chandra', 'Kuja', 'Budha', 'Guru', 'Shukra', 'Shani', 'Rahu', 'Ketu',
];
const RASIS = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrischika', 'Dhanu', 'Makara', 'Kumbha', 'Meena',
];
const SINGLE_DAY_POSITIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const NO_RETRO = [false, false, false, false, false, false, false, false, false];

function todayISO(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function defaultGocharaPayload(start: string, rasis: string[] = RASIS): GocharaFeedPayload {
  return {
    start,
    grahas: GRAHAS,
    rasis,
    days: [SINGLE_DAY_POSITIONS],
    retro: [NO_RETRO],
  };
}

function stubGocharaFeeds(
  gocharaPayload: GocharaFeedPayload,
  phalaluPayload: PhalaluFeedPayload,
) {
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url === 'gochara.json') {
      return { ok: true, json: async () => gocharaPayload };
    }
    if (url === 'rasi_phalalu/latest.json') {
      return { ok: true, json: async () => phalaluPayload };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function loadMeshaGochara(): Promise<GocharaPanelModule> {
  const panelPath = '../panels/gochara';
  const panel = await import(/* @vite-ignore */ panelPath) as GocharaPanelModule;
  await panel.loadGochara();
  const select = document.getElementById('go-view') as HTMLSelectElement;
  select.value = '0';
  panel.renderGochara();
  return panel;
}

function assertInterpretiveAndRuleSections(reading: HTMLElement): void {
  expect(reading.textContent).toContain('Interpretive overview for today.');
  expect(reading.textContent).toContain('Janma-Rashi transit rules');
  expect((reading.textContent ?? '').toLowerCase()).not.toContain('from lagna');

  const details = reading.querySelector<HTMLDetailsElement>('.go-phalalu-details');
  const interpretation = reading.querySelector<HTMLDetailsElement>('.go-interpretation-details');
  const summary = reading.querySelector('.go-phalalu-summary');
  if (!details || !interpretation || !summary) {
    throw new Error('Expected summary, interpretation, and rule detail sections.');
  }

  expect(details.open).toBe(false);
  expect(details.querySelectorAll('.go-phalalu-detail-lines p')).toHaveLength(8);
  expect(interpretation.open).toBe(true);
  expect(interpretation.querySelectorAll('.go-interpretation-prose')).toHaveLength(2);
  expect(interpretation.querySelectorAll('.go-guidance-callout')).toHaveLength(2);
  expect(reading.textContent).toContain('Leave breathing room between conversations.');
  expect(reading.textContent).not.toContain('AI-written interpretation:');
  expect(
    summary.compareDocumentPosition(interpretation) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    interpretation.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

function selectVrishabhaProfile(panel: GocharaPanelModule): GocharaProfileController {
  const values = new Map<string, string>();
  const store = createGuestProfileStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  });
  const profile = store.create({
    name: 'Reference profile',
    nakshatra: 'Rohini',
    pada: 2,
    lagna: 'Kanya',
  });
  const controller = panel.initGocharaProfiles(store, {
    createProfile: vi.fn(),
    editProfile: vi.fn(),
    manageProfiles: vi.fn(),
  });
  expect(controller.selectProfile(profile.id)).toBe(true);
  return controller;
}

function assertMoonOnlyChartAndShare(panel: GocharaPanelModule): void {
  expect(document.querySelectorAll('#go-chart .go-box.lagna')).toHaveLength(0);
  expect((document.getElementById('go-chart')?.textContent ?? '').toLowerCase())
    .not.toContain('lagna');
  const chartTitles = [...document.querySelectorAll('#go-chart [title]')]
    .map(node => node.getAttribute('title') ?? '')
    .join(' ')
    .toLowerCase();
  expect(chartTitles).not.toContain('lagna');
  expect((document.getElementById('go-phalalu')?.textContent ?? '').toLowerCase())
    .not.toContain('from lagna');
  expect(document.querySelectorAll('#go-chart .go-box')).toHaveLength(12);
  expect(document.querySelectorAll('#go-chart .go-g')).toHaveLength(9);
  expect(document.querySelector('#go-chart .go-center')?.textContent)
    .toContain('from Vrishabha Janma Rashi');

  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  panel.shareGocharaOnWhatsApp();
  const shareUrl = String(open.mock.calls[0]?.[0] || '');
  const shareText = decodeURIComponent(shareUrl.split('text=')[1]);
  expect(shareText).toContain('📜 *Rasi Phalalu —');
  expect(shareText).toContain('Vrishabha Janma Rashi ·');
  expect(shareText.match(/^\u2022 /gm)).toHaveLength(10);
  expect(shareText).toContain('https://panchangam.astrochaganti.com/?src=share-phalalu#gochara');
  expect(shareText.toLowerCase()).not.toContain('from lagna');
  expect(shareText).not.toContain('Reference profile');
}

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
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'localStorage');
});

test('keeps deterministic Janma-Rashi evidence available when interpretive prose exists', async () => {
  const iso = todayISO();
  const fetchMock = stubGocharaFeeds(defaultGocharaPayload(iso), {
    date: iso,
    rashis: {
      Mesha: {
        paragraphs: [
          'Interpretive overview for today.',
          'Practical areas where momentum flows easily.',
        ],
        text: 'Interpretive overview for today.\n\nPractical areas where momentum flows easily.',
        guidance: {
          lean_into: 'Keep the first decision small.',
          mindful_of: 'Leave breathing room between conversations.',
        },
        advice: 'Keep the first decision small. Leave breathing room between conversations.',
      },
    },
  });

  const panel = await loadMeshaGochara();
  expect(fetchMock).toHaveBeenCalledWith('rasi_phalalu/latest.json', { cache: 'no-cache' });

  const reading = document.getElementById('go-phalalu');
  if (!reading) throw new Error('Missing #go-phalalu container');
  assertInterpretiveAndRuleSections(reading);

  const controller = selectVrishabhaProfile(panel);
  assertMoonOnlyChartAndShare(panel);
  controller.destroy();
});

test('ignores a stale latest interpretation without losing computed guidance', async () => {
  const iso = todayISO();
  stubGocharaFeeds(defaultGocharaPayload(iso), {
    date: '2000-01-01',
    rashis: { Mesha: { text: 'This stale interpretation must not render.' } },
  });

  await loadMeshaGochara();

  const reading = document.getElementById('go-phalalu');
  expect(reading?.textContent).not.toContain('This stale interpretation must not render.');
  expect(reading?.querySelector('.go-interpretation-details')).toBeNull();
  expect(reading?.querySelector('.go-phalalu-details')).not.toBeNull();
});

test('accepts an Asia/Kolkata-dated latest interpretation when viewer local date trails IST', async () => {
  vi.useFakeTimers();
  // 2026-12-19 23:00 UTC -> still Dec 19 in UTC/Americas, already Dec 20 04:30 in Asia/Kolkata
  vi.setSystemTime(new Date('2026-12-19T23:00:00Z'));
  try {
    stubGocharaFeeds(
      {
        start: '2026-12-19',
        grahas: GRAHAS,
        rasis: RASIS,
        days: [SINGLE_DAY_POSITIONS, SINGLE_DAY_POSITIONS],
        retro: [NO_RETRO, NO_RETRO],
      },
      {
        date: '2026-12-20',
        rashis: {
          Mesha: {
            text: 'Fresh IST morning reading visible across timezones.',
            advice: 'Move steadily through your priorities.',
          },
        },
      },
    );

    await loadMeshaGochara();

    const reading = document.getElementById('go-phalalu');
    const interpretation = reading?.querySelector<HTMLDetailsElement>('.go-interpretation-details');
    expect(interpretation).not.toBeNull();
    expect(interpretation?.open).toBe(true);
    expect(reading?.textContent).toContain('Fresh IST morning reading visible across timezones.');
  } finally {
    vi.useRealTimers();
  }
});

test('renders fetched labels and interpretive prose as inert text', async () => {
  const iso = todayISO();
  const payload = `"><img src=x onerror=alert('x')>`;
  const hostileRasis = [...RASIS];
  hostileRasis[1] = payload;
  stubGocharaFeeds(
    {
      start: iso,
      grahas: GRAHAS,
      rasis: hostileRasis,
      days: [SINGLE_DAY_POSITIONS, [1, 1, 2, 3, 4, 5, 6, 7, 8]],
      retro: [NO_RETRO, NO_RETRO],
    },
    {
      date: iso,
      rashis: { Mesha: { text: payload, advice: payload } },
    },
  );

  await loadMeshaGochara();

  expect(document.getElementById('go-chart')?.textContent).toContain(payload);
  expect(document.getElementById('go-moves')?.textContent).toContain(payload);
  expect(document.getElementById('go-phalalu')?.textContent).toContain(payload);
  expect(document.querySelector('img')).toBeNull();
  expect(document.querySelector('[onerror]')).toBeNull();
  const share = document.querySelector<HTMLButtonElement>('.go-phalalu-share');
  expect(share?.getAttribute('onclick')).toBeNull();
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  share?.click();
  expect(open).toHaveBeenCalledOnce();
});
