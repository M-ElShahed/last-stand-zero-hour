/**
 * What each city's street is made of: its surface, its edges, what stands beside it and what lies ahead.
 *
 * The camera looks down at the road, so in a portrait frame the ground fills the lower half and only the
 * first few metres past the barrier are ever seen. A city is told apart by those: asphalt, dirt, cobbles
 * or salt, then sea, rock, field or shopfronts. This file is the list; `cityStreet.ts` builds from it.
 */

import type { CityId } from './cities';

export type Side = 'blocks' | 'sea' | 'field' | 'canyon' | 'port' | 'refinery';
export type TreeKind = 'palm' | 'broadleaf' | 'jacaranda' | 'acacia' | 'banana' | 'baobab';
export type FarShape = 'pyramids' | 'harbour' | 'sails' | 'hills' | 'skyline' | 'mesa' | 'mountain' | 'cranes' | 'refinery' | 'plain';

export interface RoadSpec {
  surface: 'asphalt' | 'concrete' | 'dirt' | 'cobble';
  base: string;
  /** Standing water, 0 to 6 pools a segment. */
  pools: number;
  roughness: number;
  edge: string | null;
  lane: string | null;
  /** Sand, earth or salt blown in from the sides, as an "r, g, b" string and a strength. */
  drift: { rgb: string; amount: number } | null;
  /** Shadows thrown across the road by what stands beside it. */
  shade: 'palm' | 'leaves' | 'walls' | null;
  litter: string[] | null;
}

export interface StreetSpec {
  road: RoadSpec;
  barrier: { style: 'jersey' | 'stone' | 'rail' | 'kerb'; base: string; stripe: string | null };
  verge: number;
  /** Open ground beyond the verge, for the sides that have any. */
  ground: string;
  left: Side;
  right: Side;
  /** One wall colour per block, taken in turn. */
  facade: { style: 'brick' | 'stucco'; colors: string[]; shutter: [string, string]; floors: [number, number] };
  trees: { kind: TreeKind; perSide: number } | null;
  lamps: number | null;
  cars: [number, number, number, number];
  /** A minibus taxi: body and stripe. Every one of these cities runs on them, each in its own colours. */
  minibus: [number, number] | null;
  kiosk: number | null;
  /** Things on fire, for the cities where the fight has been through already. */
  fires: boolean;
  signs: [string, string, string, string];
  signColors: [string, string];
  sky: {
    stops: [string, string, string, string];
    sun: { x: number; y: number; r: number; rgb: string } | null;
    clouds: string | null;
    far: FarShape;
    farColor: string;
    nearColor: string;
  };
}

