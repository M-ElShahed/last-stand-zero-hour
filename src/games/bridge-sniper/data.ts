export interface BridgeVehicleDef {
  id: string;
  lane: number; // -1, 0, 1
  row: number;  // 0 (front/exit) .. 3 (back)
  color: number;
  kind: 'pickup' | 'truck';
  armored?: boolean;
}

export interface BridgeBarrelDef {
  id: string;
  lane: number;
  z: number; // negative = farther on bridge
  blastRadius: number;
}

export interface BridgeStageDef {
  id: number;
  titleEn: string;
  titleAr: string;
  ammo: number;
  hordeCount: number;
  hordeSpeed: number;
  reward: number;
  vehicles: BridgeVehicleDef[];
  barrels: BridgeBarrelDef[];
}

export interface BridgeSniperSave {
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
}

export const BS_SAVE_KEY = 'adgames_bridge_sniper_guest_v1';

export function loadBridgeSniperSave(): BridgeSniperSave {
  try {
    const raw = localStorage.getItem(BS_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<BridgeSniperSave>;
      return {
        highestStage: Math.max(1, Math.min(12, Number(p.highestStage) || 1)),
        totalStars: Math.max(0, Number(p.totalStars) || 0),
        coins: Math.max(0, Number(p.coins) || 0),
        stageStars: p.stageStars && typeof p.stageStars === 'object' ? p.stageStars : {},
      };
    }
  } catch { /* ignore */ }
  return { highestStage: 1, totalStars: 0, coins: 0, stageStars: {} };
}

const VEHICLE_COLORS = [0x38bdf8, 0xfbbf24, 0x34d399, 0xa855f7, 0xfb7185, 0xf97316];

export const BS_STAGES: BridgeStageDef[] = Array.from({ length: 12 }, (_, idx) => {
  const id = idx + 1;
  const carCount = Math.min(6, 3 + Math.floor(idx / 2));
  const vehicles: BridgeVehicleDef[] = [];
  for (let i = 0; i < carCount; i++) {
    const lane = (i % 3) - 1;
    const row = Math.floor(i / 3);
    vehicles.push({
      id: `car_${i}`,
      lane,
      row,
      color: VEHICLE_COLORS[(i + idx) % VEHICLE_COLORS.length],
      kind: i % 2 === 0 ? 'pickup' : 'truck',
      armored: id >= 5 && i % 3 === 0,
    });
  }

  const barrelCount = Math.min(4, 2 + Math.floor(idx / 3));
  const barrels: BridgeBarrelDef[] = [];
  for (let b = 0; b < barrelCount; b++) {
    barrels.push({
      id: `barrel_${b}`,
      lane: ((b + idx) % 3) - 1,
      z: -12 - b * 6,
      blastRadius: 8 + Math.min(4, idx * 0.4),
    });
  }

  return {
    id,
    titleEn: `Bridge Sector ${id}`,
    titleAr: `قطاع الكوبري ${id}`,
    ammo: barrelCount + 2,
    hordeCount: 8 + id * 3,
    hordeSpeed: 1.15 + id * 0.11,
    reward: 75 + id * 18,
    vehicles,
    barrels,
  };
});
