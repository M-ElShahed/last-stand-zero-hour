import React, { useEffect, useState } from 'react';
import { Crown, Flame, RefreshCw, Star, Trophy, X } from 'lucide-react';
import {
  fetchBridgeSniperLeaderboard,
  fetchCrowdClashLeaderboard,
  fetchCrownfallLeaderboard,
  fetchHeroTowerLeaderboard,
  fetchLeaderboard,
  getLeaderboardSnapshot,
  fetchPullThePinLeaderboard,
  type CasualLeaderboardEntryDoc,
  type HeroTowerLeaderboardEntryDoc,
  type LeaderboardEntryDoc,
} from '../firebase';
import { mutatorForWave } from '../game/mutators';

type LeaderboardGameId =
  | 'last-stand'
  | 'crownfall'
  | 'hero-tower-math'
  | 'crowd-clash'
  | 'pull-the-pin'
  | 'bridge-sniper';

interface Props {
  gameId?: LeaderboardGameId;
  currentUid?: string | null;
  /** The player's own score, shown when it is not among the rows. */
  me?: Pick<LeaderboardEntryDoc, 'displayName' | 'endlessBestWave' | 'totalStars' | 'totalKills' | 'highestStage'>;
  onOpenAuth?: () => void;
  isAr: boolean;
  onClose: () => void;
}

const STAGE_BASED_GAMES = new Set<LeaderboardGameId>([
  'hero-tower-math',
  'crowd-clash',
  'pull-the-pin',
  'bridge-sniper',
]);

