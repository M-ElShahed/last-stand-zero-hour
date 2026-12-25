import type { Combatant } from './math';
export interface TowerStage {
  id: number; tower: number; floor: number; name: string; theme: string; themeColor: number;
  startPower: number; targetPower: number; enemy: Combatant; bonusEnemy: Combatant;
  boss: Combatant; challenge: string; recommendedPower: number;
}
const towers = [
  { name: 'Greenkeep', theme: 'Verdant Kingdom', color: 0x4ade80 },
  { name: 'Ember Spire', theme: 'Ashen Forge', color: 0xfb923c },
  { name: 'Frosthold', theme: 'Frozen Reach', color: 0x67e8f9 },
  { name: 'Storm Citadel', theme: 'Thunder Realm', color: 0xa78bfa },
  { name: 'Dragon Crown', theme: 'The Final Keep', color: 0xf87171 },
];
const enemyNames = ['Goblin Scout', 'Orc Brute', 'Tower Archer', 'Shield Guard', 'Splitter'];
const kinds: Combatant['kind'][] = ['goblin', 'orc', 'archer', 'shield', 'splitter'];
export const TOWER_STAGES: TowerStage[] = Array.from({ length: 30 }, (_, index) => {
  const id = index + 1, tower = Math.floor(index / 6), floor = index % 6 + 1;
  const startPower = 20 + tower * 24 + floor * 8;
  const enemyPower = Math.round(startPower * (0.48 + floor * 0.055));
  const boss = floor === 6;
  const enemyKind = kinds[(index + tower) % kinds.length];
  return {
    id, tower: tower + 1, floor, name: `${towers[tower].name} • Floor ${floor}`,
    theme: towers[tower].theme, themeColor: towers[tower].color,
    startPower, targetPower: Math.round(startPower * 1.75),
    enemy: { id: `enemy-${id}`, name: enemyNames[(index + tower) % enemyNames.length], power: enemyPower, hp: enemyPower, kind: enemyKind },
    bonusEnemy: { id: `elite-${id}`, name: 'Elite Guardian', power: Math.round(enemyPower * 1.3), hp: Math.round(enemyPower * 1.3), kind: 'orc' },
    boss: { id: `boss-${id}`, name: ['Stone Warden', 'Cinder Golem', 'Frostfang', 'Stormcaller', 'The Dragon King'][tower], power: Math.round(startPower * (boss ? 2.25 : 1.7)), hp: Math.round(startPower * (boss ? 2.25 : 1.7)), kind: 'guardian', boss: true },
    challenge: ['Collect the royal chest', 'Defeat the elite guard', 'Finish with 60% power', 'Claim both side rewards'][index % 4],
    recommendedPower: Math.round(startPower * (boss ? 1.35 : 0.9)),
  };
});
export function getStage(id: number): TowerStage { return TOWER_STAGES[Math.max(0, Math.min(29, id - 1))]; }
export function getUnlockedStage(highestStage: number): number { return Math.max(1, Math.min(30, highestStage)); }
