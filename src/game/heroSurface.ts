/**
 * How the hero's body answers the light, part by part.
 *
 * In the 390 capture the hero read as pale grey plastic: the rig was one response over the whole
 * body - roughness 0.74, metalness 0.04 - which is a matte non-conductor, i.e. cloth. On a soldier
 * that means the chest plate, the helmet and the pauldrons reflect like fabric, so armour, cloth and
 * gloves all sit within a few values of each other and the eye reads one grey mass.
 *
 * The split is by mesh name, because that is the only thing the loaded model gives us. A name that
 * matches nothing keeps the old single response, so an unexpected rig cannot get worse than it was.
 */

export interface SurfaceResponse {
  roughness: number;
  metalness: number;
  /** Multiplier on the material's own map, so a plate keeps its texture and only its value moves. */
  tint: number;
}

/** Plates, helmet, pauldrons: a conductor with a tight highlight. */
const ARMOUR: SurfaceResponse = { roughness: 0.34, metalness: 0.62, tint: 1 };
/** Cloth, sleeves, gloves: no highlight at all, and darker than the plates around it. */
const FABRIC: SurfaceResponse = { roughness: 0.9, metalness: 0.02, tint: 0.7 };
/** Boots and belts: matte like cloth, darker still. */
const RUBBER: SurfaceResponse = { roughness: 0.72, metalness: 0.06, tint: 0.6 };
/** Nothing recognised: the single response the rig had before, kept so this cannot regress a rig. */
const NEUTRAL: SurfaceResponse = { roughness: 0.74, metalness: 0.04, tint: 1 };

const ARMOUR_TOKENS = /plate|armou?r|helm|pauldron|shoulder|knee|greave|gauntlet|chest|vest/;
const FABRIC_TOKENS = /cloth|fabric|suit|pants|trouser|shirt|sleeve|glove|hand|arm_|leg_|torso/;
const RUBBER_TOKENS = /boot|shoe|belt|strap|pouch|holster/;

export function heroSurfaceFor(meshName: string, heavy = false): SurfaceResponse {
  const name = (meshName || '').toLowerCase();
  let base = NEUTRAL;
  // Order matters: 'armour_glove' is a glove, so the darker, matte rule wins over the plate rule.
  if (RUBBER_TOKENS.test(name)) base = RUBBER;
  else if (FABRIC_TOKENS.test(name)) base = FABRIC;
  else if (ARMOUR_TOKENS.test(name)) base = ARMOUR;
  if (!heavy || base !== ARMOUR) return base;
  // The heavy hero's plates are the ones that have to catch the sun from across the road.
  return { ...base, roughness: 0.28, metalness: 0.7 };
}

/** The body value the rig had was pure white, which clips a pale map under a strong key. */
export function heroBodyTint(tint: number): number {
  const base = 0xe8e2d6;
  const scale = (v: number) => Math.max(0, Math.min(255, Math.round(v * tint)));
  const r = scale((base >> 16) & 0xff);
  const g = scale((base >> 8) & 0xff);
  const b = scale(base & 0xff);
  return (r << 16) | (g << 8) | b;
}
