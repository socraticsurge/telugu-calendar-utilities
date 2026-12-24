/** Browser request boundary; surface-specific limits remain explicit. */
export interface SearchParticipant {
  id?: string;
  name?: string;
  nak?: string | null;
  rasi?: string | null;
  lagna?: string | null;
}

export interface BrowserSearchInput {
  activity: string;
  from: string;
  to: string;
  city: string;
  system: string;
  chandraMode: string;
  people: SearchParticipant[];
  roleId: string | null;
  borrowingPurpose: string | null;
}

export function searchFingerprint(input: BrowserSearchInput): string {
  return JSON.stringify(input);
}

export function browserSearchWindow(fromIso: string, toIso: string) {
  const from = new Date(fromIso + 'T00:00:00');
  const to = new Date(toIso + 'T00:00:00');
  // Preserve civil-date anchoring and the existing rounded interval convention.
  const nDays = Math.min(60, Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000) + 1));
  return { from, nDays };
}

export type BrowserSearchRangeValidation =
  | { ok: true; from: Date; nDays: number }
  | { ok: false; invalidField: 'from' | 'to'; message: string };

function parseIsoCivilDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  const matchesCivilDate = [
    parsed.getFullYear() === year,
    parsed.getMonth() === month - 1,
    parsed.getDate() === day,
  ].every(Boolean);
  return matchesCivilDate ? parsed : null;
}

export function validateBrowserSearchRange(
  fromIso: string,
  toIso: string,
): BrowserSearchRangeValidation {
  const from = parseIsoCivilDate(fromIso);
  const to = parseIsoCivilDate(toIso);
  if (!from || !to) {
    return {
      ok: false,
      invalidField: !from ? 'from' : 'to',
      message: 'Enter both From and To dates before searching.',
    };
  }
  const span = Math.round((to.getTime() - from.getTime()) / 86400000) + 1;
  if (span < 1) {
    return {
      ok: false,
      invalidField: 'to',
      message: 'Choose a To date on or after the From date.',
    };
  }
  if (span > 60) {
    return {
      ok: false,
      invalidField: 'to',
      message: 'Pick a range of 1 to 60 days.',
    };
  }
  return { ok: true, from, nDays: span };
}
