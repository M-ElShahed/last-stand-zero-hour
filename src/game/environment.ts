import * as THREE from 'three';
import { mergeStaticByMaterial } from './segmentMerge';
import { tileTexture } from './surfaceTiles';
import { daylightCssColor } from './daylight';
import { OUTPOST_MATERIALS, OUTPOST_PROPS, type OutpostProp } from './lobbyFrame';
import {
  HORIZON_LAYERS,
  LOBBY_CLOUDS,
  LOBBY_SKY,
  LOBBY_SKY_GROUND,
  LOBBY_SKY_STOPS,
  WIDEST_PORTRAIT_HALF_WIDTH,
  blockRooftop,
  blockWindows,
  cloudPosition,
  horizonBlocks,
  type HorizonBlock,
  type RooftopDetail,
  type WindowPane,
} from './lobbyHorizon';
import { BARRIER_PROFILE, POLE_PROFILE, ROAD_PROFILE, ROAD_PROFILE_WET, SIDEWALK_PROFILE } from './roadMaterials';
import type { CityId } from './cities';
import { modelStore } from './modelLoader';

export interface CityVisualTheme {
  gantryTitle: string;
  gantrySubtitle: string;
  gantryBg: string;
  gantryAccent: string;
  billboardTitle: string;
  billboardSub: string;
  skyTop: string;
  skyMid: string;
  skyLow: string;
  skyHorizon: string;
  skyGround: string;
  wetAsphalt: boolean;
  sunGlowColor: string;
  pyramids: boolean;
  searchlights: boolean;
}

