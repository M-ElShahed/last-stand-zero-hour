import React from 'react';
import { Lock } from 'lucide-react';
import './shared-ui.css';

export interface StageSelectGridProps {
  totalStages: number;
  highestUnlocked: number;
  selectedStage: number;
  stageStars: Record<string, number>;
  onSelect: (stage: number) => void;
}

export const StageSelectGrid: React.FC<StageSelectGridProps> = ({
  totalStages,
  highestUnlocked,
  selectedStage,
  stageStars,
  onSelect,
}) => (
  <div className="adg-stage-grid">
    {Array.from({ length: totalStages }, (_, idx) => {
      const stageNum = idx + 1;
      const locked = stageNum > highestUnlocked;
      const stars = stageStars[`s${stageNum}`] ?? stageStars[String(stageNum)] ?? 0;
      return (
        <button
          key={stageNum}
          type="button"
          disabled={locked}
          className={`adg-stage-cell ${selectedStage === stageNum ? 'selected' : ''}`}
          onClick={() => onSelect(stageNum)}
        >
          <span>{locked ? <Lock size={13} /> : stageNum}</span>
          <small>{locked ? '—' : stars > 0 ? '★'.repeat(Math.min(3, stars)) : '☆☆☆'}</small>
        </button>
      );
    })}
  </div>
);
