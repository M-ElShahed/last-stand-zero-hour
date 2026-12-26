import React from 'react';
import { ArrowLeft, Bug, Globe, Trophy, Volume2, VolumeX } from 'lucide-react';
import './shared-ui.css';

export interface GameTopBarProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  isAr: boolean;
  onBack: () => void;
  resources?: React.ReactNode;
  muted?: boolean;
  onToggleMute?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenBugReport?: () => void;
  onToggleLang?: () => void;
  extraRight?: React.ReactNode;
}

export const GameTopBar: React.FC<GameTopBarProps> = ({
  title,
  subtitle,
  icon,
  isAr,
  onBack,
  resources,
  muted,
  onToggleMute,
  onOpenLeaderboard,
  onOpenBugReport,
  onToggleLang,
  extraRight,
}) => (
  <header className="adg-topbar">
    <div className="adg-topbar-left">
      <button type="button" className="adg-icon-btn" onClick={onBack} aria-label={isAr ? 'رجوع' : 'Back'}>
        <ArrowLeft size={16} />
      </button>
      {resources}
    </div>

    <div className="adg-topbar-brand">
      {icon}
      <div>
        <b>{title}</b>
        {subtitle && <small>{subtitle}</small>}
      </div>
    </div>

    <div className="adg-topbar-right">
      {extraRight}
      {onOpenBugReport && (
        <button type="button" className="adg-icon-btn" onClick={onOpenBugReport} aria-label="Report Bug">
          <Bug size={15} color="#fca5a5" />
        </button>
      )}
      {onOpenLeaderboard && (
        <button type="button" className="adg-icon-btn" onClick={onOpenLeaderboard} aria-label="Leaderboard">
          <Trophy size={15} color="#fde047" />
        </button>
      )}
      {onToggleMute && (
        <button type="button" className="adg-icon-btn" onClick={onToggleMute} aria-label="Audio">
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      )}
      {onToggleLang && (
        <button type="button" className="adg-icon-btn" onClick={onToggleLang} aria-label="Language">
          <Globe size={15} />
        </button>
      )}
    </div>
  </header>
);
