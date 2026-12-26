export type ChamberPayload = 'gold' | 'lava' | 'water' | 'monster' | 'empty';

export interface PinChamber {
  id: string;
  labelEn: string;
  labelAr: string;
  payload: ChamberPayload;
  /** Pin color accent */
  pinColor: number;
  /** Grid position in the 3D tower (-1 left, 0 center, 1 right; row 0 bottom .. 2 top) */
  col: number;
  row: number;
  /** If true, pulling this pin clears the center blocker into the hero vault */
  dropsTo: 'mix' | 'hero' | 'monster';
}

export interface PullThePinStage {
  id: number;
  titleEn: string;
  titleAr: string;
  hintEn: string;
  hintAr: string;
  reward: number;
  hasMonster: boolean;
  /** Ordered sequence of pin pulls that guarantees victory, or rule-based validation */
  chambers: PinChamber[];
}

export interface PullThePinSave {
  highestStage: number;
  totalStars: number;
  coins: number;
  stageStars: Record<string, number>;
}

export const PTP_SAVE_KEY = 'adgames_pull_the_pin_guest_v1';

export function loadPullThePinSave(): PullThePinSave {
  try {
    const raw = localStorage.getItem(PTP_SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PullThePinSave>;
      return {
        highestStage: Math.max(1, Math.min(15, Number(p.highestStage) || 1)),
        totalStars: Math.max(0, Number(p.totalStars) || 0),
        coins: Math.max(0, Number(p.coins) || 0),
        stageStars: p.stageStars && typeof p.stageStars === 'object' ? p.stageStars : {},
      };
    }
  } catch { /* ignore */ }
  return { highestStage: 1, totalStars: 0, coins: 0, stageStars: {} };
}

export const PTP_STAGES: PullThePinStage[] = Array.from({ length: 15 }, (_, idx) => {
  const id = idx + 1;
  const hasWater = id >= 2;
  const hasLava = id >= 2;
  const hasMonster = id >= 4;
  const extraHazard = id >= 7;

  const chambers: PinChamber[] = [];
  if (hasWater) {
    chambers.push({
      id: 'water_pin',
      labelEn: 'Water Pin',
      labelAr: 'دبوس الماء',
      payload: 'water',
      pinColor: 0x38bdf8,
      col: -1,
      row: 2,
      dropsTo: 'mix',
    });
  }
  if (hasLava) {
    chambers.push({
      id: 'lava_pin',
      labelEn: 'Lava Pin',
      labelAr: 'دبوس الحمم',
      payload: 'lava',
      pinColor: 0xf97316,
      col: 1,
      row: 2,
      dropsTo: hasMonster ? 'monster' : 'mix',
    });
  }
  if (hasMonster) {
    chambers.push({
      id: 'monster_pin',
      labelEn: 'Cage Pin',
      labelAr: 'دبوس الوحش',
      payload: 'monster',
      pinColor: 0xa855f7,
      col: 1,
      row: 1,
      dropsTo: 'hero',
    });
  }
  if (extraHazard) {
    chambers.push({
      id: 'steam_pin',
      labelEn: 'Trap Pin',
      labelAr: 'دبوس الفخ',
      payload: 'lava',
      pinColor: 0xef4444,
      col: -1,
      row: 1,
      dropsTo: 'mix',
    });
  }
  chambers.push({
    id: 'gold_pin',
    labelEn: 'Gold Pin',
    labelAr: 'دبوس الذهب',
    payload: 'gold',
    pinColor: 0xfbbf24,
    col: 0,
    row: hasWater || hasLava ? 1 : 2,
    dropsTo: 'hero',
  });

  const themes = [
    ['Golden Vault', 'خزنة الذهب'],
    ['Cooling Stream', 'تيار الماء'],
    ['Twin Gates', 'البوابتان'],
    ['Goblin Guard', 'حارس الغوبلن'],
    ['Ember Chamber', 'غرفة الجمر'],
    ['Stone Bridge', 'جسر الصخر'],
    ['Obsidian Puzzle', 'لغز الأوبسيديان'],
    ['Royal Trap', 'فخ الملك'],
    ['Lava Cascade', 'شلال الحمم'],
    ['Monster Pit', 'حفرة الوحوش'],
    ['Frost & Fire', 'الجليد والنار'],
    ['Treasure Maze', 'متاهة الكنز'],
    ['Dragon Vault', 'خزنة التنين'],
    ['King’s Trial', 'اختبار الملك'],
    ['Grand Treasury', 'الخزنة الكبرى'],
  ];
  const [titleEn, titleAr] = themes[idx];

  return {
    id,
    titleEn,
    titleAr,
    hintEn: !hasLava
      ? 'Pull the Gold pin to collect the treasure!'
      : hasMonster
        ? 'Drop Water first, then neutralize Lava on the Monster before pulling Gold!'
        : 'Drop Water & Lava together to turn Lava into Stone, then pull Gold!',
    hintAr: !hasLava
      ? 'اسحب دبوس الذهب عشان تاخد الكنز!'
      : hasMonster
        ? 'نزّل الماء الأول وبعدين الحمم على الوحش قبل ما تسحب الذهب!'
        : 'اجمع الماء مع الحمم لتحويلها لصخر آمن، وبعدين اسحب الذهب!',
    reward: 65 + id * 15,
    hasMonster,
    chambers,
  };
});

