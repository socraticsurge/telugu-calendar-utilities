import { browserCalculation } from './browser-chart/transport';
import { isLoopbackHostname, type RemoteCalculationLocation } from './remote-calculation-activation';

/**
 * Public pages calculate in the visitor's browser. Loopback pages keep the
 * local gateway, which the browser smoke tests replace with fixed charts.
 */
export function calculationTransport(locationLike: RemoteCalculationLocation): typeof fetch {
  return isLoopbackHostname(locationLike.hostname) ? globalThis.fetch : browserCalculation;
}
