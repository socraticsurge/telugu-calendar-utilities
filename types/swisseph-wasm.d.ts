/** The part of the Emscripten module that the chart calculation uses. */
declare module 'swisseph-wasm/wasm/swisseph.js' {
  export interface SwissEphemerisModule {
    HEAPF64: Float64Array;
    _malloc(bytes: number): number;
    _swe_set_sid_mode(mode: number, t0: number, ayanamshaT0: number): void;
    _swe_calc_ut(julianDay: number, body: number, flags: number, result: number, error: number): number;
    _swe_houses_ex(
      julianDay: number, flags: number, latitude: number, longitude: number,
      houseSystem: number, cusps: number, angles: number,
    ): number;
  }

  export interface SwissEphemerisModuleOptions {
    instantiateWasm(
      imports: WebAssembly.Imports,
      receive: (instance: WebAssembly.Instance) => void,
    ): object;
    getPreloadedPackage(name: string, size: number): ArrayBuffer;
  }

  export default function createModule(
    options: SwissEphemerisModuleOptions,
  ): Promise<SwissEphemerisModule>;
}
