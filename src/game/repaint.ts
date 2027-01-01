import * as THREE from 'three';

/** Edits `out`, which starts as the pixel itself. `u` and `v` run 0..1 from the top left. */
export type Paint = (r: number, g: number, b: number, u: number, v: number, out: [number, number, number]) => void;

/** Repaints a texture pixel by pixel, once per source texture. The callback edits `out` in place. */
export function repaintedMap(
  tex: THREE.Texture,
  cache: Map<string, THREE.Texture>,
  paint: Paint
): THREE.Texture {
  const cached = cache.get(tex.uuid);
  if (cached) return cached;
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !img.width || !img.height || typeof document === 'undefined') return tex;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex;
  ctx.drawImage(img as CanvasImageSource, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    const at = i >> 2;
    out[0] = px[i];
    out[1] = px[i + 1];
    out[2] = px[i + 2];
    paint(px[i], px[i + 1], px[i + 2], (at % canvas.width) / canvas.width, Math.floor(at / canvas.width) / canvas.height, out);
    px[i] = out[0];
    px[i + 1] = out[1];
    px[i + 2] = out[2];
  }
  ctx.putImageData(image, 0, 0);
  const painted = tex.clone();
  // A clone shares its source, so setting `image` would repaint every other copy as well.
  painted.source = new THREE.Source(canvas);
  painted.needsUpdate = true;
  cache.set(tex.uuid, painted);
  return painted;
}
