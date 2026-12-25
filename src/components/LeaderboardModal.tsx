import React, { useEffect, useState } from 'react';
import { Crown, Flame, RefreshCw, Star, Trophy, X } from 'lucide-react';
import {
  fetchCrownfallLeaderboard,
  fetchLeaderboard,
  type LeaderboardEntryDoc,
} from '../firebase';

interface Props {
  gameId?: 'last-stand' | 'crownfall';
  currentUid?: string | null;
  isAr: boolean;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<Props> = ({
  gameId = 'last-stand',
  currentUid,
  isAr,
  onClose,
}) => {
  const [sortBy, setSortBy] = useState<'endlessBestWave' | 'totalStars'>('endlessBestWave');
  const [rows, setRows] = useState<LeaderboardEntryDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async (mode: 'endlessBestWave' | 'totalStars') => {
    setLoading(true);
    const data =
      gameId === 'crownfall'
        ? await fetchCrownfallLeaderboard(mode)
        : await fetchLeaderboard(mode);
    setRows(data);
    setLoading(false);
  };

  useEffect(() => {
    void load(sortBy);
  }, [sortBy]);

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
              onClick={() => void load(sortBy)}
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
            className={`chip ${sortBy === 'endlessBestWave' ? 'active' : ''}`}
            onClick={() => setSortBy('endlessBestWave')}
            style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
          >
            <Flame size={13} />
            <span>{isAr ? 'موجات Endless' : 'Endless Wave'}</span>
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
          {loading ? (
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
                          {isAr
                            ? `مرحلة ${r.highestStage} • 💀 ${r.totalKills.toLocaleString()}`
                            : `Stage ${r.highestStage} • 💀 ${r.totalKills.toLocaleString()}`}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'end', fontWeight: 900, color: '#fde047', fontSize: 14 }}>
                      {sortBy === 'endlessBestWave' ? `W${r.endlessBestWave}` : `⭐ ${r.totalStars}`}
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
