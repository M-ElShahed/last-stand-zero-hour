import React from 'react';
import { Sparkles } from 'lucide-react';
import type { PerkDef, PerkId } from '../shared/data/platformData';

interface Props {
  choices: PerkDef[];
  isAr: boolean;
  onSelect: (id: PerkId) => void;
}

export const PerkPickerModal: React.FC<Props> = ({ choices, isAr, onSelect }) => {
  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 35 }}>
      <div className="modal-box" style={{ maxWidth: 380, padding: '18px 16px' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 12px',
            borderRadius: 999,
            background: 'rgba(251, 191, 36, 0.2)',
            border: '1px solid rgba(251, 191, 36, 0.5)',
            color: '#fde047',
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: 0.5,
            marginBottom: 8,
          }}
        >
          <Sparkles size={13} />
          <span>{isAr ? 'إمداد تكتيكي — اختر قدرة' : 'TACTICAL SUPPLY DROP'}</span>
        </div>

        <h3 style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 900 }}>
          {isAr ? 'اختر تطويراً للجولة' : 'Choose a Combat Perk'}
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {choices.map((perk) => (
            <button
              key={perk.id}
              type="button"
              onClick={() => onSelect(perk.id)}
              className="perk-card"
              style={{ borderColor: perk.accent }}
            >
              <div className="perk-icon" style={{ background: `${perk.accent}28`, borderColor: perk.accent }}>
                {perk.icon}
              </div>
              <div style={{ flex: 1, textAlign: 'start' }}>
                <div style={{ fontWeight: 900, fontSize: 14, color: '#fff' }}>
                  {isAr ? perk.titleAr : perk.titleEn}
                </div>
                <div style={{ fontSize: 11.5, color: '#bae6fd', marginTop: 2, lineHeight: 1.35 }}>
                  {isAr ? perk.descAr : perk.descEn}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
