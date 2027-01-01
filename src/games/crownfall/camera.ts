/**
 * Crownfall battle camera: high, steady, looking down the road at about 55 degrees, the way a
 * horde-defense board reads best on a phone. It follows the hero softly and never shakes.
 *
 * Pure math, no three.js, so the framing rules can be tested directly.
 */

export const CF_CAMERA_PITCH_DEG = 55;
export const CF_CAMERA_FOV = 50;

export interface CfCameraPose {
  x: number;
  y: number;
  z: number;
  lookX: number;
  lookZ: number;
}

export interface CfCameraInput {
  aspect: number;
  heroX: number;
  heroZ: number;
  keepX: number;
  keepZ: number;
  /** Half the width of the ground the roads and pads use. */
  fieldHalfWidth: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Where the camera wants to be this frame. The engine eases toward it. */
export function cfCameraPose(input: CfCameraInput): CfCameraPose {
  const pitch = (CF_CAMERA_PITCH_DEG * Math.PI) / 180;
  const tanHalfV = Math.tan(((CF_CAMERA_FOV / 2) * Math.PI) / 180);
  // Back off until most of the field's width fits; the rest is covered by following the hero sideways.
  const tanHalfH = tanHalfV * Math.max(0.4, input.aspect);
  const distance = clamp((input.fieldHalfWidth * 0.82) / tanHalfH, 24, 34);
  const height = distance * Math.sin(pitch);
  const back = distance * Math.cos(pitch);
  // The keep sits low on the screen so the road gets the room. The view follows the hero up the
  // road only as far as keeps the keep inside the bottom edge (3 degrees spare).
  const nearEdge = pitch + ((CF_CAMERA_FOV / 2 - 3) * Math.PI) / 180;
  const minLookZ = input.keepZ - (back - height / Math.tan(nearEdge));
  const lookZ = Math.max(minLookZ, Math.min(input.heroZ - 2.5, input.keepZ - 9.5));
  const lookX = clamp(input.keepX + (input.heroX - input.keepX) * 0.45, -input.fieldHalfWidth * 0.5, input.fieldHalfWidth * 0.5);
  return {
    x: lookX,
    y: height,
    z: lookZ + back,
    lookX,
    lookZ,
  };
}
