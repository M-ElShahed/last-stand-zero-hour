import React, { useState } from 'react';
import { Check, Play, Share2, Target, X } from 'lucide-react';
import { DAILY_REWARD_GOLD, type DailyChallenge, type DailyRecord } from '../game/dailyChallenge';

interface Props {
  challenge: DailyChallenge;
  record: DailyRecord;
  isAr: boolean;
  onStart: () => void;
  onClose: () => void;
}

/** Opens the phone's own share sheet, or copies the text where there is none. */
export const ShareDailyButton: React.FC<Pick<Props, 'challenge' | 'isAr'> & { wave: number }> = ({ challenge, wave, isAr }) => {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const text = isAr
      ? `وصلت للموجة ${wave} في تحدي النهارده: ${challenge.city.shortAr}، ${challenge.twist.labelAr}. تقدر تعديني؟`
      : `I reached wave ${wave} in today's challenge: ${challenge.city.shortEn}, ${challenge.twist.labelEn}. Can you beat me?`;
    const url = window.location.origin;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
      }
    } catch {
      /* The player closed the share sheet. */
    }
  };
  return (
    <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={() => void share()}>
      {copied ? <Check size={15} /> : <Share2 size={15} />}
      <span>{copied ? (isAr ? 'اتنسخت' : 'Copied') : isAr ? 'ابعت النتيجة لصاحبك' : 'Challenge a friend'}</span>
    </button>
  );
};

export const DailyChallengeModal: React.FC<Props> = ({ challenge, record, isAr, onStart, onClose }) => (
  <div className="modal-backdrop interactive" style={{ zIndex: 38 }} onClick={onClose}>
    <div className="modal-box" style={{ maxWidth: 360, padding: 16 }} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 900, fontSize: 15 }}>
          <Target size={17} color="#fbbf24" />
          <span>{isAr ? 'تحدي النهارده' : "Today's challenge"}</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          style={{ width: 30, height: 30 }}
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X size={15} />
        </button>
      </div>

      <div style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.2 }}>
        {isAr ? challenge.city.nameAr : challenge.city.nameEn}
      </div>
      <div style={{ fontSize: 14, fontWeight: 800, color: challenge.twist.colorHex, margin: '4px 0 12px' }}>
        {isAr ? challenge.twist.labelAr : challenge.twist.labelEn}
      </div>
      <p style={{ fontSize: 13, lineHeight: 1.6, margin: '0 0 12px' }}>
        {isAr
          ? `كل اللاعبين بيلعبوا نفس المدينة ونفس الشرط. اوصل للموجة ${challenge.targetWave} وخد ${DAILY_REWARD_GOLD} ذهب (المكافأة محتاجة نت).`
          : `Everyone plays the same city and the same twist. Reach wave ${challenge.targetWave} for ${DAILY_REWARD_GOLD} gold (the reward needs a connection).`}
      </p>
      {record.best > 0 && (
        <div className="stat-row" style={{ justifyContent: 'center', marginBottom: 12 }}>
          <span className="stat-badge">{isAr ? `أحسن موجة ليك النهارده: ${record.best}` : `Your best today: wave ${record.best}`}</span>
          {record.paid && (
            <span className="stat-badge" style={{ color: '#86efac' }}>
              {isAr ? 'المكافأة اتاخدت' : 'Reward earned'}
            </span>
          )}
        </div>
      )}
      <button type="button" className="btn-primary" style={{ width: '100%', marginBottom: 8 }} onClick={onStart}>
        <Play size={18} fill="currentColor" />
        <span>{isAr ? 'ابدأ التحدي' : 'Start'}</span>
      </button>
      {record.best > 0 && <ShareDailyButton challenge={challenge} wave={record.best} isAr={isAr} />}
    </div>
  </div>
);
