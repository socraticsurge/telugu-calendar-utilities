import { NAKSHATRA_NAMES, RASI_NAMES } from '../../data/rasis';
import {
  BIRTH_CHART_PLANET_NAMES, BIRTH_PROFILE_AYANAMSHA, BIRTH_PROFILE_CONTRACT_VERSION,
  BIRTH_PROFILE_ENGINE_NAME,
} from '../chart-contracts';
import { localWallTimeToInstant } from '../local-chart-time';
import type { Ephemeris, SiderealChart } from './ephemeris';

const RASI_SPAN = 30;
const PADAS = 108;
const LARGEST_DEGREE = 30 - 2 ** -48;

// Saved profiles and both response parsers identify the contract by its engine
// name. The version says which implementation of that contract ran.
const ENGINE = {
  name: BIRTH_PROFILE_ENGINE_NAME,
  version: 'browser-1 (swisseph-wasm 1.1.0)',
  ayanamsha: BIRTH_PROFILE_AYANAMSHA,
  ephemeris: 'moshier',
} as const;

export interface BirthChartRequest {
  date_of_birth: string;
  time_of_birth: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface ElectionChartBatchRequest {
  location: { latitude: number; longitude: number; timezone: string };
  instants: string[];
}

const rasiIndex = (longitude: number): number => Math.floor(longitude / RASI_SPAN);

/** Sign-local degrees to two decimals, never rounding up into the next sign. */
export function degreeInRasi(longitude: number): number {
  return Math.min(Number((longitude % RASI_SPAN).toFixed(2)), LARGEST_DEGREE);
}

function contractPlanets(chart: SiderealChart) {
  const lagna = rasiIndex(chart.ascendant);
  return chart.grahas.map(({ longitude, speed }, index) => {
    const rasi = rasiIndex(longitude);
    return {
      name: BIRTH_CHART_PLANET_NAMES[index],
      rashi: RASI_NAMES[rasi],
      degree: degreeInRasi(longitude),
      house: ((rasi - lagna + RASI_NAMES.length) % RASI_NAMES.length) + 1,
      retrograde: speed < 0,
    };
  });
}

/** Calculate the birth-profile contract response. */
export function birthProfilePayload(ephemeris: Ephemeris, request: BirthChartRequest) {
  const [hour, minute] = request.time_of_birth.split(':').map(Number);
  const instant = localWallTimeToInstant(
    request.date_of_birth, hour * 60 + minute, request.timezone,
  );
  const chart = ephemeris.chartAt(Date.parse(instant), request.latitude, request.longitude);
  const moon = chart.grahas[1].longitude;
  const pada = Math.floor(moon * PADAS / 360);
  return {
    contract_version: BIRTH_PROFILE_CONTRACT_VERSION,
    engine: ENGINE,
    data: {
      nakshatra: NAKSHATRA_NAMES[Math.floor(pada / 4)],
      pada: pada % 4 + 1,
      janma_rashi: RASI_NAMES[rasiIndex(moon)],
      lagna: RASI_NAMES[rasiIndex(chart.ascendant)],
      lagna_degree: degreeInRasi(chart.ascendant),
      planets: contractPlanets(chart),
    },
  };
}

/** Calculate the election-chart contract response for every requested instant. */
export function electionChartsPayload(ephemeris: Ephemeris, request: ElectionChartBatchRequest) {
  const { location, instants } = request;
  return {
    contract_version: BIRTH_PROFILE_CONTRACT_VERSION,
    engine: { ...ENGINE, node_convention: 'mean' },
    house_system: 'whole_sign',
    location,
    data: {
      charts: instants.map(instant => {
        const chart = ephemeris.chartAt(Date.parse(instant), location.latitude, location.longitude);
        return {
          instant,
          lagna: {
            rashi: RASI_NAMES[rasiIndex(chart.ascendant)],
            degree: degreeInRasi(chart.ascendant),
          },
          planets: contractPlanets(chart),
        };
      }),
    },
  };
}