export const STREETS: Record<CityId, StreetSpec> = {
  cairo: {
    road: { surface: 'asphalt', base: '#34373d', pools: 5, roughness: 0.95, edge: '#b8922e', lane: '#c9ccd0', drift: null, shade: null, litter: null },
    barrier: { style: 'jersey', base: '#6b675f', stripe: '#9c7a1f' },
    verge: 0x4a4844, ground: '#4a4844', left: 'blocks', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'brick', colors: ['#6d5847', '#74533f'], shutter: ['#2f4238', '#41332a'], floors: [9, 18] },
    trees: null, lamps: 0xff8a2b, cars: [0x8c8f94, 0x7a1f1c, 0xb9b3a4, 0x24384f],
    minibus: [0xd8d6cc, 0x2a5fa8], kiosk: 0xa8301f, fires: true,
    signs: ['قهوة الحرية', 'صيدلية الشفا', 'كشري السلطان', 'فول وطعمية'], signColors: ['#0f5a3c', '#8c1f16'],
    sky: { stops: ['#04070f', '#0a1426', '#1b2740', '#3d3035'], sun: { x: 222, y: 282, r: 15, rgb: '226, 236, 252' }, clouds: null, far: 'pyramids', farColor: '#141b2a', nearColor: '#080d17' },
  },
  alexandria: {
    road: { surface: 'asphalt', base: '#565b60', pools: 5, roughness: 0.8, edge: '#f0c02a', lane: '#e2e4e2', drift: null, shade: null, litter: null },
    barrier: { style: 'rail', base: '#f2f4f2', stripe: null },
    verge: 0xcabfa6, ground: '#8f8b80', left: 'sea', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#e8d8b4', '#d8c4a0', '#e4b890', '#c8d4d0'], shutter: ['#2a6a8a', '#3a7a5a'], floors: [10, 16] },
    trees: { kind: 'palm', perSide: 1 }, lamps: null, cars: [0xd2d4d2, 0xd9a514, 0x4a5a66, 0x7d2a26],
    minibus: [0xe6e4dc, 0x1f6f86], kiosk: 0x2b7a8c, fires: false,
    signs: ['سمك طازة', 'قهوة البحر', 'فندق الكورنيش', 'جيلاتي'], signColors: ['#14506b', '#1f6b5a'],
    sky: { stops: ['#2f7fc0', '#58a2d8', '#94c8e6', '#e2f0f4'], sun: null, clouds: '255, 255, 255', far: 'harbour', farColor: '#1f62a0', nearColor: '#d8bc88' },
  },
  khartoum: {
    road: { surface: 'asphalt', base: '#625f5b', pools: 0, roughness: 1, edge: '#d8c49a', lane: '#d8c8a8', drift: { rgb: '196, 164, 118', amount: 0.6 }, shade: null, litter: null },
    barrier: { style: 'jersey', base: '#b0a48e', stripe: null },
    verge: 0xb09a74, ground: '#b89a6c', left: 'blocks', right: 'field',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#c8a47a', '#d8c4a0', '#a88460'], shutter: ['#3f6a72', '#6b4a2e'], floors: [4, 7] },
    trees: { kind: 'palm', perSide: 1 }, lamps: null, cars: [0xc7b79a, 0xd9a514, 0x8a7a62, 0xb8a888],
    minibus: [0xd8c8a4, 0x3a7a4a], kiosk: 0x4a7a86, fires: false,
    signs: ['مطعم النيل', 'شاي وقهوة', 'بقالة البركة', 'صيدلية'], signColors: ['#1f5f6b', '#7a3a1c'],
    sky: { stops: ['#7f98a8', '#a8aca4', '#ccba98', '#dcc8a0'], sun: { x: 300, y: 360, r: 13, rgb: '255, 236, 200' }, clouds: '222, 200, 160', far: 'plain', farColor: '#b8a27c', nearColor: '#a48c64' },
  },
  nairobi: {
    road: { surface: 'concrete', base: '#5f6668', pools: 6, roughness: 0.55, edge: '#e0b52e', lane: '#d6dadb', drift: null, shade: null, litter: ['#4c6a34', '#7a7a34'] },
    barrier: { style: 'rail', base: '#8d979a', stripe: null },
    verge: 0x55604f, ground: '#45602f', left: 'field', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#7f8a8a', '#6b7f78'], shutter: ['#365a6b', '#7a4a34'], floors: [9, 17] },
    trees: { kind: 'acacia', perSide: 1 }, lamps: null, cars: [0x3f4a52, 0xc9ccc9, 0x6b1f22, 0x2b5a4a],
    minibus: [0x5b2a8c, 0xf2c21a], kiosk: 0x2f7a3c, fires: false,
    signs: ['NYAMA CHOMA', 'MATATU STAGE', 'DUKA LA DAWA', 'CHAI MOTO'], signColors: ['#1c6b34', '#8c2a1c'],
    sky: { stops: ['#2f3b42', '#43535a', '#5f7075', '#8a9a9b'], sun: null, clouds: '58, 72, 78', far: 'skyline', farColor: '#55666c', nearColor: '#415256' },
  },
  johannesburg: {
    road: { surface: 'asphalt', base: '#3f3d48', pools: 1, roughness: 0.9, edge: '#d8d6e0', lane: '#d8d6e0', drift: null, shade: null, litter: ['#8a8694', '#5a5664'] },
    barrier: { style: 'jersey', base: '#77727e', stripe: '#a8332a' },
    verge: 0x4d4a55, ground: '#4d4a55', left: 'blocks', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'brick', colors: ['#7a4a40', '#5d5866'], shutter: ['#34323e', '#4a3438'], floors: [12, 20] },
    trees: null, lamps: 0xdfe8ff, cars: [0xe6e6ea, 0x2a2c36, 0x8a2320, 0x5a5e6c],
    minibus: [0xf0f0ee, 0x2a8a4a], kiosk: 0xb84a1c, fires: true,
    signs: ['SPAZA SHOP', 'TAXI RANK', 'PANEL BEATERS', 'HOT CHIPS'], signColors: ['#a8241c', '#1f3f7a'],
    sky: { stops: ['#1d1b38', '#3a3260', '#7a5278', '#e0846a'], sun: null, clouds: '196, 112, 118', far: 'skyline', farColor: '#3c3150', nearColor: '#241f36' },
  },
  kampala: {
    road: { surface: 'asphalt', base: '#5b544c', pools: 3, roughness: 0.9, edge: null, lane: '#e6dcc4', drift: { rgb: '164, 82, 42', amount: 0.85 }, shade: 'leaves', litter: ['#6b8a34', '#a8862e'] },
    barrier: { style: 'kerb', base: '#a88a6a', stripe: null },
    verge: 0xa5532c, ground: '#a5552d', left: 'field', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#d9a84a', '#6f9a86', '#c46a4a'], shutter: ['#7a3a22', '#2f5a6b'], floors: [4, 8] },
    trees: { kind: 'banana', perSide: 3 }, lamps: null, cars: [0xe0dccc, 0x3a5a7a, 0x9a2a1c, 0xc4a04a],
    minibus: [0xf0eee4, 0x2a56a8], kiosk: 0xe0b01c, fires: false,
    signs: ['CHAPATI & CHAI', 'BODA STAGE', 'PHARMACY', 'FRESH MATOOKE'], signColors: ['#c4341c', '#1f6b3a'],
    sky: { stops: ['#8fb4c4', '#c4d0b8', '#f0dca0', '#ffecbc'], sun: { x: 316, y: 372, r: 16, rgb: '255, 248, 214' }, clouds: '255, 244, 214', far: 'hills', farColor: '#9aa86a', nearColor: '#6f8a48' },
  },
  kigali: {
    road: { surface: 'asphalt', base: '#5a6062', pools: 2, roughness: 0.85, edge: '#eef0ec', lane: '#eef0ec', drift: null, shade: null, litter: ['#5f8a3c'] },
    barrier: { style: 'kerb', base: '#e4e4de', stripe: '#2f3436' },
    verge: 0x5f8a44, ground: '#4f8a34', left: 'field', right: 'field',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#d8d4c4', '#b8846a'], shutter: ['#5a3a2a', '#3a5a4a'], floors: [4, 7] },
    trees: { kind: 'broadleaf', perSide: 2 }, lamps: null, cars: [0xf0f0ec, 0x4a6a7a, 0x2f3a3a, 0xa83a2a],
    minibus: [0xf2f2ee, 0x2a8ab0], kiosk: 0x2a7ab0, fires: false,
    signs: ['IKAWA COFFEE', 'ISOKO', 'AMATA', 'UMUGATI'], signColors: ['#1f6b8a', '#2f6b34'],
    sky: { stops: ['#b4cac8', '#c8dad4', '#dce8e0', '#eef4ee'], sun: null, clouds: '248, 252, 248', far: 'hills', farColor: '#a4bfae', nearColor: '#7fa388' },
  },
  dar_es_salaam: {
    road: { surface: 'concrete', base: '#a8a498', pools: 0, roughness: 0.95, edge: '#e8b41c', lane: '#f2f0e8', drift: { rgb: '226, 206, 164', amount: 0.45 }, shade: 'palm', litter: null },
    barrier: { style: 'jersey', base: '#d0ccc0', stripe: '#e0a81c' },
    verge: 0xb8b2a2, ground: '#d8c79a', left: 'port', right: 'sea',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#f0ead8', '#9ac4c4'], shutter: ['#2a6a7a', '#7a4a2a'], floors: [5, 9] },
    trees: { kind: 'palm', perSide: 1 }, lamps: null, cars: [0xf4f4f0, 0xe0a81c, 0x2a6a8a, 0xb83a2a],
    minibus: [0xf4f2ea, 0x8a3aa8], kiosk: 0x2a9a9a, fires: false,
    signs: ['SAMAKI', 'BANDARI', 'CHAI & VITUMBUA', 'MADAFU'], signColors: ['#0f6a7a', '#c44a1c'],
    sky: { stops: ['#2a8fcc', '#4fadda', '#8fd0e8', '#d4eff4'], sun: null, clouds: '255, 255, 255', far: 'cranes', farColor: '#5a8494', nearColor: '#3f9ab0' },
  },
  lusaka: {
    road: { surface: 'dirt', base: '#a35a36', pools: 0, roughness: 1, edge: null, lane: null, drift: { rgb: '196, 122, 76', amount: 0.7 }, shade: null, litter: ['#c89a5a', '#7a4024'] },
    barrier: { style: 'kerb', base: '#8a4a2c', stripe: null },
    verge: 0x9c5230, ground: '#b08a4e', left: 'field', right: 'field',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'brick', colors: ['#a85a3a', '#c4a47a'], shutter: ['#3a5a5a', '#5a3a2a'], floors: [4, 6] },
    trees: { kind: 'acacia', perSide: 2 }, lamps: null, cars: [0xe8e0d0, 0xc4621c, 0x5a6a5a, 0xd8c8a8],
    minibus: [0x2a5ab0, 0xf0f0ea], kiosk: 0xc4621c, fires: false,
    signs: ['NSHIMA', 'TYRE REPAIR', 'COPPER DEPOT', 'COLD DRINKS'], signColors: ['#a84a1c', '#2a5a3a'],
    sky: { stops: ['#7fb0cc', '#a4c4d2', '#d4d2c4', '#ecd4b0'], sun: null, clouds: '250, 244, 234', far: 'plain', farColor: '#b49a78', nearColor: '#a07a50' },
  },
  harare: {
    road: { surface: 'asphalt', base: '#4c5158', pools: 1, roughness: 0.9, edge: '#eadfe8', lane: '#eadfe8', drift: null, shade: 'leaves', litter: ['#a888cc', '#8a9a4a', '#b8a060', '#9478bc'] },
    barrier: { style: 'stone', base: '#a8988e', stripe: null },
    verge: 0x7f9450, ground: '#64883c', left: 'field', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#d8b8a0', '#c4ae9c'], shutter: ['#5a3a5a', '#3a5a4a'], floors: [6, 11] },
    trees: { kind: 'jacaranda', perSide: 2 }, lamps: null, cars: [0xe4dce0, 0x3a3a5a, 0x8a2a3a, 0xb8a8a0],
    minibus: [0xf0ecea, 0xc4341c], kiosk: 0x2a7a5a, fires: false,
    signs: ['SADZA', 'TUCK SHOP', 'KOMBI RANK', 'FLOWERS'], signColors: ['#1f5a3a', '#a82a3a'],
    sky: { stops: ['#3f86c8', '#7ab4dc', '#c8dce0', '#fbe4bc'], sun: { x: 206, y: 382, r: 18, rgb: '255, 232, 190' }, clouds: '255, 224, 180', far: 'skyline', farColor: '#a4a8a8', nearColor: '#7f8a80' },
  },
  gaborone: {
    road: { surface: 'dirt', base: '#a8885c', pools: 0, roughness: 1, edge: null, lane: null, drift: { rgb: '226, 212, 180', amount: 0.42 }, shade: null, litter: ['#d8b868', '#7a6440'] },
    barrier: { style: 'rail', base: '#8a765a', stripe: null },
    verge: 0xb09460, ground: '#c0a058', left: 'field', right: 'field',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#dccfb4', '#b89a78'], shutter: ['#3a6a7a', '#6a4a2a'], floors: [3, 5] },
    trees: { kind: 'baobab', perSide: 1 }, lamps: null, cars: [0xe8e4d8, 0x8a7a5a, 0x4a6a7a, 0xc4b48a],
    minibus: [0xf0eee6, 0x3a8ab8], kiosk: 0x3a8ab8, fires: false,
    signs: ['SESWAA GRILL', 'WATER', 'FUEL', 'TUCK SHOP'], signColors: ['#1f6a94', '#8a5a1c'],
    sky: { stops: ['#2f86c4', '#62aad8', '#a8d0e0', '#ecdcb0'], sun: null, clouds: '255, 255, 255', far: 'plain', farColor: '#f0ead8', nearColor: '#b89a5c' },
  },
  windhoek: {
    road: { surface: 'asphalt', base: '#7a6660', pools: 0, roughness: 1, edge: '#e0a848', lane: '#e8cca4', drift: { rgb: '190, 96, 52', amount: 0.75 }, shade: 'walls', litter: ['#8a4a30', '#b8683c'] },
    barrier: { style: 'rail', base: '#8a7468', stripe: null },
    verge: 0x9a4e30, ground: '#a85a36', left: 'canyon', right: 'canyon',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#c48a5a', '#a86a48'], shutter: ['#4a3a3a', '#3a5a5a'], floors: [4, 6] },
    trees: null, lamps: null, cars: [0xd8c4a8, 0x5a3a30, 0x8a9a94, 0xb8441c],
    minibus: null, kiosk: null, fires: false,
    signs: ['KAPANA', 'BILTONG', 'LAST FUEL', 'PADSTAL'], signColors: ['#8a2a14', '#2a4a5a'],
    sky: { stops: ['#5a5a94', '#b8707a', '#f0904e', '#ffc870'], sun: { x: 256, y: 376, r: 24, rgb: '255, 236, 170' }, clouds: '255, 160, 96', far: 'mesa', farColor: '#a4543c', nearColor: '#7a3626' },
  },
  maputo: {
    road: { surface: 'cobble', base: '#a5794f', pools: 0, roughness: 0.95, edge: null, lane: null, drift: { rgb: '232, 206, 160', amount: 0.4 }, shade: 'palm', litter: ['#c44a3a', '#e07a5a'] },
    barrier: { style: 'stone', base: '#e8dcc4', stripe: null },
    verge: 0xd8c4a4, ground: '#d8c4a0', left: 'blocks', right: 'sea',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#e8a07a', '#8ac4b8', '#f0d890', '#e8b4b0'], shutter: ['#f0ead8', '#2a5a6a'], floors: [6, 10] },
    trees: { kind: 'palm', perSide: 2 }, lamps: null, cars: [0xf0e8d8, 0x3a8a9a, 0xd85a3a, 0xe8c45a],
    minibus: [0xf4f0e4, 0x2a9a6a], kiosk: 0xd85a3a, fires: false,
    signs: ['PASTELARIA', 'PEIXE FRESCO', 'FARMÁCIA', 'CAFÉ DO MAR'], signColors: ['#1f7a7a', '#c4441c'],
    sky: { stops: ['#5aa4cc', '#8fc4d8', '#f0dcc0', '#ffdcac'], sun: null, clouds: '255, 236, 214', far: 'sails', farColor: '#5f9cae', nearColor: '#4a8a9c' },
  },
  luanda: {
    road: { surface: 'concrete', base: '#54504a', pools: 4, roughness: 0.75, edge: '#c49a24', lane: null, drift: { rgb: '20, 18, 16', amount: 0.75 }, shade: null, litter: ['#22201e', '#8a7a5a'] },
    barrier: { style: 'jersey', base: '#6a645a', stripe: '#c49a24' },
    verge: 0x4a443c, ground: '#4a443a', left: 'refinery', right: 'refinery',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#7a6a58', '#5a5a54'], shutter: ['#3a3a34', '#5a3a24'], floors: [6, 9] },
    trees: null, lamps: 0xffb14a, cars: [0x8a8274, 0xc4621c, 0x4a4a44, 0x9a8a6a],
    minibus: [0x3aa0d8, 0xf0f0ea], kiosk: null, fires: true,
    signs: ['PERIGO', 'COMBUSTÍVEL', 'SAÍDA', 'NÃO FUMAR'], signColors: ['#a8241c', '#8a6a10'],
    sky: { stops: ['#1c1614', '#3a2a24', '#7a4a30', '#d87a34'], sun: null, clouds: '30, 24, 22', far: 'refinery', farColor: '#3a2820', nearColor: '#1e1612' },
  },
  cape_town: {
    road: { surface: 'cobble', base: '#6e7076', pools: 1, roughness: 0.85, edge: null, lane: null, drift: null, shade: 'walls', litter: ['#8a9a5a'] },
    barrier: { style: 'stone', base: '#d4d4d0', stripe: null },
    verge: 0xa4a4a2, ground: '#8a8f7a', left: 'blocks', right: 'blocks',
    /** One wall colour per block, taken in turn. */
  facade: { style: 'stucco', colors: ['#e0567a', '#3aa4a0', '#f0c040', '#4a7ac4', '#8ac45a'], shutter: ['#f4f4f0', '#f4f4f0'], floors: [4, 6] },
    trees: { kind: 'broadleaf', perSide: 1 }, lamps: null, cars: [0xf4f4f4, 0x2a5a8a, 0xe0b43a, 0x3a3e46],
    minibus: [0xf4f4f2, 0xc43a2a], kiosk: 0x2a6ab0, fires: false,
    signs: ['KOEKSISTERS', 'FISH & CHIPS', 'BO-KAAP CAFÉ', 'SPICES'], signColors: ['#1f4a7a', '#a8241c'],
    sky: { stops: ['#3a7ab4', '#6aa4d0', '#a8cce4', '#dcecf4'], sun: null, clouds: '255, 255, 255', far: 'mountain', farColor: '#6a7e94', nearColor: '#8aa0ac' },
  },
};
