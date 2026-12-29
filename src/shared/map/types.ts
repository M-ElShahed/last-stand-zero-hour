export type WorldRegionId = 'africa' | 'europe' | 'middle_east' | 'asia' | 'americas';

export type CityStatus = 'liberated' | 'active' | 'locked';

export interface CityCheckpointDef {
  id: string;
  regionId: WorldRegionId;
  order: number;
  nameEn: string;
  nameAr: string;
  /** The city alone, without the checkpoint's descriptor ("Cairo", not "Cairo Outskirts"). */
  shortEn?: string;
  shortAr?: string;
  /** Map coordinate inside the 1000x520 SVG world viewBox */
  x: number;
  y: number;
  isBoss?: boolean;
  /** Optional stage number link for campaign wiring (e.g. 1..5 in Africa) */
  stageNumber?: number;
  taglineEn?: string;
  taglineAr?: string;
}

export interface WorldRegionDef {
  id: WorldRegionId;
  nameEn: string;
  nameAr: string;
  /** Focused SVG viewBox ("minX minY width height") for smooth mobile zoom */
  viewBox: string;
  /** Whether this region is open for play in the current build */
  unlocked: boolean;
  /** Stylized continent outline path(s) in the 1000x520 world viewBox */
  paths: string[];
  labelX: number;
  labelY: number;
  cities: CityCheckpointDef[];
}

export interface WorldMapProps {
  /** Override regions; defaults to the built-in global blueprint */
  regions?: WorldRegionDef[];
  /** Currently focused region id, or 'world' for full-globe overview */
  initialFocus?: WorldRegionId | 'world';
  /** Map of cityId -> status override (defaults to active for first unlocked city, else locked) */
  cityStatuses?: Record<string, CityStatus>;
  /**
   * The player's highest reachable stage. The launch button disables on this, the same rule the
   * engine's startMission guard enforces, so the map cannot offer a stage the guard refuses.
   */
  highestStage?: number;
  /** Optional star ratings per cityId (0..5) */
  cityStars?: Record<string, number>;
  /** Selected city id (controlled or uncontrolled) */
  selectedCityId?: string | null;
  /** Arabic / English localization */
  isAr?: boolean;
  /** Called when the player taps a city node */
  onSelectCity?: (city: CityCheckpointDef) => void;
  /** Called when the player taps Play/Deploy on an unlocked city card */
  onLaunchCity?: (city: CityCheckpointDef) => void;
  /** Optional compact className */
  className?: string;
}