export interface PinSimState {
  pulled: string[];
  waterInMix: boolean;
  lavaInMix: boolean;
  stoneCreated: boolean;
  monsterAlive: boolean;
  outcome: 'playing' | 'won' | 'lost';
  messageEn: string;
  messageAr: string;
}

export function createInitialPinSim(stage: PullThePinStage): PinSimState {
  return {
    pulled: [],
    waterInMix: false,
    lavaInMix: false,
    stoneCreated: false,
    monsterAlive: stage.hasMonster,
    outcome: 'playing',
    messageEn: stage.hintEn,
    messageAr: stage.hintAr,
  };
}

export function pullPinStep(stage: PullThePinStage, sim: PinSimState, pinId: string): PinSimState {
  if (sim.outcome !== 'playing' || sim.pulled.includes(pinId)) return sim;
  const chamber = stage.chambers.find((c) => c.id === pinId);
  if (!chamber) return sim;

  const next: PinSimState = { ...sim, pulled: [...sim.pulled, pinId] };
  const activeLavaInMix = stage.chambers.some(
    (c) => c.payload === 'lava' && c.dropsTo === 'mix' && next.pulled.includes(c.id)
  );
  const dangerLavaRemaining = stage.chambers.some(
    (c) => c.payload === 'lava' && !next.pulled.includes(c.id)
  );

  if (chamber.payload === 'water') {
    next.waterInMix = true;
    if (next.lavaInMix) {
      next.stoneCreated = true;
      next.lavaInMix = false;
      next.messageEn = '💧+🔥 Turned to safe STONE!';
      next.messageAr = '💧+🔥 تحولت الحمم لصخر آمن!';
    } else {
      next.messageEn = 'Water ready! Lava will turn to stone.';
      next.messageAr = 'الماء جاهز! الحمم هتتحول لصخر.';
    }
    return next;
  }

  if (chamber.payload === 'lava') {
    if (chamber.dropsTo === 'monster' && next.monsterAlive) {
      next.monsterAlive = false;
      next.messageEn = '🔥 Lava defeated the monster!';
      next.messageAr = '🔥 الحمم قضت على الوحش!';
      if (next.waterInMix) {
        next.stoneCreated = true;
      } else {
        next.lavaInMix = true;
      }
      return next;
    }
    if (next.waterInMix) {
      next.stoneCreated = true;
      next.messageEn = '💨 Steam! Lava cooled into safe stone.';
      next.messageAr = '💨 بخار! بردت الحمم وبقت صخر آمن.';
      return next;
    }
    next.lavaInMix = true;
    next.outcome = 'lost';
    next.messageEn = '🔥 Uncooled lava spilled into the vault!';
    next.messageAr = '🔥 الحمم الساخنة وقعت في الخزنة!';
    return next;
  }

  if (chamber.payload === 'monster') {
    if (next.monsterAlive) {
      next.outcome = 'lost';
      next.messageEn = '👹 Monster escaped before being defeated!';
      next.messageAr = '👹 الوحش هرب قبل ما تقضي عليه!';
    } else {
      next.messageEn = 'Monster cage cleared!';
      next.messageAr = 'تم فتح قفص الوحش بأمان!';
    }
    return next;
  }

  if (chamber.payload === 'gold') {
    if (next.monsterAlive) {
      next.outcome = 'lost';
      next.messageEn = '👹 The monster stole your gold!';
      next.messageAr = '👹 الوحش سرق الذهب!';
      return next;
    }
    if (activeLavaInMix && !next.waterInMix) {
      next.outcome = 'lost';
      next.messageEn = '🔥 Lava melted the gold!';
      next.messageAr = '🔥 الحمم حرقت الذهب!';
      return next;
    }
    if (dangerLavaRemaining && !next.waterInMix) {
      next.outcome = 'lost';
      next.messageEn = '⚠️ Cool the lava with Water first!';
      next.messageAr = '⚠️ برّد الحمم بالماء الأول!';
      return next;
    }
    next.outcome = 'won';
    next.messageEn = '🏆 Treasure safely delivered to your hero!';
    next.messageAr = '🏆 وصل الكنز للبطل بأمان!';
    return next;
  }

  return next;
}
