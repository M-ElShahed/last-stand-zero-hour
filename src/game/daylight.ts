/**
 * The game is lit for daylight now (soft shadows, a 2.45 sun, PBR surfaces), but the sky colours
 * were authored for the old night-and-dusk look: a slate `#3b4860` background and a near-black
 * skyline silhouette. Under a midday rig those read as a dark band at the top of the screen.
 *
 * Rather than hand-retuning fifteen city palettes (and losing what makes each city recognisable),
 * every sky colour goes through one lift: same hue, higher lightness, a touch less saturation so
 * the result reads as hazy daylight instead of a brighter night. The lift is a pure function so a
 * test can assert the daylight floor and the preserved hue for every city.
 */

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function hexToHsl(hex: number): Hsl {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: h * 360, s, l };
}

export function hslToHex({ h, s, l }: Hsl): number {
  const hh = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  const to = (v: number) => Math.round(clamp01(v + m) * 255);
  return (to(r) << 16) | (to(g) << 8) | to(b);
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: number): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel((hex >> 16) & 0xff) + 0.7152 * channel((hex >> 8) & 0xff) + 0.0722 * channel(hex & 0xff)
  );
}

/**
 * Raise a colour toward daylight: lightness moves `amount` of the way to white, saturation drops
 * `desaturate` of the way to grey. Hue is untouched, so a city keeps its colour identity.
 */
export function liftForDaylight(hex: number, amount = 0.46, desaturate = 0.12): number {
  const hsl = hexToHsl(hex);
  return hslToHex({
    h: hsl.h,
    s: hsl.s * (1 - desaturate),
    l: clamp01(hsl.l + (1 - hsl.l) * amount),
  });
}

/** The scene background under the daylight rig. */
export function daylightSkyHex(hex: number): number {
  return liftForDaylight(hex, 0.5, 0.18);
}

/** A skyline silhouette: still darker than its sky, but concrete rather than black. */
export function daylightSkylineHex(hex: number): number {
  return liftForDaylight(hex, 0.34, 0.1);
}

/** The same lift for the CSS hex strings the sky gradient is painted with. */
export function daylightCssColor(css: string, amount = 0.46, desaturate = 0.12): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(css.trim());
  if (!m) return css;
  const lifted = liftForDaylight(parseInt(m[1], 16), amount, desaturate);
  return `#${lifted.toString(16).padStart(6, '0')}`;
}
