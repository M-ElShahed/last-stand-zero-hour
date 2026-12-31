/**
 * Every picture the city streets use, drawn in code so the look costs no download.
 *
 * Surfaces are drawn once per run and shared by the four road segments, so a street costs a handful of
 * canvases however long it is.
 */

import * as THREE from 'three';
import type { RoadSpec, StreetSpec } from './cityStreetSpec';

/** Repeatable 0..1 noise, so a street is the same street on every run. */
export const hash = (a: number, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function canvas2d(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

export function toTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** A soft round stain: the one brush most of these surfaces are built from. */
export function blot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  g.addColorStop(0.5, `rgba(${rgb}, ${alpha * 0.62})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const ROAD_W = 512;
const ROAD_H = 1024;

/** One segment of road, 10.6 by 24 metres. `sheen` is the sky its water reflects, as "r, g, b". */
export function createRoadSurface(road: RoadSpec, sheen: string): { map: THREE.Texture; roughnessMap: THREE.Texture } {
  const [W, H] = [ROAD_W, ROAD_H];
  const [cc, c] = canvas2d(W, H);
  const [rc, r] = canvas2d(W, H);
  const dirt = road.surface === 'dirt';
  c.fillStyle = road.base;
  c.fillRect(0, 0, W, H);
  r.fillStyle = '#c8c8c8';
  r.fillRect(0, 0, W, H);

  // Drawn at both ends as well, so nothing is cut where one segment meets the next.
  const wrapped = (y: number, draw: (y: number) => void) => [y - H, y, y + H].forEach(draw);

  for (let i = 0; i < 46; i++) {
    const rad = 40 + hash(i, 12) * 90;
    wrapped(hash(i, 13) * H, (y) =>
      blot(c, hash(i, 11) * W, y, rad, i % 3 ? '14, 12, 12' : '255, 246, 230', i % 3 ? 0.2 : 0.12)
    );
  }
  if (road.surface === 'cobble') drawCobbles(c, r);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? 'rgba(255, 252, 244, 0.09)' : 'rgba(0, 0, 0, 0.17)';
    const s = 1 + (i % 3 === 0 ? 1 : 0);
    c.fillRect(hash(i, 21) * W, hash(i, 22) * H, s, s);
  }
  if (road.surface === 'concrete') {
    // Poured slabs: a joint every four metres and one down each lane.
    c.fillStyle = 'rgba(20, 18, 16, 0.42)';
    for (let y = 0; y < H; y += H / 6) c.fillRect(0, y, W, 3);
    for (const x of [182, 330]) c.fillRect(x, 0, 2, H);
    for (let i = 0; i < 12; i++) {
      c.fillStyle = `rgba(${i % 2 ? '255, 250, 240' : '20, 20, 20'}, 0.055)`;
      c.fillRect([0, 184, 332][i % 3], Math.floor(hash(i, 5) * 6) * (H / 6) + 3, i % 3 === 0 ? 182 : 148, H / 6 - 3);
    }
  }

  for (const cx of [110, 256, 402]) {
    for (const dx of [-26, 14]) {
      if (dirt) {
        // Ruts wander, and catch the light on one lip.
        for (let y = 0; y < H; y += 4) {
          const x = cx + dx + Math.sin((y / H) * Math.PI * 4 + cx) * 7;
          c.fillStyle = 'rgba(52, 26, 14, 0.17)';
          c.fillRect(x, y, 17, 4);
          c.fillStyle = 'rgba(255, 232, 200, 0.13)';
          c.fillRect(x + 17, y, 5, 4);
        }
      } else if (road.surface !== 'cobble') {
        c.fillStyle = 'rgba(8, 9, 12, 0.17)';
        c.fillRect(cx + dx, 0, 16, H);
        r.fillStyle = 'rgba(96, 96, 96, 0.5)';
        r.fillRect(cx + dx, 0, 16, H);
      }
    }
  }
  if (road.surface === 'asphalt') {
    for (let i = 0; i < 4; i++) {
      c.fillStyle = 'rgba(14, 15, 18, 0.1)';
      c.fillRect(50 + hash(i, 31) * 330, 60 + hash(i, 32) * 800, 50 + hash(i, 33) * 70, 50 + hash(i, 34) * 80);
    }
  }
  if (road.surface !== 'cobble') {
    c.strokeStyle = dirt ? 'rgba(60, 30, 16, 0.22)' : 'rgba(6, 6, 8, 0.36)';
    // Seeded by the surface, so no two cities are cracked in the same places.
    const from = parseInt(road.base.slice(1), 16) % 997;
    for (let i = from; i < from + 12; i++) {
      let x = hash(i, 41) * W;
      let y = 60 + hash(i, 42) * (H - 260);
      c.lineWidth = 1 + hash(i, 43) * 2;
      c.beginPath();
      c.moveTo(x, y);
      for (let s = 0; s < 9; s++) {
        x += (hash(i, 50 + s) - 0.5) * 38;
        y += 8 + hash(i, 60 + s) * 14;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  }

  // Paint, chipped rather than faded: the lanes have to survive every kind of light.
  if (road.edge) {
    c.fillStyle = road.edge;
    for (const x of [28, W - 36]) c.fillRect(x, 0, 8, H);
  }
  if (road.lane) {
    c.fillStyle = road.lane;
    for (let y = 21; y < H; y += 128) for (const x of [178, 325]) c.fillRect(x, y, 9, 66);
  }
  if (road.edge || road.lane) {
    const lanes = [...(road.edge ? [28, W - 36] : []), ...(road.lane ? [178, 325] : [])];
    c.fillStyle = road.base;
    for (let i = 0; i < 800; i++) {
      c.fillRect(lanes[i % lanes.length] + hash(i, 71) * 9, hash(i, 72) * H, 1 + hash(i, 73) * 3, 1 + hash(i, 74) * 5);
    }
  }

  if (road.drift) {
    // Heaviest at the barriers and reaching in as tongues, so the middle of the road stays readable.
    const { rgb, amount } = road.drift;
    for (let i = 0; i < 80; i++) {
      const left = i % 2 === 0;
      const reach = hash(i, 91) ** 2 * 150;
      const rad = 34 + hash(i, 93) * 54;
      wrapped(hash(i, 92) * H, (y) => {
        blot(c, left ? reach : W - reach, y, rad, rgb, 0.62 * amount);
        blot(r, left ? reach : W - reach, y, rad, '235, 235, 235', 0.5);
      });
    }
    for (let i = 0; i < 26; i++) {
      wrapped(hash(i, 95) * H, (y) => blot(c, hash(i, 94) * W, y, 30 + hash(i, 96) * 60, rgb, 0.24 * amount));
    }
  }

  // Standing water, kept faint and stretched along the road. Dark stains read as soot, and a pool with a
  // clear outline reads as the acid the zombies spit, which is a thing the player has to dodge.
  for (let i = 0; i < road.pools; i++) {
    const px = 70 + hash(i, 81) * 370;
    const outline = (ctx: CanvasRenderingContext2D, y: number, grow: number) => {
      ctx.beginPath();
      for (let k = 0; k <= 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        const wobble = 1 + 0.22 * Math.sin(a * 2 + i * 2.1) + 0.07 * Math.sin(a * 3 + i * 4.7);
        ctx.lineTo(px + Math.cos(a) * (20 + hash(i, 85) * 22) * wobble * grow, y + Math.sin(a) * (46 + hash(i, 86) * 50) * wobble * grow);
      }
      ctx.fill();
    };
    wrapped(((i + 0.2 + hash(i, 84) * 0.6) / road.pools) * H, (y) => {
      for (let step = 0; step < 12; step++) {
        c.fillStyle = step < 6 ? 'rgba(12, 14, 18, 0.022)' : `rgba(${sheen}, 0.045)`;
        outline(c, y, 1.5 - step * 0.075);
        r.fillStyle = 'rgba(60, 60, 60, 0.13)';
        outline(r, y, 1.5 - step * 0.075);
      }
    });
  }

  if (road.litter) {
    for (let i = 0; i < 420; i++) {
      // Thickest along the edges, where wind leaves it.
      const u = hash(i, 101);
      const x = i % 3 ? (i % 2 ? u ** 2 * 170 : W - u ** 2 * 170) : u * W;
      c.save();
      c.translate(x, hash(i, 102) * H);
      c.rotate(hash(i, 103) * 6.28);
      c.globalAlpha = 0.55 + hash(i, 104) * 0.4;
      c.fillStyle = road.litter[i % road.litter.length];
      c.fillRect(0, 0, 3 + hash(i, 105) * 5, 2 + hash(i, 106) * 2.5);
      c.restore();
    }
  }
  if (road.shade) drawShade(c, road.shade, wrapped);

  const map = toTexture(cc, true, true);
  map.anisotropy = 4;
  return { map, roughnessMap: toTexture(rc, false, true) };
}

function drawCobbles(c: CanvasRenderingContext2D, r: CanvasRenderingContext2D): void {
  const rows = 72;
  const h = ROAD_H / rows;
  c.fillStyle = 'rgba(26, 22, 20, 0.45)';
  c.fillRect(0, 0, ROAD_W, ROAD_H);
  for (let row = 0; row < rows; row++) {
    for (let x = row % 2 ? -16 : 0, k = 0; x < ROAD_W; k++) {
      const w = 19 + hash(row, k) * 9;
      const tone = hash(row * 31 + k, 7);
      c.fillStyle = tone > 0.5 ? `rgba(255, 240, 218, ${(tone - 0.5) * 0.3 + 0.18})` : `rgba(255, 236, 210, ${0.06 + tone * 0.2})`;
      c.fillRect(x + 2, row * h + 2, w - 3, h - 3);
      c.fillStyle = 'rgba(255, 255, 255, 0.15)';
      c.fillRect(x + 3, row * h + 2, w - 5, 2);
      c.fillStyle = 'rgba(0, 0, 0, 0.17)';
      c.fillRect(x + 3, row * h + h - 4, w - 5, 2);
      r.fillStyle = `rgba(110, 110, 110, ${(0.2 + tone * 0.4).toFixed(2)})`;
      r.fillRect(x + 3, row * h + 3, w - 6, h - 6);
      x += w;
    }
  }
}

/** Shadows from the side of the road. Painted in, since nothing beside the road casts a real one. */
function drawShade(c: CanvasRenderingContext2D, kind: NonNullable<RoadSpec['shade']>, wrapped: (y: number, draw: (y: number) => void) => void): void {
  if (kind === 'walls') {
    // The long shadow of whatever stands on one side, with an uneven top.
    for (let pass = 0; pass < 4; pass++) {
      c.fillStyle = 'rgba(24, 14, 34, 0.12)';
      c.beginPath();
      c.moveTo(ROAD_W, 0);
      for (let k = 0; k <= 16; k++) c.lineTo(ROAD_W - 70 - hash(k % 16, 3) * 130 - pass * 5, (k / 16) * ROAD_H);
      c.lineTo(ROAD_W, ROAD_H);
      c.fill();
    }
    return;
  }
  if (kind === 'leaves') {
    for (let i = 0; i < 150; i++) {
      const left = i < 80;
      const x = left ? hash(i, 111) * 190 : ROAD_W - hash(i, 111) * 150;
      const y = (left ? 260 : 760) + (hash(i, 112) - 0.5) * 420;
      wrapped(y, (at) => blot(c, x, at, 13 + hash(i, 113) * 26, '26, 18, 32', 0.24));
    }
    return;
  }
  // A palm crown standing at the kerb: broad fronds with a ragged edge, mostly off the road.
  for (const [px, py] of [[8, 270], [ROAD_W - 8, 790]]) {
    wrapped(py, (y) => {
      for (let f = 0; f < 11; f++) {
        const a = (f / 11) * Math.PI * 2 + 0.2;
        const len = 120 + hash(f, px) * 50;
        for (let k = 0; k < 15; k++) {
          const d = (k / 15) * len;
          const half = 30 * Math.sin(((k + 1.5) / 17) * Math.PI);
          for (const dir of [-1, 1]) {
            c.fillStyle = 'rgba(24, 26, 48, 0.15)';
            c.save();
            c.translate(px + Math.cos(a) * d, y + Math.sin(a) * d + (d / len) ** 2 * 22);
            c.rotate(a + dir * 0.9);
            c.fillRect(0, -8, half, 16);
            c.restore();
          }
        }
      }
    });
  }
}

/** A tiling grain, so light breaks up on the ground instead of sliding over a flat plane. */
export function createGrainNormal(): THREE.Texture {
  const N = 128;
  const [canvas, ctx] = canvas2d(N, N);
  const height = (x: number, y: number) => {
    const X = ((x % N) + N) % N;
    const Y = ((y % N) + N) % N;
    return hash(X, Y) * 0.55 + hash(X >> 1, (Y >> 1) + 500) * 0.8 + hash(X >> 2, (Y >> 2) + 900) * 0.6;
  };
  const image = ctx.getImageData(0, 0, N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (height(x - 1, y) - height(x + 1, y)) * 0.7;
      const dy = (height(x, y - 1) - height(x, y + 1)) * 0.7;
      const len = Math.hypot(dx, dy, 1);
      image.data.set([((dx / len) * 0.5 + 0.5) * 255, ((dy / len) * 0.5 + 0.5) * 255, ((1 / len) * 0.5 + 0.5) * 255, 255], (y * N + x) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = toTexture(canvas, false, true);
  tex.repeat.set(9, 20);
  return tex;
}

/**
 * A wall of windows. Drawn pale, because each block is tinted with its own colour: one material paints a
 * whole street of different houses.
 */
export function createFacade(spec: StreetSpec['facade'], variant: 0 | 1, dark: boolean): { map: THREE.Texture; emissiveMap: THREE.Texture | null } {
  const W = 256;
  const H = 512;
  const [cc, c] = canvas2d(W, H);
  const [ec, e] = canvas2d(W, H);
  c.fillStyle = '#e6e2dc';
  c.fillRect(0, 0, W, H);
  e.fillStyle = '#000000';
  e.fillRect(0, 0, W, H);

  if (spec.style === 'brick') {
    for (let y = 0; y < H; y += 6) {
      for (let x = (y / 6) % 2 ? -6 : 0; x < W; x += 12) {
        c.fillStyle = `rgba(30, 14, 8, ${(0.1 + hash(x, y) * 0.24).toFixed(2)})`;
        c.fillRect(x, y, 11, 5);
      }
    }
  } else {
    for (let i = 0; i < 26; i++) blot(c, hash(i, 1 + variant) * W, hash(i, 2 + variant) * H, 24 + hash(i, 3) * 44, i % 2 ? '70, 60, 50' : '255, 255, 255', 0.13);
  }
  for (let i = 0; i < 30; i++) {
    const x = hash(i, variant + 1) * W;
    const top = hash(i, variant + 5) * 360;
    const run = 40 + hash(i, variant + 9) * 130;
    const g = c.createLinearGradient(0, top, 0, top + run);
    g.addColorStop(0, `rgba(24, 20, 18, ${dark ? 0.4 : 0.2})`);
    g.addColorStop(1, 'rgba(24, 20, 18, 0)');
    c.fillStyle = g;
    c.fillRect(x, top, 4 + hash(i, 3) * 14, run);
  }
  c.fillStyle = spec.style === 'brick' ? 'rgba(70, 64, 60, 0.75)' : 'rgba(255, 255, 255, 0.4)';
  for (let y = 0; y < 430; y += 54) c.fillRect(0, y, W, 6);

  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 16 + col * 60;
      const y = 16 + row * 54;
      c.fillStyle = 'rgba(255, 255, 255, 0.55)';
      c.fillRect(x - 3, y - 3, 40, 37);
      const glass = c.createLinearGradient(0, y, 0, y + 30);
      glass.addColorStop(0, dark ? '#141519' : '#43525e');
      glass.addColorStop(1, dark ? '#1b1c20' : '#1f272e');
      c.fillStyle = glass;
      c.fillRect(x, y, 34, 30);
      const seed = hash(row * 7 + col, variant * 3 + 17);
      if (dark && seed < 0.17) {
        const cold = seed < 0.035;
        const g = e.createLinearGradient(0, y, 0, y + 28);
        g.addColorStop(0, cold ? '#9fc4ff' : '#ffc27a');
        g.addColorStop(1, cold ? '#31507f' : '#8a4a1c');
        e.fillStyle = g;
        e.fillRect(x + 2, y + 2, 30, 26);
        e.fillStyle = '#000000';
        e.fillRect(x + 16, y, 2, 30);
        if (hash(row, col + 40) > 0.5) e.fillRect(x + 2, y + 2, 30, 6 + hash(col, row) * 12);
      } else if (seed > 0.5) {
        c.fillStyle = spec.shutter[variant];
        // Half of them stand open, folded back against the wall.
        if (seed > 0.75) c.fillRect(x, y, 34, 30);
        else {
          c.fillRect(x - 9, y, 9, 30);
          c.fillRect(x + 34, y, 9, 30);
        }
        c.fillStyle = 'rgba(0, 0, 0, 0.28)';
        for (let s = 2; s < 30; s += 4) c.fillRect(seed > 0.75 ? x : x - 9, y + s, seed > 0.75 ? 34 : 52, 1.5);
      } else {
        c.fillStyle = 'rgba(230, 230, 226, 0.75)';
        c.fillRect(x + 16, y, 2, 30);
      }
    }
  }
  // Rolled-down shop shutters at street level.
  for (let col = 0; col < 3; col++) {
    c.fillStyle = ['#7d8286', '#66757f', '#8a7a6a'][(col + variant) % 3];
    c.fillRect(8 + col * 83, 420, 74, 92);
    c.fillStyle = 'rgba(0, 0, 0, 0.3)';
    for (let y = 424; y < H; y += 6) c.fillRect(8 + col * 83, y, 74, 2);
  }
  return { map: toTexture(cc, true), emissiveMap: dark ? toTexture(ec, true) : null };
}

export function createBarrierSurface(barrier: StreetSpec['barrier']): THREE.Texture {
  const [canvas, c] = canvas2d(512, 64);
  c.fillStyle = barrier.base;
  c.fillRect(0, 0, 512, 64);
  if (barrier.style === 'stone') {
    c.strokeStyle = 'rgba(40, 34, 28, 0.5)';
    c.lineWidth = 1.5;
    for (let row = 0; row < 3; row++) {
      for (let x = row % 2 ? -20 : 0, k = 0; x < 512; k++) {
        const w = 32 + hash(row, k) * 14;
        c.fillStyle = `rgba(${hash(k, row) > 0.5 ? '255, 250, 240' : '60, 50, 40'}, ${0.05 + hash(k, row + 9) * 0.14})`;
        c.fillRect(x, row * 21, w, 21);
        c.strokeRect(x, row * 21, w, 21);
        x += w;
      }
    }
  }
  if (barrier.stripe) {
    c.fillStyle = barrier.stripe;
    if (barrier.style === 'kerb') for (let x = 0; x < 512; x += 64) c.fillRect(x, 0, 32, 64);
    else {
      c.fillRect(0, 8, 512, 15);
      c.fillStyle = '#191a1d';
      for (let x = -16; x < 512; x += 40) {
        c.beginPath();
        c.moveTo(x, 23);
        c.lineTo(x + 15, 8);
        c.lineTo(x + 33, 8);
        c.lineTo(x + 18, 23);
        c.fill();
      }
    }
  }
  for (let i = 0; i < 240; i++) {
    c.fillStyle = i % 3 ? 'rgba(20, 17, 15, 0.16)' : 'rgba(255, 250, 240, 0.14)';
    c.fillRect(hash(i, 1) * 512, hash(i, 2) * 64, 3 + hash(i, 3) * 20, 1 + hash(i, 4) * 7);
  }
  return toTexture(canvas, true);
}

/** A soft round falloff. Every glow in the street is this one image, tinted per vertex. */
export function createGlow(): THREE.Texture {
  const [canvas, ctx] = canvas2d(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.18, 'rgba(255, 255, 255, 0.62)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return toTexture(canvas, true);
}

/** Open ground: grass, sand, earth or salt, by colour and by how rough the noise is. */
export function createGround(base: string): THREE.Texture {
  const [canvas, c] = canvas2d(256, 256);
  c.fillStyle = base;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const [x, y, rad] = [hash(i, 1) * 256, hash(i, 2) * 256, 18 + hash(i, 3) * 34];
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) blot(c, x + dx, y + dy, rad, i % 2 ? '30, 20, 8' : '255, 246, 214', 0.13);
  }
  for (let i = 0; i < 4200; i++) {
    c.fillStyle = i % 2 ? 'rgba(20, 14, 6, 0.17)' : 'rgba(255, 250, 220, 0.14)';
    c.fillRect(hash(i, 4) * 256, hash(i, 5) * 256, 1 + (i % 3), 1 + (i % 5 === 0 ? 3 : 0));
  }
  const tex = toTexture(canvas, true, true);
  tex.repeat.set(4, 4);
  return tex;
}

/** Water: long broken crests over a deep colour. */
export function createSea(deep: string, crest: string): THREE.Texture {
  const [canvas, c] = canvas2d(256, 256);
  c.fillStyle = deep;
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 340; i++) {
    const x = hash(i, 1) * 256;
    const w = 14 + hash(i, 3) * 46;
    c.globalAlpha = 0.12 + hash(i, 4) * 0.34;
    c.fillStyle = i % 3 ? crest : '#ffffff';
    for (const dx of [0, -256]) c.fillRect(x + dx, hash(i, 2) * 256, w, 1 + hash(i, 5) * 1.6);
  }
  c.globalAlpha = 1;
  const tex = toTexture(canvas, true, true);
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Leaves with holes between them: a cluster on the left half, a frond on the right. Cards cut out of this
 * are what makes a tree read as a tree from above; a solid ball of green reads as a toy.
 */
export function createFoliage(): THREE.Texture {
  const [canvas, c] = canvas2d(256, 128);
  for (let i = 0; i < 230; i++) {
    const a = hash(i, 1) * 6.28;
    const d = Math.sqrt(hash(i, 2)) * 54;
    const shade = 150 + Math.floor(hash(i, 3) * 105);
    c.save();
    c.translate(64 + Math.cos(a) * d, 64 + Math.sin(a) * d);
    c.rotate(hash(i, 4) * 6.28);
    c.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    c.beginPath();
    c.ellipse(0, 0, 7.5, 3.6, 0, 0, 6.29);
    c.fill();
    c.restore();
  }
  c.lineCap = 'round';
  for (let k = 0; k < 34; k++) {
    const x = 132 + k * 3.5;
    const len = 48 * Math.sin(((k + 2) / 37) * Math.PI) ** 0.6;
    for (const dir of [-1, 1]) {
      const shade = 165 + Math.floor(hash(k, dir + 3) * 90);
      c.strokeStyle = `rgb(${shade}, ${shade}, ${shade})`;
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(x, 64);
      c.lineTo(x + 11, 64 + dir * len);
      c.stroke();
    }
  }
  c.fillStyle = '#c8c0a0';
  c.fillRect(130, 62, 122, 4);
  return toTexture(canvas, true);
}

/** Four shop signs in one picture, stacked, so a street of them is one material. */
export function createShopSigns(spec: StreetSpec): THREE.Texture {
  const [canvas, c] = canvas2d(256, 256);
  spec.signs.forEach((text, i) => {
    c.fillStyle = spec.signColors[i % 2];
    c.fillRect(0, i * 64, 256, 64);
    c.strokeStyle = 'rgba(255, 244, 214, 0.85)';
    c.lineWidth = 3;
    c.strokeRect(5, i * 64 + 5, 246, 54);
    c.fillStyle = '#fff6e0';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 34px "Segoe UI", Tahoma, Arial, sans-serif';
    c.fillText(text, 128, i * 64 + 33, 226);
    for (let k = 0; k < 30; k++) {
      c.fillStyle = 'rgba(30, 20, 12, 0.2)';
      c.fillRect(hash(k, i) * 256, i * 64 + hash(k, i + 5) * 64, 2 + hash(k, 3) * 12, 1 + hash(k, 4) * 4);
    }
  });
  return toTexture(canvas, true);
}
