// Lagna (rising sign) data layer: cached per-session, per-city fetch.
// Consumed by the Today panel's lagna strip and the muhurta finder's
// lagna scoring.

import { slug, FEED_BASE_URL } from './feed-loader';

// The served JSON is precomputed by scripts/build_lagna_json.py.
export interface LagnaDayData {
  date?: string;
  sunrise: string;
  lagna0: number;
  transitions: number[][];
  cycleEnd: number;
  guruCombust?: boolean;
  shukraCombust?: boolean;
  [key: string]: unknown;
}

interface LagnaData { start: string; days: LagnaDayData[]; }

// --- Lagna data layer: cached per-session, per-city fetch ---
const LAGNA_CACHE = new Map<string, Promise<LagnaData | null>>();

function validLagnaData(payload: unknown): LagnaData | null {
  if (!payload || typeof payload !== 'object') return null;
  const candidate = payload as { days?: unknown };
  return Array.isArray(candidate.days) ? (payload as LagnaData) : null;
}

async function fetchLagnaUrl(url: string): Promise<LagnaData | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return validLagnaData(await response.json());
  } catch {
    return null;
  }
}

async function loadLagna(city: string): Promise<LagnaData | null> {
  if (LAGNA_CACHE.has(city)) return LAGNA_CACHE.get(city)!;
  const filename = `${slug(city)}-lagna.json`;
  const promise = fetchLagnaUrl(`feeds/${filename}`)
    .then(local => local || fetchLagnaUrl(`${FEED_BASE_URL}${filename}`))
    .then(data => {
      if (!data) LAGNA_CACHE.delete(city);
      return data;
    });
  LAGNA_CACHE.set(city, promise);
  return promise;
}

export function resetLagnaCacheForTests(): void {
  LAGNA_CACHE.clear();
}

function lagnaDayFor(data: LagnaData | null, isoDate: string): LagnaDayData | null {
  if (!data?.days?.length) return null;
  const direct = data.days.find(d => d.date === isoDate);
  if (direct) return direct;
  // Fallback for older formats without 'date': offset from data.start.
  const start = new Date(`${data.start}T00:00:00`);
  const target = new Date(`${isoDate}T00:00:00`);
  const idx = Math.round((target.getTime() - start.getTime()) / 86400000);
  return data.days[idx] || null;
}


export { loadLagna, lagnaDayFor };
