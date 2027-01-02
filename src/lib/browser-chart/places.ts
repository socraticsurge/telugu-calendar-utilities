const RESULT_LIMIT = 5;

interface Region { district: string; state: string; country: string; timezone: string }

interface Place {
  region: Region;
  latitude: number;
  longitude: number;
  name: string;
  /** Folded search keys for the name and its other known names. */
  keys: string[];
}

/** Folded words from the search box: a place name, then any district, state or country. */
interface PlaceQuery { name: string; qualifiers: readonly string[] }

export type PlaceIndex = readonly Place[];

/** Unaccented lowercase letters and digits, matching tools/build_birth_places.py. */
function fold(text: string): string {
  return text.normalize('NFD').toLowerCase().replaceAll(/[^a-z0-9]/g, '');
}

function parseRegion([, district, state, country, timezone]: string[]): Region {
  return { district, state, country, timezone };
}

function parsePlace(fields: string[], regions: readonly Region[]): Place {
  const [, region, latitude, longitude, name, aliases = ''] = fields;
  return {
    region: regions[Number(region)],
    latitude: Number(latitude),
    longitude: Number(longitude),
    name,
    keys: [name, ...aliases.split('|')].map(fold).filter(Boolean),
  };
}

/** Read the list written by tools/build_birth_places.py, largest places first. */
export function parsePlaces(text: string): PlaceIndex {
  const records = text.split('\n').map(line => line.split('\t'));
  const regions = records.filter(([kind]) => kind === 'R').map(parseRegion);
  return records.filter(([kind]) => kind === 'P').map(fields => parsePlace(fields, regions));
}

const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

function countryName(code: string): string {
  return COUNTRY_NAMES.of(code) ?? code;
}

function placeLabel({ name, region }: Place): string {
  const parts = [name, region.district, region.state, countryName(region.country)];
  return parts.filter((part, index) => part && part !== parts[index - 1]).join(', ');
}

/**
 * An exact name or other known name ranks before a partial one. The list runs
 * from largest to smallest, so Rajahmundry finds the city now officially named
 * Rajamahendravaram before a hamlet that is still listed as Rajahmundry.
 */
function matchRank(place: Place, { name }: PlaceQuery): 0 | 1 | null {
  if (place.keys.includes(name)) return 0;
  return place.keys.some(key => key.startsWith(name)) ? 1 : null;
}

function inRegion(place: Place, { qualifiers }: PlaceQuery): boolean {
  if (!qualifiers.length) return true;
  const { district, state, country } = place.region;
  const names = [district, state, countryName(country), country].map(fold);
  return qualifiers.every(qualifier => names.some(name => name.startsWith(qualifier)));
}

function search(places: PlaceIndex, query: PlaceQuery): Place[] {
  const ranked: [Place[], Place[]] = [[], []];
  for (const place of places) {
    const rank = matchRank(place, query);
    if (rank !== null && inRegion(place, query)) ranked[rank].push(place);
  }
  return ranked.flat().slice(0, RESULT_LIMIT);
}

/** "Guntur Andhra Pradesh" without a comma: try each split of the words. */
function searchUnpunctuated(places: PlaceIndex, query: string): Place[] {
  const words = query.split(/\s+/);
  for (let end = words.length - 1; end > 0; end -= 1) {
    const found = search(places, {
      name: fold(words.slice(0, end).join('')),
      qualifiers: [fold(words.slice(end).join(''))],
    });
    if (found.length) return found;
  }
  return [];
}

function findPlaces(places: PlaceIndex, query: string): Place[] {
  const [name, ...qualifiers] = query.split(',').map(fold).filter(Boolean);
  if (!name) return [];
  const found = search(places, { name, qualifiers });
  return found.length || qualifiers.length ? found : searchUnpunctuated(places, query.trim());
}

/** Calculate the place-search contract response. */
export function placeSearchPayload(places: PlaceIndex, query: string) {
  return {
    data: {
      attribution: 'Place data',
      attributions: [{ label: 'GeoNames, CC BY 4.0', url: 'https://www.geonames.org/' }],
      results: findPlaces(places, query).map(place => ({
        id: `geonames:${place.latitude},${place.longitude}`,
        label: placeLabel(place),
        latitude: place.latitude,
        longitude: place.longitude,
        timezone: place.region.timezone,
      })),
    },
  };
}
