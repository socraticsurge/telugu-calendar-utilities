import placesUrl from '../../data/birth-places.txt?url';
import wasmUrl from 'swisseph-wasm/wasm/swisseph.wasm?url';
import type { BirthChartRequest, ElectionChartBatchRequest } from './chart';
import type { Ephemeris } from './ephemeris';
import type { PlaceIndex } from './places';

type Operation = (request: never) => Promise<unknown>;

async function asset(url: string): Promise<Response> {
  const response = await fetch(url, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response;
}

/** Load once per page, but let a failed download be tried again. */
function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

const loadEphemeris = loadOnce(async (): Promise<Ephemeris> => {
  const [{ createEphemeris }, wasm] = await Promise.all([
    import('./ephemeris'),
    asset(wasmUrl).then(response => response.arrayBuffer()),
  ]);
  return createEphemeris(wasm);
});

const loadPlaces = loadOnce(async (): Promise<PlaceIndex> => {
  const [{ parsePlaces }, text] = await Promise.all([
    import('./places'),
    asset(placesUrl).then(response => response.text()),
  ]);
  return parsePlaces(text);
});

const OPERATIONS: Readonly<Record<string, Operation>> = {
  '/places/search': async ({ query }: { query: string }) => {
    const places = await loadPlaces();
    return (await import('./places')).placeSearchPayload(places, query);
  },
  '/profile/derive': async (request: BirthChartRequest) => {
    const ephemeris = await loadEphemeris();
    return (await import('./chart')).birthProfilePayload(ephemeris, request);
  },
  '/muhurta/election-charts': async (request: ElectionChartBatchRequest) => {
    const ephemeris = await loadEphemeris();
    return (await import('./chart')).electionChartsPayload(ephemeris, request);
  },
};

function rejectOnAbort(signal: AbortSignal | null | undefined): Promise<never> {
  return new Promise((_resolve, reject) => {
    const abort = (): void => reject(new DOMException('The calculation was stopped.', 'AbortError'));
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

/**
 * Answer the guest-calculation contract inside the page. It has the signature
 * of `fetch` so both API adapters keep one code path for validation, deadlines
 * and errors. Nothing in the request leaves the browser; the only downloads are
 * this site's own calculation library and place list.
 */
export const browserCalculation: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const path = Object.keys(OPERATIONS).find(operation => url.endsWith(operation));
  if (!path) throw new Error('Unknown calculation.');
  const request = await new Response(init?.body).json() as never;
  const payload = await Promise.race([OPERATIONS[path](request), rejectOnAbort(init?.signal)]);
  // Response.json() is missing in Safari before version 17.
  return new Response(JSON.stringify(payload));
};
