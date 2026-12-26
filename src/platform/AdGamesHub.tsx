import React from 'react';
import {
  Activity,
  Bug,
  Calendar,
  Cloud,
  Crown,
  Gamepad2,
  Globe,
  Lock,
  LogOut,
  Play,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  signOutUser,
  type CrownfallProfileDoc,
  type HeroTowerProfileDoc,
  type PlatformProfileDoc,
  type PlayerProfileDoc,
  type User,
} from '../firebase';
import type { Lang } from '../game/data';
import { GAME_CATALOG } from './registry';
import { computePlatformLevel, type PlayableGameId } from './types';

interface Props {
  user: User | null;
  lang: Lang;
  setLang: (l: Lang) => void;
  platformProfile: PlatformProfileDoc;
  lastStandSummary: Pick<PlayerProfileDoc, 'highestStage' | 'totalStars' | 'gold'> | null;
  crownfallSummary: Pick<CrownfallProfileDoc, 'highestStage' | 'totalStars' | 'gold'> | null;
  heroTowerSummary: Pick<HeroTowerProfileDoc, 'highestStage' | 'totalStars' | 'coins'> | null;
  crowdClashSummary: { highestStage: number; totalStars: number; coins: number } | null;
  canClaimDaily: boolean;
  isAdmin: boolean;
  onSelectGame: (id: PlayableGameId) => void;
  onOpenAuth: () => void;
  onOpenDaily: () => void;
  onOpenAdmin: () => void;
  onOpenBugReport: () => void;
}