const CITY_VISUALS: Record<CityId, CityVisualTheme> = {
  cairo: {
    gantryTitle: 'CAIRO RING RD • SECTOR 1',
    gantrySubtitle: '▲ LIBERATION CORRIDOR ▲',
    gantryBg: '#1c1917',
    gantryAccent: '#fbbf24',
    billboardTitle: 'CAIRO EVAC',
    billboardSub: 'GIZA SAFE ZONE',
    skyTop: '#1e3254',
    skyMid: '#435b82',
    skyLow: '#c27b56',
    skyHorizon: '#f5b064',
    skyGround: '#5c4742',
    wetAsphalt: false,
    sunGlowColor: 'rgba(255, 240, 195, 0.92)',
    pyramids: true,
    searchlights: false,
  },
  alexandria: {
    gantryTitle: 'ALEXANDRIA PORT • CORNICHE',
    gantrySubtitle: '⚠ COASTAL BREACH ⚠',
    gantryBg: '#0f172a',
    gantryAccent: '#38bdf8',
    billboardTitle: 'ALEX HARBOR',
    billboardSub: 'SEA GATE OPEN',
    skyTop: '#1e293b',
    skyMid: '#475569',
    skyLow: '#64748b',
    skyHorizon: '#94a3b8',
    skyGround: '#334155',
    wetAsphalt: true,
    sunGlowColor: 'rgba(186, 230, 253, 0.55)',
    pyramids: false,
    searchlights: false,
  },
  khartoum: {
    gantryTitle: 'KHARTOUM NILE BRIDGE',
    gantrySubtitle: '⚠ SANDSTORM AMBUSH ⚠',
    gantryBg: '#2b160d',
    gantryAccent: '#fb923c',
    billboardTitle: 'NILE CROSSING',
    billboardSub: 'HOLD THE BRIDGE',
    skyTop: '#2c1810',
    skyMid: '#6b3420',
    skyLow: '#b4532a',
    skyHorizon: '#ea8c55',
    skyGround: '#4a2c20',
    wetAsphalt: false,
    sunGlowColor: 'rgba(253, 186, 116, 0.72)',
    pyramids: false,
    searchlights: false,
  },
  nairobi: {
    gantryTitle: 'NAIROBI OVERPASS • RAIN',
    gantrySubtitle: '⚠ HIGH PRESSURE ZONE ⚠',
    gantryBg: '#0c1528',
    gantryAccent: '#60a5fa',
    billboardTitle: 'NAIROBI HUB',
    billboardSub: 'STORM DEFENSE',
    skyTop: '#0b132b',
    skyMid: '#1d3557',
    skyLow: '#334e68',
    skyHorizon: '#486581',
    skyGround: '#1a2433',
    wetAsphalt: true,
    sunGlowColor: 'rgba(96, 165, 250, 0.45)',
    pyramids: false,
    searchlights: false,
  },
  johannesburg: {
    gantryTitle: 'JOHANNESBURG CITADEL',
    gantrySubtitle: '★ LIBERATION FINALE ★',
    gantryBg: '#1c0f14',
    gantryAccent: '#f87171',
    billboardTitle: 'CITADEL GATE',
    billboardSub: 'BOSS SECTOR',
    skyTop: '#070a12',
    skyMid: '#111827',
    skyLow: '#2b1720',
    skyHorizon: '#4c1d24',
    skyGround: '#11131a',
    wetAsphalt: false,
    sunGlowColor: 'rgba(248, 113, 113, 0.42)',
    pyramids: false,
    searchlights: true,
  },
  kampala: {
    gantryTitle: 'KAMPALA FLOODWAY • SECTOR 6',
    gantrySubtitle: '▲ FLOODWAY LINE ▲',
    gantryBg: '#1c1917',
    gantryAccent: '#f59e0b',
    billboardTitle: 'KAMPALA EVAC',
    billboardSub: 'NAKIVALE SAFE ZONE',
    skyTop: '#3a2f3f',
    skyMid: '#5c4a52',
    skyLow: '#b98a63',
    skyHorizon: '#f0c089',
    skyGround: '#6b5646',
    wetAsphalt: false,
    sunGlowColor: 'rgba(255, 226, 178, 0.85)',
    pyramids: false,
    searchlights: false,
  },
  kigali: {
    gantryTitle: 'KIGALI RIDGELINE • SECTOR 7',
    gantrySubtitle: '▲ RIDGE LINE ▲',
    gantryBg: '#1c1917',
    gantryAccent: '#fbbf24',
    billboardTitle: 'KIGALI EVAC',
    billboardSub: 'NYARUGENGE SAFE ZONE',
    skyTop: '#20293c',
    skyMid: '#4a4256',
    skyLow: '#c08a5a',
    skyHorizon: '#f2b878',
    skyGround: '#5a4a3a',
    wetAsphalt: false,
    sunGlowColor: 'rgba(255, 214, 160, 0.88)',
    pyramids: false,
    searchlights: false,
  },
  dar_es_salaam: {
    gantryTitle: 'DAR ES SALAAM DOCKS • SECTOR 8',
    gantrySubtitle: '▲ HARBOUR SPAN ▲',
    gantryBg: '#0f172a',
    gantryAccent: '#22d3ee',
    billboardTitle: 'DAR EVAC',
    billboardSub: 'KIVUKONI SAFE ZONE',
    skyTop: '#122b40',
    skyMid: '#2c4a5e',
    skyLow: '#7aa8b8',
    skyHorizon: '#bfe6ef',
    skyGround: '#3f5a5e',
    wetAsphalt: true,
    sunGlowColor: 'rgba(196, 236, 246, 0.9)',
    pyramids: false,
    searchlights: true,
  },
  lusaka: {
    gantryTitle: 'LUSAKA COPPER RD • SECTOR 9',
    gantrySubtitle: '▲ COPPER LINE ▲',
    gantryBg: '#111827',
    gantryAccent: '#38bdf8',
    billboardTitle: 'LUSAKA EVAC',
    billboardSub: 'KABWATA SAFE ZONE',
    skyTop: '#1b2a44',
    skyMid: '#3a4a66',
    skyLow: '#8a93a8',
    skyHorizon: '#c7d2e4',
    skyGround: '#4b5468',
    wetAsphalt: true,
    sunGlowColor: 'rgba(214, 230, 255, 0.9)',
    pyramids: false,
    searchlights: true,
  },
  harare: {
    gantryTitle: 'HARARE SKYLINE • SECTOR 10',
    gantrySubtitle: '▲ LIBERATION CORRIDOR ▲',
    gantryBg: '#0b1020',
    gantryAccent: '#a78bfa',
    billboardTitle: 'HARARE EVAC',
    billboardSub: 'AVONDALE SAFE ZONE',
    skyTop: '#0d1226',
    skyMid: '#232c4a',
    skyLow: '#6d4fa8',
    skyHorizon: '#c4a2ff',
    skyGround: '#2f3b5c',
    wetAsphalt: false,
    sunGlowColor: 'rgba(214, 196, 255, 0.92)',
    pyramids: false,
    searchlights: true,
  },
  gaborone: {
    gantryTitle: 'GABORONE SALT PAN • SECTOR 11',
    gantrySubtitle: '▲ PAN LINE ▲',
    gantryBg: '#111827',
    gantryAccent: '#fbbf24',
    billboardTitle: 'GABORONE EVAC',
    billboardSub: 'KGALE SAFE ZONE',
    skyTop: '#1d2c42',
    skyMid: '#465468',
    skyLow: '#a89a86',
    skyHorizon: '#e8dcc4',
    skyGround: '#556070',
    wetAsphalt: false,
    sunGlowColor: 'rgba(255, 240, 210, 0.9)',
    pyramids: false,
    searchlights: false,
  },
  windhoek: {
    gantryTitle: 'WINDHOEK CANYON • SECTOR 12',
    gantrySubtitle: '▲ CANYON LINE ▲',
    gantryBg: '#1c1917',
    gantryAccent: '#f97316',
    billboardTitle: 'WINDHOEK EVAC',
    billboardSub: 'KATUTURA SAFE ZONE',
    skyTop: '#26314a',
    skyMid: '#5a4f44',
    skyLow: '#c08a63',
    skyHorizon: '#f0b98a',
    skyGround: '#6a5a4a',
    wetAsphalt: false,
    sunGlowColor: 'rgba(255, 216, 176, 0.9)',
    pyramids: false,
    searchlights: false,
  },
  maputo: {
    gantryTitle: 'MAPUTO WATERFRONT • SECTOR 13',
    gantrySubtitle: '▲ COASTAL SPAN ▲',
    gantryBg: '#0f172a',
    gantryAccent: '#93c5fd',
    billboardTitle: 'MAPUTO EVAC',
    billboardSub: 'BAIXA SAFE ZONE',
    skyTop: '#1a2c46',
    skyMid: '#5c6f86',
    skyLow: '#9fb4c8',
    skyHorizon: '#dbe9f5',
    skyGround: '#7c8ea3',
    wetAsphalt: true,
    sunGlowColor: 'rgba(226, 240, 255, 0.92)',
    pyramids: false,
    searchlights: true,
  },
  luanda: {
    gantryTitle: 'LUANDA REFINERY • SECTOR 14',
    gantrySubtitle: '▲ REFINERY LINE ▲',
    gantryBg: '#111827',
    gantryAccent: '#c084fc',
    billboardTitle: 'LUANDA EVAC',
    billboardSub: 'INGOMBOTA SAFE ZONE',
    skyTop: '#1e2a3f',
    skyMid: '#48525f',
    skyLow: '#8b93a3',
    skyHorizon: '#cfd6e2',
    skyGround: '#5b6472',
    wetAsphalt: true,
    sunGlowColor: 'rgba(226, 226, 245, 0.9)',
    pyramids: false,
    searchlights: false,
  },
  cape_town: {
    gantryTitle: 'CAPE TOWN CITADEL • SECTOR 15',
    gantrySubtitle: '▲ FINAL STAND ▲',
    gantryBg: '#0b1220',
    gantryAccent: '#f87171',
    billboardTitle: 'CAPE TOWN EVAC',
    billboardSub: 'TABLE BAY SAFE ZONE',
    skyTop: '#121b2b',
    skyMid: '#39434f',
    skyLow: '#6f7a8c',
    skyHorizon: '#b9c4d4',
    skyGround: '#4a5568',
    wetAsphalt: false,
    sunGlowColor: 'rgba(226, 232, 240, 0.9)',
    pyramids: false,
    searchlights: true,
  },
};

