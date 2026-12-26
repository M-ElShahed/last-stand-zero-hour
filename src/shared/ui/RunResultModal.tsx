import React from 'react';
import { Home, Play, RotateCcw, Star } from 'lucide-react';
import './shared-ui.css';

export interface RunResultModalProps {
  victory: boolean;
  isAr: boolean;
  title: string;
  subtitle?: string;
  stars?: number;
  emoji?: string;
  rewardText?: string;
  children?: React.ReactNode;
  primaryLabel: string;
  onPrimary: () => void;
  retryLabel?: string;
  onRetry?: () => void;
  onExit?: () => void;
  exitLabel?: string;
}

export const RunResultModal: React.FC<RunResultModalProps> = ({
  victory,
  isAr,
  title,
  subtitle,
  stars,
  emoji,
  rewardText,
  children,
  primaryLabel,
  onPrimary,
  retryLabel,
  onRetry,
  onExit,
  exitLabel,
}) => (
  <div className="adg-modal-layer">
    <section className="adg-modal-card">
      <div style={{ fontSize: 52 }}>{emoji || (victory ? '🏆' : '🛡️')}</div>
      <div className="adg-kicker">{victory ? (isAr ? 'انتصار!' : 'VICTORY') : isAr ? 'حاول تاني' : 'TRY AGAIN'}</div>
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
      {typeof stars === 'number' && (
        <div className="adg-stars-row">
          {[1, 2, 3].map((n) => (
            <Star
              key={n}
              size={30}
              fill={n <= stars ? '#fbbf24' : 'transparent'}
              color={n <= stars ? '#fbbf24' : '#64748b'}
            />
          ))}
        </div>
      )}
      {children}
      {rewardText && <p style={{ fontWeight: 900, color: '#fde047', fontSize: 15, marginTop: 8 }}>{rewardText}</p>}
      <div className="adg-modal-actions row">
        <button type="button" className="adg-btn-primary" onClick={onPrimary}>
          <Play size={15} fill="currentColor" />
          <span>{primaryLabel}</span>
        </button>
        {onRetry && (
          <button type="button" className="adg-btn-secondary" onClick={onRetry}>
            <RotateCcw size={15} />
            <span>{retryLabel || (isAr ? 'إعادة' : 'RETRY')}</span>
          </button>
        )}
      </div>
      {onExit && (
        <div className="adg-modal-actions" style={{ marginTop: 8 }}>
          <button type="button" className="adg-btn-secondary" onClick={onExit}>
            <Home size={15} />
            <span>{exitLabel || (isAr ? 'العودة للألعاب' : 'BACK TO HUB')}</span>
          </button>
        </div>
      )}
    </section>
  </div>
);