export const AdGamesHub: React.FC<Props> = ({
  user,
  lang,
  setLang,
  platformProfile,
  lastStandSummary,
  crownfallSummary,
  heroTowerSummary,
  crowdClashSummary,
  canClaimDaily,
  isAdmin,
  onSelectGame,
  onOpenAuth,
  onOpenDaily,
  onOpenAdmin,
  onOpenBugReport,
}) => {
  const isAr = lang === 'ar';
  const lvlInfo = computePlatformLevel(platformProfile.platformXp || 0);
  const displayName =
    user?.displayName ||
    user?.email?.split('@')[0] ||
    platformProfile.displayName ||
    (isAr ? 'لاعب ضيف' : 'Guest Player');

  return (
    <div className="hub-shell">
      {/* Top Bar */}
      <div className="top-bar interactive" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
        <div className="hub-brand">
          <div className="hub-brand-icon">
            <Gamepad2 size={17} color="#fef08a" />
          </div>
          <div>
            <div className="hub-brand-name">AdGames</div>
            <div className="hub-brand-sub">{isAr ? 'ألعاب الإعلانات الحقيقية' : 'Real 3D Ad Games'}</div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {user ? (
            <button
              type="button"
              className="auth-btn signed"
              onClick={() => signOutUser()}
              title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            >
              <Cloud size={12} />
              <span>{displayName.split(' ')[0]}</span>
              <LogOut size={11} />
            </button>
          ) : (
            <button type="button" className="auth-btn" onClick={onOpenAuth}>
              <Cloud size={12} />
              <span>{isAr ? 'حفظ الحساب' : 'Save Account'}</span>
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenDaily}
            aria-label="Daily Rewards"
            style={{ position: 'relative' }}
          >
            <Calendar size={14} color="#fbbf24" />
            {canClaimDaily && <span className="notif-dot" style={{ top: -2, right: -2 }} />}
          </button>
          <button type="button" className="icon-btn" onClick={onOpenBugReport} aria-label="Report Bug">
            <Bug size={14} color="#fca5a5" />
          </button>
          {isAdmin && (
            <button type="button" className="icon-btn admin-entry" onClick={onOpenAdmin} aria-label="Admin">
              <Activity size={14} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setLang(isAr ? 'en' : 'ar')}
            aria-label="Language"
          >
            <Globe size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Hub Content */}
      <div className="hub-scroll">
        {/* Unified Platform Profile Banner */}
        <div className="hub-profile-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="hub-avatar">
                <Crown size={18} color="#fef08a" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {displayName}
                  </span>
                  <span className="hub-lvl-pill">Lv.{lvlInfo.level}</span>
                </div>
                <div style={{ fontSize: 11, color: '#bae6fd', marginTop: 1 }}>
                  {isAr
                    ? `بروفايل AdGames الموحد • ${platformProfile.totalRunsPlayed || 0} جولة`
                    : `Unified AdGames Profile • ${platformProfile.totalRunsPlayed || 0} Runs`}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'end', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#fde047' }}>
                {platformProfile.platformXp || 0} XP
              </div>
              <div style={{ fontSize: 10, color: '#7dd3fc' }}>
                {lvlInfo.currentLevelXp}/{lvlInfo.nextLevelXp}
              </div>
            </div>
          </div>

          <div className="mission-progress-track" style={{ marginTop: 9, height: 7 }}>
            <div
              className="mission-progress-fill"
              style={{
                width: `${lvlInfo.progressPct}%`,
                background: 'linear-gradient(90deg, #fbbf24, #38bdf8)',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 7, fontSize: 10.5, color: '#a7f3d0' }}>
            <span>
              <Sparkles size={11} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />
              {isAr ? 'حفظ مستقل لكل لعبة + مستوى موحد' : 'Separate per-game saves + unified rank'}
            </span>
            <span style={{ color: '#fde047', fontWeight: 800 }}>
              {isAr ? 'بدون إعلانات 0%' : '0% Ads'}
            </span>
          </div>
        </div>

        {/* Playable Games Section */}
        <div className="hub-section-title">
          <span>{isAr ? '🔥 ألعاب جاهزة للعب الآن' : '🔥 Playable Now (3D)'}</span>
          <span className="stat-badge" style={{ color: '#34d399' }}>4 LIVE</span>
        </div>

        <div className="hub-games-list">
          {GAME_CATALOG.filter((g) => g.playable).map((game) => {
            const stats =
              game.id === 'last-stand'
                ? lastStandSummary
                : game.id === 'crownfall'
                  ? crownfallSummary
                  : game.id === 'hero-tower-math'
                    ? heroTowerSummary
                    : game.id === 'crowd-clash'
                      ? crowdClashSummary
                      : null;
            const currency =
              game.id === 'hero-tower-math'
                ? (heroTowerSummary?.coins ?? 120)
                : game.id === 'crowd-clash'
                  ? (crowdClashSummary?.coins ?? 120)
                  : game.id === 'last-stand'
                    ? (lastStandSummary?.gold ?? 100)
                    : game.id === 'crownfall'
                      ? (crownfallSummary?.gold ?? 100)
                      : 0;
            const maxStage = game.id === 'hero-tower-math' ? 30 : game.id === 'crowd-clash' ? 10 : 15;
            return (
              <div
                key={game.id}
                className="hub-game-card playable"
                style={{ background: game.gradient, borderColor: `${game.accent}88` }}
                onClick={() => onSelectGame(game.id as PlayableGameId)}
              >
                <div className="hub-game-top">
                  {game.coverUrl ? (
                    <img src={game.coverUrl} alt={game.titleEn} className="hub-game-cover" />
                  ) : (
                    <div className="hub-game-cover emoji">{game.emoji}</div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className="hub-game-badge" style={{ color: game.accent, borderColor: `${game.accent}66` }}>
                      {isAr ? game.badgeAr : game.badgeEn}
                    </span>
                    <div className="hub-game-title">{isAr ? game.titleAr : game.titleEn}</div>
                    <div className="hub-game-sub">{isAr ? game.subtitleAr : game.subtitleEn}</div>
                    <div className="hub-game-desc">{isAr ? game.descAr : game.descEn}</div>
                  </div>
                </div>

                <div className="hub-game-footer">
                  <div className="stat-row" style={{ marginTop: 0 }}>
                    <span className="stat-badge">
                      {isAr ? `مرحلة ${stats?.highestStage || 1}/${maxStage}` : `Stage ${stats?.highestStage || 1}/${maxStage}`}
                    </span>
                    <span className="stat-badge" style={{ color: '#fde047' }}>
                      <Star size={10} style={{ verticalAlign: 'middle', marginInlineEnd: 2 }} />
                      {stats?.totalStars || 0}
                    </span>
                    <span className="stat-badge" style={{ color: '#fef08a' }}>
                      🪙 {currency.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="hub-play-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectGame(game.id as PlayableGameId);
                    }}
                  >
                    <Play size={14} fill="currentColor" />
                    <span>{isAr ? 'العب الآن' : 'PLAY'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Upcoming Ad-Games Roadmap Section */}
        <div className="hub-section-title" style={{ marginTop: 16 }}>
          <span>{isAr ? '🚀 قريباً على منصة AdGames' : '🚀 Coming Soon on AdGames'}</span>
          <span className="stat-badge">2 NEXT</span>
        </div>

        <div className="hub-upcoming-grid">
          {GAME_CATALOG.filter((g) => !g.playable).map((game) => (
            <div
              key={game.id}
              className="hub-upcoming-card"
              style={{ background: game.gradient, borderColor: `${game.accent}55` }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 26 }}>{game.emoji}</span>
                <span className="stat-badge" style={{ fontSize: 9, color: game.accent }}>
                  <Lock size={9} style={{ verticalAlign: 'middle', marginInlineEnd: 2 }} />
                  {isAr ? game.badgeAr : game.badgeEn}
                </span>
              </div>
              <div style={{ fontWeight: 900, fontSize: 13.5 }}>{isAr ? game.titleAr : game.titleEn}</div>
              <div style={{ fontSize: 10.5, color: '#bae6fd', marginTop: 2, lineHeight: 1.35 }}>
                {isAr ? game.descAr : game.descEn}
              </div>
              <div className="stat-row" style={{ marginTop: 7 }}>
                {(isAr ? game.tagsAr : game.tagsEn).map((tag) => (
                  <span key={tag} className="stat-badge" style={{ fontSize: 9.5 }}>
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
