// Lightweight event tracking — no-op unless a trusted, first-party-compatible
// hook is deliberately supplied by the hosting page.

interface GoatCounterWindow extends Window {
  goatcounter?: {
    count?: (event: { path: string; title: string; event: boolean }) => void;
  };
}

let visits: VisitAnalytics | null = null;

/** Receives the same fixed event names once the visitor allows analytics. */
export function setVisitAnalytics(analytics: VisitAnalytics | null): void {
  visits = analytics;
}

export function gcEvent(name: string): void {
  if (name.startsWith('tab-')) visits?.openTool(name.slice('tab-'.length));
  else visits?.event(name);
  const gc = (window as GoatCounterWindow).goatcounter;
  gc?.count?.({ path: name, title: name, event: true });
}

/** Counts clicks on links that leave for a consultation or the Python package. */
export function trackLinkClick(event: Event): void {
  const link = (event.target as Element).closest?.('a');
  if (!link) return;
  if (link.classList.contains('consult-link')) gcEvent('consult-click');
  if (link.hostname === 'pypi.org') gcEvent('pypi-click');
}

// Google Analytics, loaded only after the visitor allows it. Google's script can
// see the whole page, so everything it is told is fixed text: a tool name or an
// event name. It is switched off while Profiles is open.

// The ID is public by design. In the tag's Google settings, keep automatic event
// detection and user-provided data off: they would record outbound WhatsApp links,
// which carry message text, and read names from the page.
export const GA_MEASUREMENT_ID = 'G-TFZD0GS6GL';
const CHOICE_KEY = 'pc-analytics-choice';
const PRIVATE_TOOL = 'profiles';

export type AnalyticsChoice = 'allowed' | 'declined';

interface ChoiceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface AnalyticsWindow extends Window {
  gtag?: (...args: unknown[]) => void;
  [disableFlag: `ga-disable-${string}`]: boolean | undefined;
}

export interface VisitAnalytics {
  choice(): AnalyticsChoice | null;
  choose(choice: AnalyticsChoice): void;
  openTool(tool: string): void;
  event(name: string): void;
}

/** The site a visitor came from, without the page address or its parameters. */
function referringSite(): string {
  try {
    return new URL(document.referrer).origin;
  } catch {
    return '';
  }
}

/** Removes the cookies Google Analytics set. */
function forgetVisitor(): void {
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (!name.startsWith('_ga')) continue;
    document.cookie = `${name}=; Max-Age=0; Path=/`;
    document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${location.hostname}`;
  }
}

export function createVisitAnalytics(
  measurementId: string,
  storage: ChoiceStorage,
  initialTool: string,
): VisitAnalytics {
  const page = window as unknown as AnalyticsWindow;
  let tool = initialTool;
  let sessionChoice: AnalyticsChoice | null = null;
  let loaded = false;

  function choice(): AnalyticsChoice | null {
    if (sessionChoice) return sessionChoice;
    try {
      const saved = storage.getItem(CHOICE_KEY);
      return saved === 'allowed' || saved === 'declined' ? saved : null;
    } catch {
      return null;
    }
  }

  const active = () => choice() === 'allowed' && tool !== PRIVATE_TOOL;

  const currentPage = () => ({ page_location: `${location.origin}/${tool}`, page_title: tool });

  // The page defines Google's queueing stub; it sends nothing until the script loads.
  const gtag = (...args: unknown[]) => page.gtag?.(...args);

  function load(): void {
    if (loaded) return;
    loaded = true;
    // Google's hosted tag can ignore a page's own config call, so the same limits
    // are also set globally, before the script runs.
    const limits = {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      ...currentPage(),
      page_referrer: referringSite(),
    };
    gtag('set', limits);
    gtag('js', new Date());
    gtag('config', measurementId, limits);
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    document.head.append(script);
  }

  function update(): void {
    page[`ga-disable-${measurementId}`] = !active();
    if (!active()) return;
    load();
    gtag('event', 'page_view', currentPage());
  }

  update();
  return {
    choice,
    choose(next) {
      sessionChoice = next;
      try { storage.setItem(CHOICE_KEY, next); } catch { /* this visit only */ }
      if (next === 'declined') forgetVisitor();
      update();
    },
    openTool(next) {
      tool = next;
      update();
    },
    event(name) {
      if (active()) gtag('event', name.replaceAll('-', '_'), currentPage());
    },
  };
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'analytics-notice__button';
  control.textContent = label;
  control.addEventListener('click', onClick);
  return control;
}

/** Asks once, and lets the About page reopen the question. */
export function initAnalyticsNotice(analytics: VisitAnalytics, settings: HTMLElement): void {
  const notice = document.createElement('section');
  notice.className = 'analytics-notice';
  notice.setAttribute('aria-label', 'Visit counting');

  const text = document.createElement('p');
  text.textContent = 'May we count your visit with Google Analytics? It sets cookies and tells Google '
    + 'which pages you open. We never send it your profiles or birth details.';

  const answer = (choice: AnalyticsChoice) => () => {
    analytics.choose(choice);
    notice.hidden = true;
  };
  const actions = document.createElement('div');
  actions.className = 'analytics-notice__actions';
  actions.append(button('Allow', answer('allowed')), button('No thanks', answer('declined')));
  notice.append(text, actions);
  notice.hidden = analytics.choice() !== null;
  document.body.append(notice);

  settings.hidden = false;
  settings.querySelector('button')?.addEventListener('click', () => {
    notice.hidden = false;
    notice.querySelector('button')?.focus();
  });
}
