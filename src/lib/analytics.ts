// Lightweight event tracking — no-op unless a trusted, first-party-compatible
// hook is deliberately supplied by the hosting page.

interface GoatCounterWindow extends Window {
  goatcounter?: {
    count?: (event: { path: string; title: string; event: boolean }) => void;
  };
}

export function gcEvent(name: string): void {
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