export function getCityVisualTheme(cityId?: CityId): CityVisualTheme | null {
  return cityId ? CITY_VISUALS[cityId] : null;
}

/**
 * Generates a lightweight procedural IBL environment map via PMREMGenerator
 * so PBR metallic armor, visors, weapons, vehicles, and asphalt pop realistically
 * with zero runtime frame cost.
 */
export function createProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x28354a);

  // Warm upper sun panel
  const sunPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd2a1, side: THREE.DoubleSide })
  );
  sunPanel.position.set(12, 16, 10);
  sunPanel.lookAt(0, 0, 0);
  envScene.add(sunPanel);

  // Cool sky fill panel
  const skyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshBasicMaterial({ color: 0x7cb7ff, side: THREE.DoubleSide })
  );
  skyPanel.position.set(-14, 14, -8);
  skyPanel.lookAt(0, 0, 0);
  envScene.add(skyPanel);

  // Horizon amber rim strip
  const horizonPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 6),
    new THREE.MeshBasicMaterial({ color: 0xff9b66, side: THREE.DoubleSide })
  );
  horizonPanel.position.set(0, 3, -18);
  horizonPanel.lookAt(0, 0, 0);
  envScene.add(horizonPanel);

  // Ground bounce plane
  const groundPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({ color: 0x3a3f4a, side: THREE.DoubleSide })
  );
  groundPanel.rotation.x = -Math.PI / 2;
  groundPanel.position.y = -8;
  envScene.add(groundPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Rich horizon sky + distant ruined city skyline backdrop rendered at the far end of the highway.
 */
export function createSkyBackdrop(actId: number, cityId?: CityId): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cityTheme = getCityVisualTheme(cityId);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (cityTheme) {
    // Authored for the old dusk look; lifted to daylight so the top of the frame is not a dark band
    // under a midday sun. Hue is preserved, so each city keeps its identity.
    grad.addColorStop(0.0, daylightCssColor(cityTheme.skyTop));
    grad.addColorStop(0.34, daylightCssColor(cityTheme.skyMid));
    grad.addColorStop(0.62, daylightCssColor(cityTheme.skyLow));
    grad.addColorStop(0.8, daylightCssColor(cityTheme.skyHorizon));
    grad.addColorStop(1.0, daylightCssColor(cityTheme.skyGround));
  } else if (actId === 1) {
    // Cinematic Golden Hour sunset
    grad.addColorStop(0.0, '#1e3254');
    grad.addColorStop(0.32, '#435b82');
    grad.addColorStop(0.6, '#b8765b');
    grad.addColorStop(0.78, '#f0a663');
    grad.addColorStop(1.0, '#5c4742');
  } else if (actId === 2) {
    // Neon Rainy Downtown dusk
    grad.addColorStop(0.0, '#091124');
    grad.addColorStop(0.4, '#132847');
    grad.addColorStop(0.72, '#1f496b');
    grad.addColorStop(0.88, '#2c5875');
    grad.addColorStop(1.0, '#182942');
  } else {
    // Quarantine industrial haze
    grad.addColorStop(0.0, '#0a0f18');
    grad.addColorStop(0.55, '#192233');
    grad.addColorStop(0.82, '#3d1c24');
    grad.addColorStop(1.0, '#131a26');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Glowing sun / moon orb
  if (cityTheme) {
    const sunGrad = ctx.createRadialGradient(256, 332, 10, 256, 332, 145);
    sunGrad.addColorStop(0, cityTheme.sunGlowColor);
    sunGrad.addColorStop(0.45, cityTheme.sunGlowColor.replace(/[\d.]+\)$/, '0.25)'));
    sunGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 170, 512, 270);
  } else if (actId === 1) {
    const sunGrad = ctx.createRadialGradient(256, 330, 8, 256, 330, 130);
    sunGrad.addColorStop(0, 'rgba(255, 245, 210, 0.95)');
    sunGrad.addColorStop(0.25, 'rgba(255, 185, 110, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 140, 80, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 180, 512, 260);
  } else if (actId === 2) {
    const glowGrad = ctx.createRadialGradient(256, 350, 12, 256, 350, 160);
    glowGrad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
    glowGrad.addColorStop(0.5, 'rgba(99, 102, 241, 0.22)');
    glowGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 180, 512, 260);
  }

  // City landmark motifs (Cairo pyramids / Johannesburg searchlight beams)
  if (cityTheme?.pyramids) {
    ctx.fillStyle = 'rgba(42, 31, 38, 0.72)';
    const tris = [
      [115, 415, 195, 312, 275, 415],
      [255, 415, 322, 332, 390, 415],
    ];
    for (const [x1, y1, x2, y2, x3, y3] of tris) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (cityTheme?.searchlights) {
    const beams = [
      [120, 410, 210, 70],
      [392, 410, 295, 65],
    ];
    for (const [bx1, by1, bx2, by2] of beams) {
      const bGrad = ctx.createLinearGradient(bx1, by1, bx2, by2);
      bGrad.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
      bGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.moveTo(bx1 - 12, by1);
      ctx.lineTo(bx2 - 48, by2);
      ctx.lineTo(bx2 + 48, by2);
      ctx.lineTo(bx1 + 12, by1);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Soft stylized clouds
  ctx.fillStyle =
    actId === 1
      ? 'rgba(255, 214, 175, 0.16)'
      : actId === 2
        ? 'rgba(148, 197, 255, 0.1)'
        : 'rgba(248, 113, 113, 0.08)';
  for (let i = 0; i < 9; i++) {
    const cx = 40 + ((i * 67) % 440);
    const cy = 90 + ((i * 41) % 190);
    const rx = 55 + (i % 3) * 28;
    const ry = 12 + (i % 2) * 8;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant ruined city skyline silhouette
  // Daylight silhouette: still darker than its sky, but concrete rather than a black cut-out.
  const skylineColor = daylightCssColor(
    actId === 1 ? '#29222b' : actId === 2 ? '#0c1829' : '#0b0e14',
    0.62,
    0.1
  );
  ctx.fillStyle = skylineColor;
  let bx = 0;
  let idx = 0;
  while (bx < 512) {
    const bw = 20 + ((idx * 17) % 34);
    const bh = 45 + ((idx * 43) % 105);
    const topY = 415 - bh;
    ctx.fillRect(bx, topY, bw - 2, bh + 100);
    // Tiny lit skyscraper windows in the distance
    ctx.fillStyle = actId === 2 ? 'rgba(56, 189, 248, 0.55)' : 'rgba(253, 224, 71, 0.35)';
    for (let wy = topY + 8; wy < 405; wy += 12) {
      for (let wx = bx + 4; wx < bx + bw - 8; wx += 7) {
        if ((wx * 13 + wy * 7 + idx) % 5 === 0) {
          ctx.fillRect(wx, wy, 3, 5);
        }
      }
    }
    ctx.fillStyle = skylineColor;
    bx += bw;
    idx++;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    fog: false,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(115, 72), mat);
  backdrop.position.set(0, 21, -76);
  return backdrop;
}

/**
 * Generates high-clarity asphalt Color + Roughness textures with tire tracks,
 * cracks, wet sheen patches, bright double-yellow shoulders, and crisp lane dashes.
 */
function createRoadTextures(actId: number, wetOverride = false): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const isWet = wetOverride || actId === 2;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = w;
  rCanvas.height = h;
  const rCtx = rCanvas.getContext('2d')!;

  // Base asphalt tone (crisp & lighter than before for high entity contrast)
  ctx.fillStyle = isWet ? '#293240' : actId === 1 ? '#3b404a' : '#252b36';
  ctx.fillRect(0, 0, w, h);

  // Roughness base (Wet coastal/rain cities have glossy asphalt sheen!)
  rCtx.fillStyle = isWet ? '#7a7a7a' : '#b8b8b8';
  rCtx.fillRect(0, 0, w, h);

  // Tire wear lanes (subtle darker polished tracks)
  const laneCenters = [110, 256, 402];
  for (const cx of laneCenters) {
    ctx.fillStyle = 'rgba(15, 20, 28, 0.16)';
    ctx.fillRect(cx - 28, 0, 18, h);
    ctx.fillRect(cx + 10, 0, 18, h);
    rCtx.fillStyle = isWet ? '#444444' : '#8e8e8e';
    rCtx.fillRect(cx - 28, 0, 18, h);
    rCtx.fillRect(cx + 10, 0, 18, h);
  }

  // Asphalt grain speckles
  for (let i = 0; i < 4200; i++) {
    const gx = (i * 97) % w;
    const gy = (i * 173 + Math.floor(i / 5) * 19) % h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Subtle asphalt cracks & wet sheen puddles
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.45)';
  ctx.lineWidth = 2;
  for (let c = 0; c < 6; c++) {
    ctx.beginPath();
    let cx = 60 + ((c * 83) % 380);
    let cy = (c * 91) % h;
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (s % 2 === 0 ? 12 : -9);
      cy += 18;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  if (isWet) {
    // Wet glossy rain / coastal puddles
    rCtx.fillStyle = '#1f1f1f';
    for (let p = 0; p < 5; p++) {
      rCtx.beginPath();
      rCtx.ellipse(90 + p * 85, 80 + ((p * 137) % 340), 34, 62, 0.2, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // Bright double-yellow highway shoulder lines (crystal-clear lane boundaries)
  ctx.fillStyle = actId === 3 ? '#f59e0b' : '#facc15';
  ctx.fillRect(24, 0, 8, h);
  ctx.fillRect(36, 0, 5, h);
  ctx.fillRect(w - 32, 0, 8, h);
  ctx.fillRect(w - 41, 0, 5, h);

  // Crisp reflective white dashed lane dividers (3 clear lanes)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  for (let y = 16; y < h; y += 86) {
    ctx.fillRect(178, y, 9, 44);
    ctx.fillRect(325, y, 9, 44);
  }

  // Subtle painted tactical directional chevrons down center lane
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.14)';
  ctx.lineWidth = 5;
  for (let y = 90; y < h; y += 256) {
    ctx.beginPath();
    ctx.moveTo(230, y + 26);
    ctx.lineTo(256, y);
    ctx.lineTo(282, y + 26);
    ctx.stroke();
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { colorMap, roughnessMap };
}

/**
 * Generates architectural building facade textures with concrete bands, window grids,
 * warm/cool lit interiors, and storefront trim so buildings look authentic and sharp.
 */
function createBuildingFacadeTexture(variant: number, actId: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const palettes = [
    { wall: '#4a4e57', trim: '#343840', litA: '#fde68a', litB: '#fca5a5' },
    { wall: '#544a46', trim: '#3b3330', litA: '#fed7aa', litB: '#93c5fd' },
    { wall: '#3c4858', trim: '#293240', litA: '#7dd3fc', litB: '#fef08a' },
  ];
  const pal = palettes[variant % palettes.length];

  ctx.fillStyle = actId === 3 ? '#2b313c' : pal.wall;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle concrete weathering
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect((i * 47) % 256, (i * 89) % 512, 4, 8);
  }

  // Horizontal concrete floor ledges
  ctx.fillStyle = pal.trim;
  for (let y = 0; y < 512; y += 52) {
    ctx.fillRect(0, y, 256, 8);
  }

  // Architectural windows grid
  for (let row = 0; row < 8; row++) {
    const wy = 16 + row * 52;
    for (let col = 0; col < 4; col++) {
      const wx = 18 + col * 58;
      // Outer recessed frame
      ctx.fillStyle = '#141820';
      ctx.fillRect(wx - 2, wy - 2, 40, 32);

      // Lit vs dark glass
      const hash = (row * 17 + col * 31 + variant * 13 + actId * 7) % 11;
      if (hash < 3) {
        ctx.fillStyle = hash === 0 ? pal.litA : pal.litB;
        ctx.globalAlpha = actId === 2 ? 0.92 : 0.72;
        ctx.fillRect(wx, wy, 36, 28);
        ctx.globalAlpha = 1;
      } else if (hash < 6) {
        // Sky-reflecting glass
        ctx.fillStyle = actId === 1 ? '#5b6b82' : '#2b425c';
        ctx.fillRect(wx, wy, 36, 28);
      } else {
        // Dark/broken interior
        ctx.fillStyle = '#1b202b';
        ctx.fillRect(wx, wy, 36, 28);
      }
      // Window mullion bars
      ctx.fillStyle = '#1e2430';
      ctx.fillRect(wx + 17, wy, 2, 28);
      ctx.fillRect(wx, wy + 13, 36, 2);
    }
  }

  // Ground-floor storefront / shutter bay
  ctx.fillStyle = '#222730';
  ctx.fillRect(0, 430, 256, 82);
  ctx.fillStyle = variant === 0 ? '#b91c1c' : variant === 1 ? '#0369a1' : '#d97706';
  ctx.fillRect(0, 424, 256, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a bright hazard-chevron texture for highway Jersey concrete barriers.
 */
function createBarrierTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6c737f';
  ctx.fillRect(0, 0, 256, 64);

  // Top reflective yellow/black chevron band
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 6, 256, 16);
  ctx.fillStyle = '#1e2430';
  for (let x = -32; x < 288; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x + 14, 6);
    ctx.lineTo(x + 4, 22);
    ctx.lineTo(x - 10, 22);
    ctx.closePath();
    ctx.fill();
  }

  // Concrete base grime
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, 48, 256, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(5, 1);
  return tex;
}

/**
 * Creates a glowing neon sign or highway overhead gantry sign texture.
 */
function createSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 22px Rajdhani, sans-serif';
  ctx.fillText(title, 128, 42);
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 17px Rajdhani, sans-serif';
  ctx.fillText(subtitle, 128, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a multi-part low-poly abandoned car/SUV with glossy windshield, 4 wheels,
 * and glowing headlights/taillights (shared geometries for fast draw performance).
 */
const carBodyGeo = new THREE.BoxGeometry(1.75, 0.65, 3.8);
const carCabinGeo = new THREE.BoxGeometry(1.48, 0.56, 1.95);
const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
const glassMat = new THREE.MeshStandardMaterial({
  color: 0x0f172a,
  roughness: 0.15,
  metalness: 0.9,
});
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.85 });
const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2a44 });

