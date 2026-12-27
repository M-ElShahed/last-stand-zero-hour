import React from 'react';
import {
  Activity,
  Bug,
  Calendar,
  Cloud,
  Crown,
  Flame,
  Gamepad2,
  Globe,
  Lock,
  LogOut,
  Play,
  Sparkles,
  Star,
} from 'lucide-react';
import type {
  PlatformProfileDoc,
  User,
} from '../firebase';
import { signOutUser } from '../firebase';
import type { Lang } from '../shared/data/platformData';
import { GAME_CATALOG } from './registry';
import { computePlatformLevel, type GameCardSummary, type PlayableGameId } from './types';

interface Props {
  user: User | null;
  lang: Lang;
  setLang: (l: Lang) => void;
  platformProfile: PlatformProfileDoc;
  summaries: Partial<Record<PlayableGameId, GameCardSummary>>;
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
  summaries,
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

  const playableGames = GAME_CATALOG.filter((g) => g.playable);
  const featuredGame = playableGames.find((g) => g.featured) ?? playableGames[0] ?? null;
  const secondaryGames = playableGames.filter((g) => g.id !== featuredGame?.id);
  const upcomingGames = GAME_CATALOG.filter((g) => !g.playable);

  const featuredStats = featuredGame ? summaries[featuredGame.id as PlayableGameId] : undefined;
  const featuredCurrency = featuredStats?.currency ?? featuredGame?.currencyDefault ?? 0;

