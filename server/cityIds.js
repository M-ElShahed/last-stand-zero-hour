/**
 * The city ids a gameplay beacon may name.
 *
 * The server cannot import the TypeScript campaign data, and a second hand-written list is how
 * two enemy tables happened. So this list is checked against `src/game/cities.ts` by
 * `scripts/test-gameplay-telemetry.mjs`: add a city there without adding it here and the suite
 * fails, which is the closest a runtime module can get to one source of truth.
 */
export const CITY_IDS = [
  'cairo',
  'alexandria',
  'khartoum',
  'nairobi',
  'johannesburg',
  'kampala',
  'kigali',
  'dar_es_salaam',
  'lusaka',
  'harare',
  'gaborone',
  'windhoek',
  'maputo',
  'luanda',
  'cape_town',
];

/** Endless and non-campaign runs report a synthetic key instead of a city. */
const SYNTHETIC_KEY = /^(campaign|endless)_s\d{1,3}$/;

export function isKnownCityId(cityId) {
  return CITY_IDS.includes(cityId) || SYNTHETIC_KEY.test(cityId);
}