function createDetailedCar(paintHex: number, isMilitary = false): THREE.Group {
  const g = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({
    color: paintHex,
    roughness: isMilitary ? 0.62 : 0.35,
    metalness: isMilitary ? 0.3 : 0.68,
  });

  const body = new THREE.Mesh(carBodyGeo, paintMat);
  body.position.y = 0.54;
  g.add(body);

  const cabin = new THREE.Mesh(carCabinGeo, glassMat);
  cabin.position.set(0, 1.06, -0.15);
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 1.6), paintMat);
  roof.position.set(0, 1.35, -0.15);
  g.add(roof);

  // 4 Wheels
  const wheelCoords: [number, number][] = [
    [-0.86, 1.15],
    [0.86, 1.15],
    [-0.86, -1.15],
    [0.86, -1.15],
  ];
  for (const [wx, wz] of wheelCoords) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, 0.34, wz);
    g.add(wheel);
  }

  // Glowing headlights & taillights
  [-0.58, 0.58].forEach((lx) => {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
    head.position.set(lx, 0.58, 1.91);
    g.add(head);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.08), taillightMat);
    tail.position.set(lx, 0.58, -1.91);
    g.add(tail);
  });

  return g;
}

/**
 * Builds 4 high-detail scrolling highway segments tailored to each Chapter!
 */
