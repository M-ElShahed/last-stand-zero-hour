import React from 'react';
import { Calendar, Check, Gift, X } from 'lucide-react';
import { DAILY_STREAK_REWARDS } from '../shared/data/platformData';

interface Props {
  streak: number;
  canClaim: boolean;
  saving: boolean;
  isAr: boolean;
  /** What the last claim paid, so the modal can confirm both halves. */
  lastClaim?: { gold: number; xp: number } | null;
  onClaim: () => void;
  onClose: () => void;
}

export const DailyStreakModal: React.FC<Props> = ({
  streak,
  canClaim,
  saving,
  isAr,
  lastClaim = null,
  onClaim,
  onClose,
}) => {
  const nextDay = canClaim ? (streak % 7) + 1 : streak;

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 38 }}>
      <div className="modal-box" style={{ maxWidth: 388, padding: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 900, fontSize: 15 }}>
            <Calendar size={17} color="#fbbf24" />
            <span>{isAr ? 'مكافآت الدخول اليومي (7 أيام)' : '7-Day Daily Supply'}</span>
          </div>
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

        <div className="daily-grid">
          {DAILY_STREAK_REWARDS.map((item) => {
            const claimed = canClaim ? item.day < nextDay : item.day <= streak;
            const isToday = canClaim && item.day === nextDay;
            return (
              <div
                key={item.day}
                className={`daily-cell ${claimed ? 'claimed' : ''} ${isToday ? 'today' : ''} ${item.day === 7 ? 'day7' : ''}`}
              >
                <div className="daily-day">
                  {isAr ? `يوم ${item.day}` : `Day ${item.day}`}
                </div>
                <div className="daily-val">
                  {claimed ? <Check size={16} color="#34d399" /> : `🪙 ${item.gold}`}
                </div>
                <div className="daily-xp">+{item.bpXp} XP</div>
              </div>
            );
          })}
        </div>

        {lastClaim && (
          <div
            style={{
              marginTop: 10,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(52, 211, 153, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              color: '#a7f3d0',
              fontSize: 12.5,
              fontWeight: 800,
              textAlign: 'center',
            }}
          >
            {isAr
              ? `اتضاف ${lastClaim.gold} 🪙 جولد لـ Last Stand و+${lastClaim.xp} XP`
              : `+${lastClaim.gold} 🪙 gold added to Last Stand · +${lastClaim.xp} XP`}
          </div>
        )}

        <button
          type="button"
          className="btn-primary"
          disabled={!canClaim || saving}
          onClick={onClaim}
          style={{ width: '100%', marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
        >
          <Gift size={16} />
          <span>
            {canClaim
              ? isAr
                ? `استلام مكافأة اليوم ${nextDay}!`
                : `CLAIM DAY ${nextDay} REWARD!`
              : isAr
                ? 'تم استلام مكافأة اليوم — ارجع بكرة!'
                : 'Claimed Today — Come Back Tomorrow!'}
          </span>
        </button>
      </div>
    </div>
  );
};
