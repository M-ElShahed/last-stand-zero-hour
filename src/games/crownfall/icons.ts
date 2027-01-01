/**
 * Crownfall's own drawn icons. Emoji look different on every phone and broke the game's style, so
 * wherever a label carries one of these symbols the game shows the drawing instead: as an <img> in
 * the interface (CfText) and on the canvas signs (cfIconImage).
 */

const INK = '#2b1638';
const line = (d: string, color: string, width: number) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${width + 6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill: string) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
const shine = (d: string, opacity = 0.45) => `<path d="${d}" fill="#fff" opacity="${opacity}"/>`;

/** Gradients every drawing can use: gold, steel, wood, red, blue, green, violet. */
const DEFS = (
  [
    ['gold', '#fff0a3', '#f0a31a'],
    ['steel', '#ffffff', '#9fb0c8'],
    ['wood', '#d99a5b', '#8a4f24'],
    ['red', '#ff8a7a', '#cf2f35'],
    ['blue', '#8fd6ff', '#2476d8'],
    ['green', '#9df0ad', '#1f9d57'],
    ['violet', '#e2b8ff', '#8338d6'],
    ['stone', '#e6e3dd', '#96918a'],
  ] as const
)
  .map(([id, a, b]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`)
  .join('');
const G = (id: string) => `url(#${id})`;

const sword = (flip: boolean) =>
  `<g transform="${flip ? 'translate(64 0) scale(-1 1)' : ''}">${shape('M10 6 L20 8 L46 38 L38 46 L8 20 Z', G('steel'))}${line('M34 50 L50 34', '#f0a31a', 5)}${line('M45 45 L55 55', '#8a4f24', 6)}</g>`;

const ART = {
  coin: `<circle cx="32" cy="32" r="26" fill="${G('gold')}" stroke="${INK}" stroke-width="4"/><circle cx="32" cy="32" r="17" fill="none" stroke="#b86e0c" stroke-width="3.5"/>${shape('M23 39 L21 25 L28 30 L32 22 L36 30 L43 25 L41 39 Z', '#fff3b8')}${shine('M14 25 A20 20 0 0 1 28 12 L29 16 A16 16 0 0 0 18 27 Z', 0.7)}`,
  crown: `${shape('M8 50 L5 20 L20 32 L32 10 L44 32 L59 20 L56 50 Z', G('gold'))}<circle cx="32" cy="41" r="5" fill="${G('red')}" stroke="${INK}" stroke-width="2.5"/><circle cx="17" cy="42" r="3.5" fill="${G('blue')}" stroke="${INK}" stroke-width="2"/><circle cx="47" cy="42" r="3.5" fill="${G('blue')}" stroke="${INK}" stroke-width="2"/>`,
  swords: sword(false) + sword(true),
  hammer: `${line('M18 54 L38 26', '#b8743c', 7)}${shape('M22 14 L34 5 L57 21 L55 32 L47 36 L36 28 L30 27 Z', G('steel'))}${shine('M28 14 L34 10 L50 21 L46 23 Z')}`,
  bolt: `${shape('M37 4 L12 36 L28 37 L22 60 L52 25 L35 25 Z', G('gold'))}${shine('M34 12 L21 31 L28 31 Z', 0.6)}`,
  bow: `${line('M16 8 C46 10 54 30 52 50', '#b8743c', 6)}<path d="M16 8 L52 50" stroke="#f7efe0" stroke-width="2.5"/>${line('M10 52 L44 18', '#e8eef7', 4)}${shape('M54 8 L50 24 L38 12 Z', G('steel'))}${shape('M6 46 L16 48 L18 58 L8 56 Z', G('red'))}`,
  target: `<circle cx="32" cy="32" r="26" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="32" cy="32" r="17" fill="${G('red')}"/><circle cx="32" cy="32" r="8" fill="#fff"/>${line('M32 32 L54 10', '#f0a31a', 4)}`,
  orb: `${shape('M16 58 L20 46 L44 46 L48 58 Z', G('gold'))}<circle cx="32" cy="28" r="21" fill="${G('violet')}" stroke="${INK}" stroke-width="4"/>${shape('M33 15 L36 25 L46 28 L36 31 L33 41 L30 31 L20 28 L30 25 Z', '#fff').replace('stroke-width="4"', 'stroke-width="0"')}${shine('M17 23 A17 17 0 0 1 26 13 L28 16 A13 13 0 0 0 20 25 Z')}`,
  bomb: `<circle cx="28" cy="38" r="21" fill="#4a5468" stroke="${INK}" stroke-width="4"/>${shape('M36 17 L44 12 L50 20 L42 26 Z', G('steel'))}${line('M47 15 C51 8 55 10 57 6', '#d99a5b', 3)}<circle cx="57" cy="7" r="5" fill="${G('gold')}"/>${shine('M13 34 A16 16 0 0 1 24 23 L25 28 A12 12 0 0 0 18 36 Z')}`,
  snow: line('M32 6 L32 58 M9 19 L55 45 M9 45 L55 19 M24 10 L32 18 L40 10 M24 54 L32 46 L40 54', '#c9f3ff', 5),
  wall: `${shape('M5 20 L5 10 L17 10 L17 18 L26 18 L26 10 L38 10 L38 18 L47 18 L47 10 L59 10 L59 20 L59 56 L5 56 Z', G('stone'))}<path d="M5 32 H59 M5 44 H59 M22 20 V32 M42 20 V32 M14 32 V44 M32 32 V44 M50 32 V44 M22 44 V56 M42 44 V56" stroke="${INK}" stroke-width="2.5" opacity="0.55"/>`,
  sack: `${shape('M22 20 C4 34 6 58 32 58 C58 58 60 34 42 20 Z', G('wood'))}${shape('M20 8 L44 8 L41 21 L23 21 Z', G('wood'))}${line('M22 21 L42 21', '#f0a31a', 3)}<circle cx="32" cy="40" r="10" fill="${G('gold')}" stroke="${INK}" stroke-width="3"/>`,
  castle: `${shape('M8 58 L8 24 L20 24 L20 34 L44 34 L44 24 L56 24 L56 58 Z', G('stone'))}${shape('M5 25 L14 7 L23 25 Z', G('blue'))}${shape('M41 25 L50 7 L59 25 Z', G('blue'))}${shape('M25 58 L25 48 A7 7 0 0 1 39 48 L39 58 Z', G('wood'))}`,
  skull: `${shape('M32 6 C14 6 8 18 8 29 C8 38 13 42 18 44 L18 56 L46 56 L46 44 C51 42 56 38 56 29 C56 18 50 6 32 6 Z', '#f6efe2')}<circle cx="22" cy="31" r="6.5" fill="${INK}"/><circle cx="42" cy="31" r="6.5" fill="${INK}"/><path d="M32 36 L28 43 L36 43 Z M27 48 V56 M37 48 V56" fill="${INK}" stroke="${INK}" stroke-width="2.5"/>`,
  shield: `${shape('M32 5 L56 13 C56 36 50 50 32 60 C14 50 8 36 8 13 Z', G('blue'))}${shape('M32 5 L56 13 C56 36 50 50 32 60 Z', '#1f62b8')}${shape('M32 20 L36 29 L45 30 L38 36 L40 45 L32 40 L24 45 L26 36 L19 30 L28 29 Z', G('gold'))}`,
  lock: `${line('M20 30 L20 20 A12 12 0 0 1 44 20 L44 30', '#c3cede', 6)}${shape('M11 29 L53 29 L53 58 L11 58 Z', G('gold'))}<circle cx="32" cy="41" r="5" fill="${INK}"/><path d="M32 42 V51" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
  star: `${shape('M32 5 L40 23 L60 25 L45 38 L50 58 L32 47 L14 58 L19 38 L4 25 L24 23 Z', G('gold'))}${shine('M31 14 L26 27 L14 28 L22 31 L28 29 Z', 0.6)}`,
  gift: `${shape('M9 28 L55 28 L55 58 L9 58 Z', G('violet'))}${shape('M5 18 L59 18 L59 30 L5 30 Z', G('violet'))}${shape('M27 18 L37 18 L37 58 L27 58 Z', G('gold'))}${line('M32 18 C20 18 14 4 24 6 C30 7 32 14 32 18 C32 14 34 7 40 6 C50 4 44 18 32 18', '#ffd45c', 4)}`,
  drum: `${shape('M9 24 L9 44 C9 62 55 62 55 44 L55 24 Z', G('red'))}<ellipse cx="32" cy="24" rx="23" ry="10" fill="#fff3da" stroke="${INK}" stroke-width="4"/><path d="M11 36 L21 52 L32 38 L43 52 L53 36" fill="none" stroke="#ffd45c" stroke-width="3.5"/>${line('M30 22 L50 6', '#b8743c', 4)}`,
  flame: `${shape('M34 4 C38 18 54 24 54 41 C54 54 44 60 32 60 C20 60 10 53 10 40 C10 30 17 26 19 16 C25 19 27 24 27 28 C33 22 35 14 34 4 Z', '#f2602b')}<path d="M33 27 C36 35 44 38 44 46 C44 53 39 56 32 56 C25 56 20 52 20 46 C20 40 24 38 26 34 C29 36 30 38 30 40 C33 36 34 32 33 27 Z" fill="${G('gold')}"/>`,
  bulb: `${shape('M32 5 C18 5 11 15 11 25 C11 35 20 38 22 47 L42 47 C44 38 53 35 53 25 C53 15 46 5 32 5 Z', G('gold'))}${shape('M23 47 L41 47 L39 59 L25 59 Z', G('steel'))}${shine('M18 24 A13 13 0 0 1 28 12 L29 16 A10 10 0 0 0 22 25 Z', 0.7)}`,
  sparkle: `${shape('M28 6 L34 26 L54 32 L34 38 L28 58 L22 38 L2 32 L22 26 Z', G('gold'))}${shape('M50 4 L53 12 L61 15 L53 18 L50 26 L47 18 L39 15 L47 12 Z', '#fff')}`,
} as const;

export type CfIconName = keyof typeof ART;

const BY_EMOJI: Record<string, CfIconName> = {
  '🪙': 'coin', '💰': 'sack', '👑': 'crown', '⚔️': 'swords', '🛠️': 'hammer', '⚡': 'bolt', '🏹': 'bow', '🎯': 'target',
  '🔮': 'orb', '💣': 'bomb', '❄️': 'snow', '🧱': 'wall', '🏰': 'castle', '💀': 'skull', '☠️': 'skull', '🛡️': 'shield',
  '🔒': 'lock', '★': 'star', '🎁': 'gift', '🥁': 'drum', '🔥': 'flame', '💡': 'bulb', '✨': 'sparkle',
};
const PATTERN = new RegExp(`(${Object.keys(BY_EMOJI).join('|')})`);

const urls = {} as Record<CfIconName, string>;
for (const name of Object.keys(ART) as CfIconName[]) {
  urls[name] = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64"><defs>${DEFS}</defs>${ART[name]}</svg>`)}`;
}
export const cfIconUrl = (name: CfIconName): string => urls[name];

/** Cuts a label into plain words and icon names, in order. */
export function splitCfIcons(text: string): Array<string | { icon: CfIconName }> {
  return text
    .split(PATTERN)
    .filter((part) => part !== '')
    .map((part) => (Object.hasOwn(BY_EMOJI, part) ? { icon: BY_EMOJI[part] } : part));
}

const images = new Map<CfIconName, HTMLImageElement>();
/** Decodes every icon for canvas use. Resolves once they can be drawn. */
export async function loadCfIconImages(): Promise<void> {
  await Promise.all(
    (Object.keys(ART) as CfIconName[]).map(async (name) => {
      const img = new Image();
      img.src = urls[name];
      await img.decode();
      images.set(name, img);
    })
  );
}
/** The decoded drawing for a symbol, or undefined before loadCfIconImages has finished. */
export const cfIconImage = (symbol: string): HTMLImageElement | undefined => images.get(BY_EMOJI[symbol]);
