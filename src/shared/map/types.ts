export type CityStatus = 'liberated' | 'active' | 'locked';

export type LabelSide = 'left' | 'right' | 'above' | 'below';

export interface CityCheckpointDef {
  id: string;
  order: number;
  stageNumber: number;
  nameEn: string;
  nameAr: string;
  /** The city alone, without the checkpoint's descriptor ("Cairo", not "Cairo Outskirts"). */
  shortEn: string;
  shortAr: string;
  /** Map coordinate inside MAP_SIZE. */
  x: number;
  y: number;
  /** Where the name sits, so that no name lands on a neighbour. */
  side: LabelSide;
  isBoss: boolean;
  taglineEn: string;
  taglineAr: string;
}

export interface WorldMapProps {
  cityStatuses: Record<string, CityStatus>;
  /**
   * The player's highest reachable stage. The launch button disables on this, the same rule the
   * engine's startMission guard enforces, so the map cannot offer a stage the guard refuses.
   */
  highestStage: number;
  /** Star ratings per cityId (0..5). */
  cityStars: Record<string, number>;
  selectedCityId: string;
  isAr: boolean;
  onSelectCity: (city: CityCheckpointDef) => void;
  onLaunchCity: (city: CityCheckpointDef) => void;
}
