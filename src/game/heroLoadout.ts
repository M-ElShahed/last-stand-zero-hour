/**
 * What each hero wears over the body they shipped with, as data a test can read.
 *
 * The five bodies came from three different sources: one is a soldier, two are casual avatars in
 * street clothes, one is a cartoon and one was an untextured mannequin. Kit is what makes them one
 * squad, and a silhouette of their own is what keeps them five people: the combat camera sees a hero
 * from behind and above, so every hero differs in headgear and in what they carry on their back.
 */
import type { HeroId } from './data';

export type HeadgearId = 'none' | 'cap' | 'helmet' | 'heavy';
export type BackpackId = 'assault' | 'rifleCase' | 'ammo' | 'medic' | 'charges';

export interface HeroLoadout {
  headgear: HeadgearId;
  headset: boolean;
  goggles: boolean;
  backpack: BackpackId;
  /** A plate carrier cut from the hero's own torso. The soldier's body already has one. */
  carrier: boolean;
  /** Bare arms get sleeves, bare hands get gloves, trainers get boots. */
  sleeves: boolean;
  gloves: boolean;
  boots: boolean;
  scarf: boolean;
  /** Layered shoulder, thigh and chest armour. */
  heavyPlates: boolean;
  /** Cartoon hair that would stand outside a helmet. */
  trimHair: boolean;
  colors: {
    /** Carrier, straps and pouches. */
    webbing: number;
    pouch: number;
    /** Helmet, pads and plates. */
    shell: number;
    sleeve: number;
    leather: number;
    accent: number;
  };
}

export const HERO_LOADOUTS: Record<HeroId, HeroLoadout> = {
  marcus: {
    headgear: 'none', headset: false, goggles: false, backpack: 'assault', carrier: false,
    sleeves: false, gloves: false, boots: false, scarf: false, heavyPlates: false, trimHair: false,
    colors: { webbing: 0x6f6a58, pouch: 0x5d5a4b, shell: 0x8d938f, sleeve: 0x6f7470, leather: 0x2c2a27, accent: 0xf59e0b },
  },
  elena: {
    headgear: 'cap', headset: true, goggles: false, backpack: 'rifleCase', carrier: true,
    sleeves: true, gloves: true, boots: true, scarf: true, heavyPlates: false, trimHair: false,
    colors: { webbing: 0x39485a, pouch: 0x2f3c4b, shell: 0x2c3743, sleeve: 0x55626f, leather: 0x24262a, accent: 0x5fa8cf },
  },
  tarek: {
    headgear: 'heavy', headset: false, goggles: false, backpack: 'ammo', carrier: false,
    sleeves: false, gloves: false, boots: false, scarf: false, heavyPlates: true, trimHair: false,
    colors: { webbing: 0x3a3532, pouch: 0x48403a, shell: 0x5a5350, sleeve: 0x3b3836, leather: 0x201e1d, accent: 0xb3302a },
  },
  sara: {
    headgear: 'helmet', headset: true, goggles: false, backpack: 'medic', carrier: true,
    sleeves: true, gloves: true, boots: true, scarf: false, heavyPlates: false, trimHair: true,
    colors: { webbing: 0x3d5749, pouch: 0x34493e, shell: 0xa9b0a4, sleeve: 0x5e6b5e, leather: 0x2b2a26, accent: 0x18a874 },
  },
  nour: {
    headgear: 'helmet', headset: false, goggles: true, backpack: 'charges', carrier: true,
    sleeves: true, gloves: true, boots: true, scarf: true, heavyPlates: false, trimHair: false,
    colors: { webbing: 0x8b7048, pouch: 0x755c3a, shell: 0x9a8258, sleeve: 0x6d6450, leather: 0x4a3524, accent: 0xe4581c },
  },
};
