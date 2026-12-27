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
            <Gamepad2 size={16} />
          </div>
          <div>
            <div className="hub-brand-name">AdGames</div>
            <div className="hub-brand-sub">{isAr ? 'استوديو ألعاب 3D' : '3D Game Studio'}</div>
          </div>
        </div>

        <div className="hub-topbar-actions">
          {user ? (
            <button
              type="button"
              className="hub-action-pill signed"
              onClick={() => signOutUser()}
              title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            >
              <Cloud size={12} />
              <span>{displayName.split(' ')[0]}</span>
              <LogOut size={11} />
            </button>
          ) : (
            <button type="button" className="hub-action-pill" onClick={onOpenAuth}>
              <Cloud size={12} />
              <span>{isAr ? 'حفظ الحساب' : 'Sign In'}</span>
            </button>
          )}
          <button
            type="button"
            className="hub-icon-btn"
            onClick={onOpenDaily}
            aria-label="Daily Rewards"
            style={{ position: 'relative' }}
          >
            <Calendar size={14} />
            {canClaimDaily && <span className="hub-notif-dot" />}
          </button>
          <button type="button" className="hub-icon-btn" onClick={onOpenBugReport} aria-label="Report Bug">
            <Bug size={14} />
          </button>
          {isAdmin && (
            <button type="button" className="hub-icon-btn" onClick={onOpenAdmin} aria-label="Admin">
              <Activity size={14} />
            </button>
          )}
          <button
            type="button"
            className="hub-icon-btn"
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
          <div className="hub-profile-row">
            <div className="hub-profile-left">
              <div className="hub-avatar">
                <Crown size={15} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="hub-profile-name-row">
                  <span className="hub-profile-name">{displayName}</span>
                  <span className="hub-lvl-pill">Lv.{lvlInfo.level}</span>
                </div>
                <div className="hub-profile-meta">
                  {isAr
                    ? `${platformProfile.totalRunsPlayed || 0} جولة • حفظ موحد`
                    : `${platformProfile.totalRunsPlayed || 0} Runs • Unified Save`}
                </div>
              </div>
            </div>
            <div className="hub-profile-xp">
              <div className="hub-xp-value">{platformProfile.platformXp || 0} XP</div>
              <div className="hub-xp-sub">
                {lvlInfo.currentLevelXp}/{lvlInfo.nextLevelXp}
              </div>
            </div>
          </div>

          <div className="hub-xp-track">
            <div className="hub-xp-fill" style={{ width: `${lvlInfo.progressPct}%` }} />
          </div>
        </div>

        {/* Flagship Hero Banner (Last Stand) */}
        {featuredGame && (
          <section className="hub-section" aria-label={isAr ? 'اللعبة الرئيسية' : 'Flagship Game'}>
            <div className="hub-section-title">
              <span>{isAr ? 'اللعبة الرئيسية' : 'Featured'}</span>
              <span className="hub-section-meta hub-live-meta">
                <span className="hub-live-dot" />
                {isAr ? 'متاحة الآن' : 'LIVE'}
              </span>
            </div>

            <div
              className="hub-hero-card"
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
                  <div className="hub-hero-img hub-hero-emoji">{featuredGame.emoji}</div>
                )}
                <div className="hub-hero-scrim" />
                <div className="hub-hero-top-pills">
                  <span className="hub-hero-badge">
                    {isAr ? 'اللعبة الرئيسية' : 'FLAGSHIP'}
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

                <div className="hub-hero-stats">
                  <span className="hub-meta-chip">
                    {isAr
                      ? `مرحلة ${featuredStats?.highestStage || 1}/${featuredGame.maxStage}`
                      : `Stage ${featuredStats?.highestStage || 1}/${featuredGame.maxStage}`}
                  </span>
                  <span className="hub-meta-chip">
                    <Star size={10} />
                    {featuredStats?.totalStars || 0}
                  </span>
                  <span className="hub-meta-chip accent">
                    {featuredCurrency.toLocaleString()} {isAr ? 'ذهب' : 'Gold'}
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
                  <Play size={15} fill="currentColor" />
                  <span>{isAr ? 'العب الآن' : 'PLAY NOW'}</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Secondary Playable / Beta Section (Crownfall) */}
        {secondaryGames.length > 0 && (
          <section className="hub-section" style={{ marginTop: 18 }}>
            <div className="hub-section-title">
              <span>{isAr ? 'الوصول المبكر' : 'Early Access'}</span>
              <span className="hub-section-meta">BETA</span>
            </div>

            <div className="hub-games-list">
              {secondaryGames.map((game) => {
                const stats = summaries[game.id as PlayableGameId];
                const currency = stats?.currency ?? game.currencyDefault ?? 0;
                return (
                  <div
                    key={game.id}
                    className="hub-game-card playable"
                    onClick={() => onSelectGame(game.id as PlayableGameId)}
                  >
                    <div className="hub-game-top">
                      {game.coverUrl ? (
                        <img
                          src={game.coverUrl}
                          alt={isAr ? game.titleAr : game.titleEn}
                          className="hub-game-cover"
                        />
                      ) : (
                        <div className="hub-game-cover emoji">{game.emoji}</div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span className="hub-game-badge">
                          {isAr ? 'نسخة تجريبية' : 'BETA'}
                        </span>
                        <div className="hub-game-title">{isAr ? game.titleAr : game.titleEn}</div>
                        <div className="hub-game-sub">{isAr ? game.subtitleAr : game.subtitleEn}</div>
                        <div className="hub-game-desc">{isAr ? game.descAr : game.descEn}</div>
                      </div>
                    </div>

                    <div className="hub-game-footer">
                      <div className="hub-hero-stats" style={{ marginTop: 0 }}>
                        <span className="hub-meta-chip">
                          {isAr
                            ? `مرحلة ${stats?.highestStage || 1}/${game.maxStage}`
                            : `Stage ${stats?.highestStage || 1}/${game.maxStage}`}
                        </span>
                        <span className="hub-meta-chip">
                          <Star size={10} />
                          {stats?.totalStars || 0}
                        </span>
                        <span className="hub-meta-chip accent">
                          {currency.toLocaleString()} {isAr ? 'ذهب' : 'Gold'}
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
                        <Play size={12} fill="currentColor" />
                        <span>{isAr ? 'العب' : 'Play'}</span>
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
          <section className="hub-section" style={{ marginTop: 18 }}>
            <div className="hub-section-title">
              <span>{isAr ? 'قريباً' : 'Coming Soon'}</span>
              <span className="hub-section-meta">
                {upcomingGames.length} {isAr ? 'ألعاب' : 'TITLES'}
              </span>
            </div>

            <div className="hub-upcoming-grid">
              {upcomingGames.map((game) => (
                <div key={game.id} className="hub-upcoming-card" aria-disabled="true">
                  <div className="hub-upcoming-thumb">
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
                        {isAr ? 'قريباً' : 'COMING SOON'}
                      </span>
                    </div>
                  </div>

                  <div className="hub-upcoming-body">
                    <div className="hub-upcoming-title">{isAr ? game.titleAr : game.titleEn}</div>
                    <div className="hub-upcoming-desc">
                      {isAr ? game.descAr : game.descEn}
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
