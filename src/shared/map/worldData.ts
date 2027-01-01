import type { CityCheckpointDef, LabelSide } from './types';
import { CITIES, type CityId } from '../../game/cities';

/**
 * The campaign map. Names, stage numbers and boss stages come from `CITIES`, so the map cannot
 * disagree with the campaign. Only what the map owns lives here: where a city sits, which side its
 * name goes, and the line under its name.
 *
 * africa.webp covers longitude 2 to 48 and latitude 35.5 to -37.5 at eight units a degree.
 */
export const MAP_IMAGE = '/assets/map/africa.webp';
export const MAP_SIZE = { w: 368, h: 584 };

/** The true position, nudged apart where two cities are closer than a thumb. */
const PLACES: Record<CityId, [x: number, y: number, side: LabelSide]> = {
  cairo: [237, 56, 'right'],
  alexandria: [197, 34, 'left'],
  khartoum: [244, 159, 'right'],
  kampala: [242, 262, 'left'],
  nairobi: [287, 290, 'right'],
  dar_es_salaam: [293, 343, 'below'],
  kigali: [212, 309, 'left'],
  luanda: [95, 356, 'below'],
  lusaka: [203, 394, 'left'],
  harare: [240, 430, 'right'],
  maputo: [250, 482, 'right'],
  johannesburg: [209, 511, 'right'],
  gaborone: [174, 470, 'above'],
  windhoek: [121, 464, 'left'],
  cape_town: [138, 548, 'right'],
};

/** What the city looks like, as `cityLook.ts` lights it. */
const SCENES: Record<CityId, { en: string; ar: string }> = {
  cairo: { en: 'Lamp-lit night', ar: 'ليل وأنوار شوارع' },
  alexandria: { en: 'Blue harbour morning', ar: 'صباح أزرق على المينا' },
  khartoum: { en: 'Edge of a sandstorm', ar: 'طرف عاصفة رملية' },
  kampala: { en: 'Early sun after rain', ar: 'شمس بدري بعد المطر' },
  nairobi: { en: 'Thunderstorm', ar: 'عاصفة رعدية' },
  dar_es_salaam: { en: 'Noon at the docks', ar: 'الضهر على الأرصفة' },
  kigali: { en: 'Mist in green hills', ar: 'ضباب على تلال خضرا' },
  luanda: { en: 'Refinery fires at dusk', ar: 'حرايق المصفاة وقت الغروب' },
  lusaka: { en: 'Red dirt haul road', ar: 'طريق تراب أحمر' },
  harare: { en: 'Golden evening', ar: 'مسا دهبي' },
  maputo: { en: 'Clear light by a warm sea', ar: 'نور صافي على بحر دافي' },
  johannesburg: { en: 'Curfew before dawn', ar: 'حظر تجول قبل الفجر' },
  gaborone: { en: 'Edge of the salt pans', ar: 'طرف السبخة' },
  windhoek: { en: 'Sunset in a red canyon', ar: 'غروب في وادي أحمر' },
  cape_town: { en: 'Bright morning under the mountain', ar: 'صباح صافي تحت الجبل' },
};

/** What waits at each stage, whichever city holds it. */
const THREATS: ReadonlyArray<{ en: string; ar: string }> = [
  { en: 'First gates', ar: 'أول البوابات' },
  { en: 'Runners & barrels', ar: 'عدّاؤون وبراميل متفجرة' },
  { en: 'Sector Boss', ar: 'زعيم قطاع' },
  { en: 'Chargers & lane pressure', ar: 'مهاجمون وضغط مسارات' },
  { en: 'Liberation Boss', ar: 'زعيم تحرير' },
  { en: 'Bloaters debut', ar: 'ظهور المنفوخين' },
  { en: 'Tight lanes', ar: 'مسارات ضيقة' },
  { en: 'Sector Boss', ar: 'زعيم قطاع' },
  { en: 'Acid trails', ar: 'آثار حمض' },
  { en: 'Liberation Boss', ar: 'زعيم تحرير' },
  { en: 'Long sightlines', ar: 'مدى طويل' },
  { en: 'Armour walls', ar: 'جدران مدرعة' },
  { en: 'Sector Boss', ar: 'زعيم قطاع' },
  { en: 'Spitters & bloaters', ar: 'باصقون ومنفوخون' },
  { en: 'Chapter Boss', ar: 'زعيم الشابتر' },
];

export const CAMPAIGN_MAP: readonly CityCheckpointDef[] = CITIES.map((city) => {
  const [x, y, side] = PLACES[city.id];
  const scene = SCENES[city.id];
  const threat = THREATS[city.stage - 1];
  return {
    id: city.id,
    order: city.stage,
    stageNumber: city.stage,
    nameEn: city.nameEn,
    nameAr: city.nameAr,
    shortEn: city.shortEn,
    shortAr: city.shortAr,
    x,
    y,
    side,
    isBoss: city.boss === 'liberation',
    taglineEn: `${scene.en} · ${threat.en}`,
    taglineAr: `${scene.ar} · ${threat.ar}`,
  };
});