export const LeaderboardModal: React.FC<Props> = ({
  gameId = 'last-stand',
  currentUid,
  me,
  onOpenAuth,
  isAr,
  onClose,
}) => {
  const isStageBased = STAGE_BASED_GAMES.has(gameId);
  const [sortBy, setSortBy] = useState<'endlessBestWave' | 'highestStage' | 'totalStars'>(
    isStageBased ? 'highestStage' : 'endlessBestWave'
  );
  // Draw the last board this device saw on the first frame. On a cold session the live read takes
  // seconds to open its channel, and an empty "Loading" line for that long reads as a broken screen.
  const initialSnapshot = gameId === 'last-stand' ? getLeaderboardSnapshot(isStageBased ? 'totalStars' : 'endlessBestWave') : null;
  const [rows, setRows] = useState<Array<LeaderboardEntryDoc | HeroTowerLeaderboardEntryDoc | CasualLeaderboardEntryDoc>>(
    initialSnapshot ? (initialSnapshot.rows as Array<LeaderboardEntryDoc>) : []
  );
  const [loading, setLoading] = useState(!initialSnapshot);

  const load = async (mode: 'endlessBestWave' | 'highestStage' | 'totalStars', options: { fresh?: boolean } = {}) => {
    setLoading(true);
    const stageMode = mode === 'totalStars' ? 'totalStars' : 'highestStage';
    const endlessMode = mode === 'highestStage' ? 'endlessBestWave' : mode;
    const data =
      gameId === 'hero-tower-math'
        ? await fetchHeroTowerLeaderboard(stageMode)
        : gameId === 'crowd-clash'
          ? await fetchCrowdClashLeaderboard(stageMode)
          : gameId === 'pull-the-pin'
            ? await fetchPullThePinLeaderboard(stageMode)
            : gameId === 'bridge-sniper'
              ? await fetchBridgeSniperLeaderboard(stageMode)
              : gameId === 'crownfall'
                ? await fetchCrownfallLeaderboard(endlessMode)
                : await fetchLeaderboard(endlessMode, options);
    setRows(data);
    setLoading(false);
  };

  useEffect(() => {
    void load(sortBy);
  }, [sortBy, gameId]);

  const primaryLabel =
    gameId === 'hero-tower-math'
      ? isAr ? 'أعلى طابق' : 'Highest Floor'
      : isStageBased
        ? isAr ? 'أعلى مرحلة' : 'Highest Stage'
        : isAr ? 'موجات Endless' : 'Endless Wave';

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 38, padding: 12 }}>
      <div className="admin-modal" style={{ maxWidth: 400, height: '80vh' }}>
        <div className="admin-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Trophy size={18} color="#fbbf24" />
            <span style={{ fontWeight: 900, fontSize: 15 }}>
              {isAr ? 'لوحة المتصدرين (Top 20)' : 'Global Hall of Fame'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              // The refresh button is the one caller that must not be served the shared read.
              onClick={() => void load(sortBy, { fresh: true })}
              disabled={loading}
              style={{ width: 30, height: 30 }}
              aria-label="Refresh"
            >
              <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              style={{ width: 30, height: 30 }}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ padding: '10px 14px 4px', display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`chip ${sortBy === (isStageBased ? 'highestStage' : 'endlessBestWave') ? 'active' : ''}`}
            onClick={() => setSortBy(isStageBased ? 'highestStage' : 'endlessBestWave')}
            style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
          >
            {isStageBased ? <Crown size={13} /> : <Flame size={13} />}
            <span>{primaryLabel}</span>
          </button>
          <button
            type="button"
            className={`chip ${sortBy === 'totalStars' ? 'active' : ''}`}
            onClick={() => setSortBy('totalStars')}
            style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
          >
            <Star size={13} />
            <span>{isAr ? 'نجوم الحملة' : 'Campaign Stars'}</span>
          </button>
        </div>

        <div className="admin-scroll">
          {me && !loading && !rows.some((r) => r.ownerId === currentUid) && (
            <div className="tactical-card active" style={{ padding: '8px 10px', marginBottom: 7 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                  {isAr ? 'أنت' : 'You'} · {sortBy === 'totalStars' ? `⭐ ${me.totalStars}` : `W${me.endlessBestWave}`} ·{' '}
                  {isAr ? `مرحلة ${me.highestStage}` : `Stage ${me.highestStage}`} · 💀 {me.totalKills.toLocaleString()}
                </div>
                <div style={{ fontSize: 11, color: '#bae6fd' }}>
                  {currentUid
                    ? isAr ? 'لسه مش في أول 20. كمّل لعب!' : 'Not in the top 20 yet. Keep playing!'
                    : isAr ? 'بتلعب كضيف. سجّل دخولك علشان اسمك يظهر لكل اللاعبين.' : 'You are playing as a guest. Sign in to appear on the board for everyone.'}
                </div>
              </div>
              {!currentUid && onOpenAuth && (
                <button
                  type="button"
                  className="chip active"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                >
                  {isAr ? 'سجّل دخول' : 'Sign in'}
                </button>
              )}
            </div>
          )}
          {loading && rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 28, color: '#bae6fd', fontSize: 13 }}>
              {isAr ? 'جاري التحميل...' : 'Loading commanders...'}
            </div>
          ) : rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 28, color: '#bae6fd', fontSize: 13 }}>
              {isAr
                ? 'سجّل دخولك والعب أول جولة عشان تكون أول واحد في القائمة!'
                : 'Sign in and complete a run to claim #1 on the leaderboard!'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {rows.map((r, idx) => {
                const isMe = !!currentUid && r.ownerId === currentUid;
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                return (
                  <div
                    key={r.ownerId}
                    className={`tactical-card ${isMe ? 'active' : ''}`}
                    style={{ padding: '8px 10px' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 }}>
                      <span style={{ fontWeight: 900, fontSize: idx < 3 ? 18 : 13, width: 28, textAlign: 'center' }}>
                        {medal}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {r.displayName}
                          </span>
                          {idx === 0 && <Crown size={13} color="#fbbf24" />}
                          {isMe && (
                            <span className="stat-badge" style={{ color: '#34d399', fontSize: 9.5 }}>
                              {isAr ? 'أنت' : 'YOU'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: '#bae6fd' }}>
                          {isStageBased
                            ? (gameId === 'hero-tower-math'
                              ? (isAr ? `أعلى طابق ${r.highestStage}` : `Highest floor ${r.highestStage}`)
                              : (isAr ? `أعلى مرحلة ${r.highestStage}` : `Highest stage ${r.highestStage}`))
                            : ('totalKills' in r ? (isAr ? `مرحلة ${r.highestStage} • 💀 ${r.totalKills.toLocaleString()}` : `Stage ${r.highestStage} • 💀 ${r.totalKills.toLocaleString()}`) : `Stage ${r.highestStage}`)}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'end', fontWeight: 900, color: '#fde047', fontSize: 14, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                      <span>
                        {sortBy === 'totalStars' ? `⭐ ${r.totalStars}` : isStageBased ? `${gameId === 'hero-tower-math' ? 'F' : 'S'}${r.highestStage}` : ('endlessBestWave' in r ? `W${r.endlessBestWave}` : `S${r.highestStage}`)}
                      </span>
                      {gameId === 'last-stand' && 'endlessBestWave' in r && r.endlessBestWave >= 3 && (() => {
                        const mut = mutatorForWave(r.endlessBestWave);
                        return mut.id !== 'none' ? (
                          <span
                            className="stat-badge"
                            style={{
                              fontSize: 9,
                              padding: '1px 5px',
                              color: mut.colorHex,
                              borderColor: `${mut.colorHex}55`,
                              background: 'rgba(15,23,42,0.75)',
                            }}
                          >
                            ⚡ {isAr ? mut.labelAr.split(' · ')[0] : mut.labelEn.split(' · ')[0]}
                          </span>
                        ) : null;
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