  return (
    <div className="hub-shell">
      {/* Top Bar */}
      <div className="top-bar interactive hub-topbar">
        <div className="hub-brand">
          <div className="hub-brand-icon">
            <Gamepad2 size={17} color="#fef08a" />
          </div>
          <div>
            <div className="hub-brand-name">AdGames</div>
            <div className="hub-brand-sub">{isAr ? 'منصة ألعاب 3D بدون إعلانات' : 'Real 3D Games • 0% Ads'}</div>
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
              <span>{isAr ? 'حفظ الحساب' : 'Save'}</span>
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
        {/* Compact Unified Profile Strip */}
        <div className="hub-profile-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <div className="hub-avatar">
                <Crown size={16} color="#fef08a" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 900, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {displayName}
                  </span>
                  <span className="hub-lvl-pill">Lv.{lvlInfo.level}</span>
                </div>
                <div style={{ fontSize: 10.5, color: '#bae6fd', marginTop: 1 }}>
                  {isAr
                    ? `${platformProfile.totalRunsPlayed || 0} جولة • حفظ سحابي موحد`
                    : `${platformProfile.totalRunsPlayed || 0} Runs • Unified Cloud Profile`}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'end', flexShrink: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 900, color: '#fde047' }}>
                {platformProfile.platformXp || 0} XP
              </div>
              <div style={{ fontSize: 9.5, color: '#7dd3fc' }}>
                {lvlInfo.currentLevelXp}/{lvlInfo.nextLevelXp}
              </div>
            </div>
          </div>

          <div className="mission-progress-track" style={{ marginTop: 7, height: 6 }}>
            <div
              className="mission-progress-fill"
              style={{
                width: `${lvlInfo.progressPct}%`,
                background: 'linear-gradient(90deg, #fbbf24, #38bdf8)',
              }}
            />
          </div>
        </div>

        {/* Flagship Hero Banner (Last Stand) */}
        {featuredGame && (
          <section className="hub-section" aria-label={isAr ? 'اللعبة الرئيسية' : 'Flagship Game'}>
            <div className="hub-section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Flame size={14} color="#fb923c" />
                {isAr ? 'اللعبة الرئيسية' : 'Flagship Experience'}
              </span>
              <span className="stat-badge" style={{ color: '#38bdf8', borderColor: 'rgba(56,189,248,0.45)' }}>
                {isAr ? 'متاحة الآن' : 'LIVE NOW'}
              </span>
            </div>

            <div
              className="hub-hero-card"
              style={{ borderColor: `${featuredGame.accent}99` }}
              onClick={() => onSelectGame(featuredGame.id as PlayableGameId)}
            >
              <div className="hub-hero-media">
                {featuredGame.coverUrl ? (
                  <img
                    src={featuredGame.coverUrl}
                    alt={isAr ? featuredGame.titleAr : featuredGame.titleEn}
                    className="hub-hero-img"
                  />
                ) : (
                  <div className="hub-hero-img hub-hero-emoji" style={{ background: featuredGame.gradient }}>
                    {featuredGame.emoji}
                  </div>
                )}
                <div className="hub-hero-scrim" />
                <div className="hub-hero-top-pills">
                  <span
                    className="hub-hero-badge"
                    style={{ color: '#e0f2fe', borderColor: `${featuredGame.accent}aa` }}
                  >
                    <Sparkles size={10} />
                    {isAr ? featuredGame.badgeAr : featuredGame.badgeEn}
                  </span>
                  <span className="hub-hero-3d-pill">3D</span>
                </div>
                <div className="hub-hero-headline">
                  <div className="hub-hero-title">
                    {isAr ? featuredGame.titleAr : featuredGame.titleEn}
                  </div>
                  <div className="hub-hero-sub">
                    {isAr ? featuredGame.subtitleAr : featuredGame.subtitleEn}
                  </div>
                </div>
              </div>

              <div className="hub-hero-body">
                <p className="hub-hero-desc">
                  {isAr ? featuredGame.descAr : featuredGame.descEn}
                </p>

                <div className="hub-hero-tags">
                  {(isAr ? featuredGame.tagsAr : featuredGame.tagsEn).map((tag) => (
                    <span key={tag} className="hub-tag-pill">
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="hub-hero-stats">
                  <span className="stat-badge">
                    {isAr
                      ? `مرحلة ${featuredStats?.highestStage || 1}/${featuredGame.maxStage}`
                      : `Stage ${featuredStats?.highestStage || 1}/${featuredGame.maxStage}`}
                  </span>
                  <span className="stat-badge" style={{ color: '#fde047' }}>
                    <Star size={10} style={{ verticalAlign: 'middle', marginInlineEnd: 2 }} />
                    {featuredStats?.totalStars || 0}
                  </span>
                  <span className="stat-badge" style={{ color: '#fef08a' }}>
                    {featuredGame.currencyEmoji || '🪙'} {featuredCurrency.toLocaleString()}
                  </span>
                </div>

                <button
                  type="button"
                  className="hub-hero-cta"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectGame(featuredGame.id as PlayableGameId);
                  }}
                >
                  <Play size={16} fill="currentColor" />
                  <span>{isAr ? 'العب الآن' : 'PLAY NOW'}</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Secondary Playable / Beta Section (Crownfall) */}
        {secondaryGames.length > 0 && (
          <section className="hub-section" style={{ marginTop: 14 }}>
            <div className="hub-section-title">
              <span>{isAr ? '🧪 نسخة تجريبية • متاحة للتجربة' : '🧪 Beta • Early Access'}</span>
              <span className="stat-badge hub-beta-pill">BETA</span>
            </div>

            <div className="hub-games-list">
              {secondaryGames.map((game) => {
                const stats = summaries[game.id as PlayableGameId];
                const currency = stats?.currency ?? game.currencyDefault ?? 0;
                return (
                  <div
                    key={game.id}
                    className="hub-game-card hub-secondary-card playable"
                    style={{ background: game.gradient, borderColor: `${game.accent}77` }}
                    onClick={() => onSelectGame(game.id as PlayableGameId)}
                  >
                    <div className="hub-game-top">
                      {game.coverUrl ? (
                        <img
                          src={game.coverUrl}
                          alt={isAr ? game.titleAr : game.titleEn}
                          className="hub-game-cover hub-secondary-cover"
                        />
                      ) : (
                        <div className="hub-game-cover hub-secondary-cover emoji">{game.emoji}</div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span
                          className={`hub-game-badge${game.isBeta ? ' is-beta' : ''}`}
                          style={{ color: game.accent, borderColor: `${game.accent}77` }}
                        >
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
                          {isAr
                            ? `مرحلة ${stats?.highestStage || 1}/${game.maxStage}`
                            : `Stage ${stats?.highestStage || 1}/${game.maxStage}`}
                        </span>
                        <span className="stat-badge" style={{ color: '#fde047' }}>
                          <Star size={10} style={{ verticalAlign: 'middle', marginInlineEnd: 2 }} />
                          {stats?.totalStars || 0}
                        </span>
                        <span className="stat-badge" style={{ color: '#fef08a' }}>
                          {game.currencyEmoji || '🪙'} {currency.toLocaleString()}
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
                        <Play size={13} fill="currentColor" />
                        <span>{isAr ? 'جرّب' : 'PLAY'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Coming Soon 2x2 Locked Grid */}
        {upcomingGames.length > 0 && (
          <section className="hub-section" style={{ marginTop: 16 }}>
            <div className="hub-section-title">
              <span>{isAr ? '🔒 قريباً على منصة AdGames' : '🔒 Coming Soon on AdGames'}</span>
              <span className="stat-badge" style={{ color: '#94a3b8' }}>
                {upcomingGames.length} {isAr ? 'مقفول' : 'LOCKED'}
              </span>
            </div>

            <div className="hub-upcoming-grid">
              {upcomingGames.map((game) => (
                <div
                  key={game.id}
                  className="hub-upcoming-card"
                  aria-disabled="true"
                  style={{ borderColor: `${game.accent}33` }}
                >
                  <div className="hub-upcoming-thumb" style={{ background: game.gradient }}>
                    {game.coverUrl ? (
                      <img
                        src={game.coverUrl}
                        alt={isAr ? game.titleAr : game.titleEn}
                        className="hub-upcoming-img"
                        loading="lazy"
                      />
                    ) : (
                      <span className="hub-upcoming-emoji">{game.emoji}</span>
                    )}
                    <div className="hub-upcoming-lock-overlay">
                      <span className="hub-upcoming-lock-pill">
                        <Lock size={10} />
                        {isAr ? game.badgeAr : game.badgeEn}
                      </span>
                    </div>
                  </div>

                  <div className="hub-upcoming-body">
                    <div className="hub-upcoming-title">{isAr ? game.titleAr : game.titleEn}</div>
                    <div className="hub-upcoming-desc">
                      {isAr ? game.descAr : game.descEn}
                    </div>
                    <div className="stat-row" style={{ marginTop: 6 }}>
                      {(isAr ? game.tagsAr : game.tagsEn).slice(0, 2).map((tag) => (
                        <span key={tag} className="stat-badge" style={{ fontSize: 9, opacity: 0.85 }}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
