import createModule, { type SwissEphemerisModule } from 'swisseph-wasm/wasm/swisseph.js';

// Constants from the Swiss Ephemeris C header, swephexp.h.
const MOSHIER = 4;
const SPEED = 256;
const SIDEREAL = 65_536;
const LAHIRI = 1;
/** ASCII "W", the library's code for Whole Sign houses. */
const WHOLE_SIGN = 87;
const MEAN_NODE = 10;
/** Surya, Chandra, Kuja, Budha, Guru, Shukra, Shani. */
const BODIES = [0, 1, 4, 2, 5, 3, 6] as const;

const DOUBLE = 8;
const POSITION_VALUES = 6;
const CUSP_VALUES = 13;
const ANGLE_VALUES = 10;
const ERROR_BYTES = 256;
const UNIX_EPOCH_JULIAN_DAY = 2_440_587.5;
const DAY_MS = 86_400_000;

export interface SiderealPosition { longitude: number; speed: number }

export interface SiderealChart {
  ascendant: number;
  /** The nine grahas in contract order, ending with Rahu and Ketu. */
  grahas: SiderealPosition[];
}

export interface Ephemeris {
  chartAt(epochMs: number, latitude: number, longitude: number): SiderealChart;
}

async function instantiate(wasm: BufferSource): Promise<SwissEphemerisModule> {
  const compiled = await WebAssembly.compile(wasm);
  return new Promise((resolve, reject) => {
    createModule({
      instantiateWasm(imports, receive) {
        // The glue has no failure callback, so reject the outer promise here.
        WebAssembly.instantiate(compiled, imports).then(receive, reject);
        return {};
      },
      // The package's 2 MB data file serves the Swiss and star calculations.
      // Moshier positions are computed from the code alone, so give the glue
      // an empty file system instead of downloading it.
      getPreloadedPackage: (_name, size) => new ArrayBuffer(size),
    }).then(resolve, reject);
  });
}

/** Load the calculation library from its WebAssembly bytes. */
export async function createEphemeris(wasm: BufferSource): Promise<Ephemeris> {
  const library = await instantiate(wasm);
  const position = library._malloc(POSITION_VALUES * DOUBLE);
  const cusps = library._malloc(CUSP_VALUES * DOUBLE);
  const angles = library._malloc(ANGLE_VALUES * DOUBLE);
  const error = library._malloc(ERROR_BYTES);
  library._swe_set_sid_mode(LAHIRI, 0, 0);

  const grahaAt = (julianDay: number, body: number): SiderealPosition => {
    const used = library._swe_calc_ut(julianDay, body, MOSHIER | SPEED | SIDEREAL, position, error);
    if (used < 0 || !(used & MOSHIER)) throw new Error('The graha position is unavailable.');
    const offset = position / DOUBLE;
    return { longitude: library.HEAPF64[offset], speed: library.HEAPF64[offset + 3] };
  };

  return {
    chartAt(epochMs, latitude, longitude) {
      const julianDay = epochMs / DAY_MS + UNIX_EPOCH_JULIAN_DAY;
      const rahu = grahaAt(julianDay, MEAN_NODE);
      const ketu = { longitude: (rahu.longitude + 180) % 360, speed: rahu.speed };
      const grahas = [...BODIES.map(body => grahaAt(julianDay, body)), rahu, ketu];
      const status = library._swe_houses_ex(
        julianDay, SIDEREAL, latitude, longitude, WHOLE_SIGN, cusps, angles,
      );
      if (status < 0) throw new Error('The Lagna is unavailable.');
      return { ascendant: library.HEAPF64[angles / DOUBLE], grahas };
    },
  };
}
