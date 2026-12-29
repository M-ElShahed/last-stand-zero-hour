import type { CityCheckpointDef, WorldRegionDef } from './types';
import { CITIES, type CityId } from '../../game/cities';

export const WORLD_VIEWBOX = '0 0 1000 520';

/**
 * Scalable global liberation blueprint.
 *
 * Chapter 1 is the whole 15-stage campaign and it is Africa: the playable nodes are
 * generated from `CITIES` rather than written out here, so the map cannot disagree
 * with the campaign about a city's name, its stage number or whether it is a boss
 * stage. Only the two things the map owns live below: where a city sits on the
 * globe, and the one-line flavour under its name.
 *
 * Asia and the Americas stay visible as locked upcoming chapters. The Middle East
 * and Europe move to chapters 2 and 3, so they are not drawn as part of this map
 * yet; when those chapters exist they arrive as `CITIES` data plus coordinates,
 * not as a second hand-written list.
 */

/** Map coordinate inside the 1000x520 SVG world viewBox, north to south. */
const AFRICA_COORDS: Record<CityId, { x: number; y: number }> = {
  cairo: { x: 536, y: 232 },
  alexandria: { x: 516, y: 218 },
  khartoum: { x: 544, y: 278 },
  nairobi: { x: 562, y: 332 },
  johannesburg: { x: 526, y: 416 },
  kampala: { x: 552, y: 302 },
  kigali: { x: 528, y: 314 },
  dar_es_salaam: { x: 570, y: 326 },
  lusaka: { x: 524, y: 352 },
  harare: { x: 550, y: 366 },
  gaborone: { x: 528, y: 394 },
  windhoek: { x: 498, y: 382 },
  maputo: { x: 572, y: 390 },
  luanda: { x: 496, y: 340 },
  cape_town: { x: 508, y: 440 },
};

const CITY_TAGLINES: Record<CityId, { en: string; ar: string }> = {
  cairo: { en: 'Daylight dust haze · Gate onboarding', ar: 'غبار نهاري · بوابات تمهيدية' },
  alexandria: { en: 'Coastal overcast · Runners & barrels', ar: 'ساحل غائم · عدّاؤون وبراميل متفجرة' },
  khartoum: { en: 'Sunset ambush · Shielders & spitters', ar: 'كمين غروب · دروع وباصقون' },
  nairobi: { en: 'Dusk storm · Chargers & lane pressure', ar: 'عاصفة ليلية · مهاجمون وضغط مسارات' },
  johannesburg: { en: 'Night searchlights · Liberation Boss', ar: 'كشافات ليلية · زعيم تحرير' },
  kampala: { en: 'Flooded floodway · Bloaters debut', ar: 'طريق غارق · ظهور المنفوخين' },
  kigali: { en: 'Ridgeline night · Tight lanes', ar: 'ليل الحافة · مسارات ضيقة' },
  dar_es_salaam: { en: 'Docks at dusk · Sector Boss', ar: 'أرصفة الغروب · زعيم قطاع' },
  lusaka: { en: 'Copper road · Acid trails', ar: 'طريق النحاس · آثار حمض' },
  harare: { en: 'Skyline ruins · Liberation Boss', ar: 'أطلال الأفق · زعيم تحرير' },
  gaborone: { en: 'Salt pan haze · Long sightlines', ar: 'ضباب السبخة · مدى طويل' },
  windhoek: { en: 'Canyon wind · Armour walls', ar: 'ريح الوادي · جدران مدرعة' },
  maputo: { en: 'Waterfront fog · Sector Boss', ar: 'ضباب الكورنيش · زعيم قطاع' },
  luanda: { en: 'Refinery fires · Spitters & bloaters', ar: 'حرائق المصفاة · باصقون ومنفوخون' },
  cape_town: { en: 'Chapter Boss · The outbreak source', ar: 'زعيم الشابتر · مصدر الوباء' },
};

const africaCities: CityCheckpointDef[] = CITIES.map((city) => {
  const point = AFRICA_COORDS[city.id];
  const tagline = CITY_TAGLINES[city.id];
  return {
    id: city.id,
    regionId: 'africa',
    order: city.stage,
    nameEn: city.nameEn,
    nameAr: city.nameAr,
    shortEn: city.shortEn,
    shortAr: city.shortAr,
    x: point.x,
    y: point.y,
    stageNumber: city.stage,
    isBoss: city.boss === 'liberation',
    taglineEn: tagline.en,
    taglineAr: tagline.ar,
  };
});

export const DEFAULT_WORLD_REGIONS: WorldRegionDef[] = [
  {
    id: 'africa',
    nameEn: 'Africa',
    nameAr: 'أفريقيا',
    viewBox: '410 195 220 270',
    unlocked: true,
    labelX: 522,
    labelY: 318,
    paths: [
      'M458,214 L506,208 L544,218 L572,248 L592,296 L584,334 L558,368 L542,418 L516,442 L494,424 L486,374 L466,338 L442,302 L438,256 Z',
      'M584,358 L598,354 L604,378 L592,398 L580,384 Z',
    ],
    cities: africaCities,
  },
  {
    id: 'asia',
    nameEn: 'Asia',
    nameAr: 'آسيا',
    viewBox: '605 70 305 255',
    unlocked: false,
    labelX: 742,
    labelY: 185,
    paths: [
      'M582,118 L638,84 L742,76 L844,108 L882,158 L848,208 L802,248 L754,284 L708,266 L668,214 L622,190 Z',
      'M856,214 L874,204 L880,236 L862,248 Z',
    ],
    cities: [],
  },
  {
    id: 'americas',
    nameEn: 'Americas',
    nameAr: 'الأمريكتان',
    viewBox: '90 60 295 400',
    unlocked: false,
    labelX: 236,
    labelY: 236,
    paths: [
      'M114,96 L220,76 L306,104 L322,154 L278,204 L244,232 L212,216 L176,174 L126,144 Z',
      'M246,248 L302,242 L352,292 L344,358 L306,422 L274,442 L254,394 L242,324 Z',
    ],
    cities: [],
  },
];
