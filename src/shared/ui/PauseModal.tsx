import React from 'react';
import { ArrowLeft, Play, RotateCcw, X } from 'lucide-react';
import './shared-ui.css';

export interface PauseModalProps {
  isAr: boolean;
  onResume: () => void;
  onRestart?: () => void;
  onExit: () => void;
  exitLabel?: string;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isAr,
  onResume,
  onRestart,
  onExit,
  exitLabel,
}) => (
  <div className="adg-modal-layer">
    <section className="adg-modal-card">
      <button
        type="button"
        onClick={onResume}
        aria-label={isAr ? 'إغلاق' : 'Close'}
        style={{ position: 'absolute', top: 10, insetInlineEnd: 10, background: 'transparent', border: 0, color: '#cbd5e1', cursor: 'pointer' }}
      >
        <X size={18} />
      </button>
      <div className="adg-kicker">{isAr ? 'إيقاف مؤقت' : 'PAUSED'}</div>
      <h2>{isAr ? 'اللعبة متوقفة' : 'Game Paused'}</h2>
      <div className="adg-modal-actions">
        <button type="button" className="adg-btn-primary" onClick={onResume}>
          <Play size={16} fill="currentColor" />
          <span>{isAr ? 'استكمال' : 'RESUME'}</span>
        </button>
        {onRestart && (
          <button type="button" className="adg-btn-secondary" onClick={onRestart}>
            <RotateCcw size={15} />
            <span>{isAr ? 'إعادة الجولة' : 'RESTART'}</span>
          </button>
        )}
        <button type="button" className="adg-btn-secondary" onClick={onExit}>
          <ArrowLeft size={15} />
          <span>{exitLabel || (isAr ? 'الخروج' : 'EXIT')}</span>
        </button>
      </div>
    </section>
  </div>
);
