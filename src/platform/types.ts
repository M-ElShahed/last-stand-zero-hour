import type { User } from '../firebase';
import type { Lang } from '../shared/data/platformData';

export type PlayableGameId =
  | 'last-stand'
  | 'crownfall'
  | 'hero-tower-math'
  | 'crowd-clash'
  | 'pull-the-pin'
  | 'bridge-sniper';
export type CatalogGameId = PlayableGameId;

export interface GameCardSummary {
  highestStage: number;
  totalStars: number;
  currency: number;
}

export interface GameCatalogEntry {
  id: CatalogGameId;
  playable: boolean;
  featured?: boolean;
  isBeta?: boolean;
  badgeEn: string;
  badgeAr: string;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  descEn: string;
  descAr: string;
  coverUrl?: string;
  emoji: string;
  accent: string;
  gradient: string;
  tagsEn: string[];
  tagsAr: string[];
  maxStage: number;
  currencyEmoji?: string;
  currencyDefault?: number;
  saveKey?: string;
  hasCloudSave?: boolean;
  hasLeaderboard?: boolean;
  supportsEndless?: boolean;
}

export type BugReportGameId =
  | 'platform'
  | 'last-stand'
  | 'crownfall'
  | 'hero-tower-math'
  | 'crowd-clash'
  | 'pull-the-pin'
  | 'bridge-sniper';

export interface BugReportContext {
  gameId: BugReportGameId;
  stage: number;
  heroId?: string;
  weaponId?: string;
}

export interface GameShellProps {
  user: User | null;
  lang: Lang;
  setLang: (lang: Lang) => void;
  onExitToHub: () => void;
  onOpenAuth: () => void;
  onOpenAdmin: () => void;
  onOpenBugReport: (ctx: BugReportContext) => void;
  onPlatformRunComplete: (gameId: PlayableGameId, xpGain: number) => void;
  isAdmin: boolean;
}

export function computePlatformLevel(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  while (level < 100) {
    const need = 220 + (level - 1) * 90;
    if (remaining < need) {
      return {
        level,
        currentLevelXp: remaining,
        nextLevelXp: need,
        progressPct: Math.min(100, Math.round((remaining / need) * 100)),
      };
    }
    remaining -= need;
    level += 1;
  }
  return { level: 100, currentLevelXp: 1, nextLevelXp: 1, progressPct: 100 };
}