export function buildDetailedHighwaySegments(
  actId: number,
  segLen = 24,
  cityId?: CityId
): THREE.Group[] {
  const cityTheme = getCityVisualTheme(cityId);
  const { colorMap, roughnessMap } = createRoadTextures(
    actId,
    Boolean(cityTheme?.wetAsphalt)
  );
  const wet = actId === 2 || Boolean(cityTheme?.wetAsphalt);
  const roadProfile = wet ? ROAD_PROFILE_WET : ROAD_PROFILE;
  const roadMat = new THREE.MeshStandardMaterial({
    map: colorMap,
    roughnessMap,
    roughness: roadProfile.roughness,
    metalness: roadProfile.metalness,
  });

  const barrierTex = createBarrierTexture();
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    roughness: BARRIER_PROFILE.roughness,
    metalness: BARRIER_PROFILE.metalness,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: actId === 3 ? 0x333a45 : 0x5d646f,
    // A flat albedo on a box is the whole of "it looks like coloured primitives": the concrete tile
    // gives the kerb grain and joints, and costs no draw call.
    map: tileTexture('concrete'),
    roughness: SIDEWALK_PROFILE.roughness,
    metalness: SIDEWALK_PROFILE.metalness,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4c5a6b,
    map: tileTexture('metal'),
    roughness: POLE_PROFILE.roughness,
    metalness: POLE_PROFILE.metalness,
  });

  const facadeMats = [0, 1, 2].map(
    (v) =>
      new THREE.MeshStandardMaterial({
        map: createBuildingFacadeTexture(v, actId),
        roughness: 0.72,
        metalness: 0.18,
      })
  );
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.88 });

  const lampColor = actId === 3 ? 0xff4d5e : actId === 2 ? 0x7dd3fc : 0xffdf9a;
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: lampColor });
  const lampHaloMat = new THREE.MeshBasicMaterial({
    color: lampColor,
    transparent: true,
    opacity: 0.065,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const gantrySignMat = new THREE.MeshBasicMaterial({
    map: createSignTexture(
      cityTheme
        ? cityTheme.gantryTitle
        : actId === 1
          ? 'EXIT 42 • SAFE ZONE'
          : actId === 2
            ? 'DOWNTOWN SECTOR'
            : 'QUARANTINE BIO-LAB',
      cityTheme
        ? cityTheme.gantrySubtitle
        : actId === 1
          ? '▲ KEEP MOVING ▲'
          : actId === 2
            ? '⚠ INFECTION ALERT ⚠'
            : 'LOCKDOWN LEVEL 5',
      cityTheme
        ? cityTheme.gantryBg
        : actId === 1
          ? '#064e3b'
          : actId === 2
            ? '#1e1b4b'
            : '#450a0a',
      cityTheme
        ? cityTheme.gantryAccent
        : actId === 1
          ? '#34d399'
          : actId === 2
            ? '#38bdf8'
            : '#f87171'
    ),
  });

  const neonBillboardMats = [
    new THREE.MeshBasicMaterial({
      map: createSignTexture(
        cityTheme?.billboardTitle || 'AMMO DEPOT',
        cityTheme?.billboardSub || '24H OPEN',
        '#111827',
        cityTheme?.gantryAccent || '#f59e0b'
      ),
    }),
    new THREE.MeshBasicMaterial({
      map: createSignTexture('MED-CORP', 'EVAC POINT', '#0f172a', '#38bdf8'),
    }),
  ];

  const carColors = [0x9e2a2b, 0x3b5998, 0x556b2f, 0x7c8594];
  const segments: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.z = 12 - i * segLen;

    // 1. High-detail Asphalt Road (exact playable width + shoulders)
    const road = new THREE.Mesh(new THREE.PlaneGeometry(10.6, segLen), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    seg.add(road);

    // 2. Concrete Jersey Barriers + Sidewalks + Detailed Buildings + Streetlamps on both sides
    [-1, 1].forEach((side) => {
      // Concrete Jersey Barrier right at road edge (+/- 5.05) framing the combat corridor cleanly
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.92, segLen), barrierMat);
      barrier.position.set(side * 5.05, 0.46, 0);
      barrier.receiveShadow = true;
      seg.add(barrier);

      // Raised sidewalk behind barrier
      const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, segLen), sidewalkMat);
      sidewalk.position.set(side * 7.0, 0.175, 0);
      seg.add(sidewalk);

      // Two distinct multi-story buildings per segment side
      for (let b = 0; b < 2; b++) {
        const bHeight =
          actId === 3
            ? 8.5
            : 8.5 + (((i * 5 + b * 3 + (side > 0 ? 2 : 0)) % 5) * 2.4);
        const bDepth = segLen * 0.46;
        const bZ = b === 0 ? -segLen * 0.25 : segLen * 0.25;
        const fMat = facadeMats[(i + b + (side > 0 ? 1 : 0)) % facadeMats.length];

        const bldg = new THREE.Mesh(new THREE.BoxGeometry(5.6, bHeight, bDepth), fMat);
        bldg.position.set(side * 10.6, bHeight * 0.5, bZ);
        seg.add(bldg);

        // Rooftop parapet trim + AC unit silhouette
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.38, bDepth + 0.25), roofMat);
        ledge.position.set(side * 10.6, bHeight + 0.15, bZ);
        seg.add(ledge);

        if (actId !== 3 && (i + b) % 2 === 0) {
          const ac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.95, 1.4), roofMat);
          ac.position.set(side * 9.8, bHeight + 0.75, bZ);
          seg.add(ac);
        }

        // Neon billboard on alternating street-facing walls
        if (b === 0 && (i + (side > 0 ? 1 : 0)) % 2 === 0) {
          const sign = new THREE.Mesh(
            new THREE.PlaneGeometry(3.8, 1.4),
            neonBillboardMats[(i + (side > 0 ? 1 : 0)) % neonBillboardMats.length]
          );
          sign.position.set(side * 7.72, 4.4, bZ);
          sign.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          seg.add(sign);
        }
      }

      // Streetlamp post + overhanging arm + glowing bulb + soft light halo
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 6), poleMat);
      pole.position.set(side * 5.65, 3.1, 0);
      seg.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat);
      arm.position.set(side * 4.95, 6.1, 0);
      seg.add(arm);

      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.26), lampGlowMat);
      bulb.position.set(side * 4.35, 6.02, 0);
      seg.add(bulb);

      const halo = new THREE.Mesh(new THREE.ConeGeometry(1.9, 5.2, 10, 1, true), lampHaloMat);
      halo.position.set(side * 4.35, 3.35, 0);
      seg.add(halo);
    });

    // 3. Overhead Highway Gantry Sign (every 2nd segment) or Quarantine Tunnel Roof (Ch 3)
    // Placed in a dedicated 'overhead' group with high clearance so GameEngine hides it
    // cleanly before it can ever intersect the camera frustum.
    if (actId === 3) {
      const overhead = new THREE.Group();
      overhead.name = 'overhead';
      const arch = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.9, 1.8), poleMat);
      arch.position.set(0, 10.6, 0);
      overhead.add(arch);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 0.35), lampGlowMat);
      strip.position.set(0, 10.1, 0);
      overhead.add(strip);
      seg.add(overhead);
    } else if (i % 2 === 1) {
      const overhead = new THREE.Group();
      overhead.name = 'overhead';

      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.26, 0.26), poleMat);
      beam.position.set(0, 11.1, -2);
      overhead.add(beam);

      const gantryBoard = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.55), gantrySignMat);
      gantryBoard.position.set(0, 11.0, -1.82);
      overhead.add(gantryBoard);
      seg.add(overhead);

      [-5.6, 5.6].forEach((px) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 11.2, 0.32), poleMat);
        leg.position.set(px, 5.6, -2);
        seg.add(leg);
      });
    }

    // 4. Detailed Abandoned Vehicles parked along the shoulders (prefer real GLB armored pickup when staged)
    const carSide = i % 2 === 0 ? -1 : 1;
    const glbVehicle = i % 2 === 1 ? modelStore.cloneProp('armoredPickup') : null;
    const car = glbVehicle ?? createDetailedCar(carColors[i % carColors.length], i === 2);
    car.position.set(carSide * 6.55, glbVehicle ? 0.35 : 0.32, i % 2 === 0 ? 4.5 : -5.0);
    car.rotation.y = carSide * 0.18 + (i % 2 === 0 ? Math.PI : 0);
    seg.add(car);

    // One mesh per material: 40 submissions become one per material the segment uses, and the frame
    // pays for shader states rather than for boxes. Nothing inside a segment moves, so the bake is
    // exact; named pieces and instanced meshes are left alone.
    mergeStaticByMaterial(seg);
    segments.push(seg);
  }

  return segments;
}

/**
 * The outpost props on the apron: a low slab, the helipad deck with its rim, a radar mast, two antennae, two
 * floodlight poles and a row of low barrier posts.
 *
 * Everything is PBR and receives the hero's shadow, and everything is either wide and low or thin
 * and tall - never wide and tall, which is the grey wall this backdrop has been rejected for twice.
 * The sizes and positions come from OUTPOST_PROPS so the frame and openness checks read the same
 * numbers the geometry is built from.
 */
export function buildOutpostProps(): THREE.Group {
  const group = new THREE.Group();

  const apronMat = new THREE.MeshStandardMaterial({
    map: tileTexture('concrete'),
    color: OUTPOST_MATERIALS.apron,
    roughness: 0.88,
    metalness: 0.04,
  });
  // The deck and its light rim. No painted letter: the camera looks down at about 7.6 degrees, which
  // foreshortens ground paint 7.6x, so an H on the floor reads as two white blobs and a grey column.
  const padMat = new THREE.MeshStandardMaterial({
    color: OUTPOST_MATERIALS.padDeck,
    roughness: 0.82,
    metalness: 0.06,
  });
  const mastMat = new THREE.MeshStandardMaterial({
    color: OUTPOST_MATERIALS.mast,
    roughness: 0.38,
    metalness: 0.8,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: OUTPOST_MATERIALS.head,
    roughness: 0.45,
    metalness: 0.7,
  });
  const barrierMat = new THREE.MeshStandardMaterial({
    color: OUTPOST_MATERIALS.barrier,
    roughness: 0.55,
    metalness: 0.2,
  });

  const ringMat = new THREE.MeshStandardMaterial({
    color: OUTPOST_MATERIALS.deckRing,
    roughness: 0.75,
    metalness: 0.05,
  });

  const materialFor = (prop: OutpostProp): THREE.MeshStandardMaterial => {
    if (prop.name === 'helipadRing') return ringMat;
    if (prop.kind === 'disc') return padMat;
    if (prop.kind === 'mast') return mastMat;
    if (prop.kind === 'housing') return headMat;
    if (prop.kind === 'post') return barrierMat;
    return apronMat;
  };

  for (const prop of OUTPOST_PROPS) {
    const geometry =
      prop.kind === 'disc'
        ? new THREE.CylinderGeometry(prop.width / 2, prop.width / 2, prop.height, 32)
        : new THREE.BoxGeometry(prop.width, prop.height, prop.depth);
    const mesh = new THREE.Mesh(geometry, materialFor(prop));
    mesh.position.set(prop.x, prop.y, prop.z);
    // Wide flat pieces take the shadow; thin masts cast one, which is what makes them read as
    // standing on the apron rather than pasted over it.
    if (prop.kind === 'slab' || prop.kind === 'disc') mesh.receiveShadow = true;
    else mesh.castShadow = true;
    group.add(mesh);
  }

  // Same treatment as the road segments: the apron is a handful of static boxes and discs sharing
  // five materials, so it is one submission per material rather than fifteen.
  mergeStaticByMaterial(group);
  return group;
}

/**
 * Builds a bright, cheerful AAA Daylight Tactical Outpost Lobby Backdrop so the 3D Heroes
 * pop vividly against a clear sky, fluffy clouds, modern sunlit skyline, and clean metallic deck.
 */
export function createLobbyStageBackdrop(): {
  group: THREE.Group;
  ringMesh: THREE.Mesh;
  accentStrips: THREE.MeshBasicMaterial[];
} {
  const group = new THREE.Group();

  // 1. Sky dome + three skyline distances.
  //
  // The sky is a gradient in elevation, not in texture coordinates. The lobby camera looks slightly
  // down at the hero, so only the band from the horizon up to about 12 degrees is ever on screen;
  // a texture ramp put that band on its pale end and the frame read as buildings under a white
  // wall. Here the turquoise lives inside the band the camera shows and the deep blue is above it.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    // Authored values are the design: ACES tone mapping desaturates exactly the turquoise this
    // frame is built on.
    toneMapped: false,
    uniforms: {
      uElev: { value: LOBBY_SKY_STOPS.map((s) => s.elevation) },
      uColor: { value: LOBBY_SKY_STOPS.map((s) => new THREE.Vector3(s.color.r / 255, s.color.g / 255, s.color.b / 255)) },
      uGround: {
        value: new THREE.Vector3(
          LOBBY_SKY_GROUND.r / 255,
          LOBBY_SKY_GROUND.g / 255,
          LOBBY_SKY_GROUND.b / 255
        ),
      },
      uStopCount: { value: LOBBY_SKY_STOPS.length },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uElev[${LOBBY_SKY_STOPS.length}];
      uniform vec3 uColor[${LOBBY_SKY_STOPS.length}];
      uniform vec3 uGround;
      varying vec3 vDir;
      float ss(float a, float b, float v) {
        float t = clamp((v - a) / max(b - a, 0.0001), 0.0, 1.0);
        return t * t * (3.0 - 2.0 * t);
      }
      void main() {
        float e = degrees(asin(clamp(normalize(vDir).y, -1.0, 1.0)));
        vec3 c;
        if (e <= 0.0) {
          c = mix(uGround, uColor[0], ss(-6.0, 0.0, e));
        } else {
          c = uColor[0];
          for (int i = 1; i < ${LOBBY_SKY_STOPS.length}; i++) {
            c = mix(c, uColor[i], ss(uElev[i - 1], uElev[i], e));
          }
        }
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(LOBBY_SKY.radius, 32, 24), skyMat);
  group.add(sky);

  // Three skyline layers, far to near. Each runs past the widest portrait frame so its ends are
  // never on screen: a visible end is the cut edge the painted panel had. Bodies and windows are
  // instanced, so a skyline of ~30 blocks costs two draw calls per layer.
  const matrix = new THREE.Matrix4();
  for (const layer of HORIZON_LAYERS) {
    const blocks = horizonBlocks(layer, WIDEST_PORTRAIT_HALF_WIDTH);
    const bodies = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 0.4),
      new THREE.MeshBasicMaterial({ color: layer.color, fog: false, toneMapped: false }),
      blocks.length
    );
    const panes: WindowPane[] = [];
    blocks.forEach((block, i) => {
      matrix.makeScale(block.width, block.height, 1);
      matrix.setPosition(block.x, block.height / 2 - 0.28, layer.z);
      bodies.setMatrixAt(i, matrix);
      panes.push(...blockWindows(layer, block));
    });
    bodies.instanceMatrix.needsUpdate = true;
    group.add(bodies);

    // Rooftop detail: a setback or a mast on two blocks out of three. A row of plain rectangles
    // with a stripe on each is what made the near layer read as boxes rather than a skyline.
    const details = blocks
      .map((block, i) => ({ block, detail: blockRooftop(layer, block, i) }))
      .filter((d): d is { block: HorizonBlock; detail: RooftopDetail } => d.detail !== null);
    if (details.length > 0) {
      const roofs = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 0.4),
        new THREE.MeshBasicMaterial({ color: layer.color, fog: false, toneMapped: false }),
        details.length
      );
      details.forEach(({ block, detail }, i) => {
        const top = block.height - 0.28;
        matrix.makeScale(detail.width, detail.height, detail.kind === 'mast' ? 0.06 : 0.4);
        matrix.setPosition(detail.x, top + detail.height / 2, layer.z);
        roofs.setMatrixAt(i, matrix);
      });
      roofs.instanceMatrix.needsUpdate = true;
      group.add(roofs);
    }

    if (panes.length > 0) {
      const windows = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 0.42),
        new THREE.MeshBasicMaterial({ color: layer.windowColor, fog: false, toneMapped: false }),
        panes.length
      );
      panes.forEach((pane, i) => {
        matrix.makeScale(pane.width, pane.height, 1);
        matrix.setPosition(pane.x, pane.y - 0.28, layer.z);
        windows.setMatrixAt(i, matrix);
      });
      windows.instanceMatrix.needsUpdate = true;
      group.add(windows);
    }
  }

  // Clouds on the dome, inside the band the frame shows. A sky with no cloud in it was the fair
  // complaint on the first render, and a cloud above the visible band is a cloud nobody sees.
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 128;
  cloudCanvas.height = 64;
  const cloudCtx = cloudCanvas.getContext('2d')!;
  for (const [cx, cy, rx, ry, a] of [
    [46, 36, 30, 15, 0.95],
    [70, 30, 26, 13, 0.8],
    [92, 38, 22, 11, 0.7],
    [58, 44, 34, 12, 0.6],
  ] as const) {
    const g = cloudCtx.createRadialGradient(cx, cy, 1, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    g.addColorStop(0.7, `rgba(255, 255, 255, ${a * 0.5})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    cloudCtx.fillStyle = g;
    cloudCtx.beginPath();
    cloudCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    cloudCtx.fill();
  }
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  cloudTex.colorSpace = THREE.SRGBColorSpace;
  for (const cloud of LOBBY_CLOUDS) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cloudTex,
        transparent: true,
        opacity: cloud.opacity,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      })
    );
    const pos = cloudPosition(cloud);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.set(cloud.size * 2, cloud.size, 1);
    group.add(sprite);
  }

  // 1b. The outpost itself, on the apron, low and open so it never walls off the skyline.
  group.add(buildOutpostProps());

  // 2. Clean modern light-steel outpost framing pillars
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.35,
    metalness: 0.65,
  });
  const accentStrips: THREE.MeshBasicMaterial[] = [];

  [-1.88, 1.88].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.5, 0.5), pillarMat);
    pillar.position.set(px, 3.8, -3.5);
    pillar.rotation.y = px > 0 ? -0.22 : 0.22;
    group.add(pillar);

    const stripMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    accentStrips.push(stripMat);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.4, 0.06), stripMat);
    strip.position.set(px + (px > 0 ? -0.16 : 0.16), 2.35, -3.22);
    group.add(strip);
  });

  const truss = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.22, 0.4), pillarMat);
  truss.position.set(0, 5.2, -3.3);
  group.add(truss);

  // 3. Clean bright brushed-steel circular turntable pedestal
  const pedMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.26,
    metalness: 0.72,
  });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.72, 0.26, 40), pedMat);
  pedestal.position.set(0, -0.13, 0);
  pedestal.receiveShadow = true;
  group.add(pedestal);

  const innerRingMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
  accentStrips.push(innerRingMat);
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.38, 40), innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.012;
  group.add(innerRing);

  const ringMesh = new THREE.Mesh(
    new THREE.RingGeometry(1.78, 1.86, 20),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    })
  );
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = -0.24;
  group.add(ringMesh);

  // 4. Clean sunlit tactical deck floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.48,
      metalness: 0.3,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.27;
  floor.receiveShadow = true;
  group.add(floor);

  return { group, ringMesh, accentStrips };
}

