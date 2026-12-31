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

        {/*
          Side by side, not stacked. Stacked, three cards took three rows and pushed the choice down
          the screen; the player is choosing between them, and a column makes that a list to read
          rather than a choice to compare.

          The row is why each card is laid out vertically. The modal is capped at 380 and the
          backdrop eats 18 a side, so on a 360-wide phone the content box is 292: three cards and two
          8px gaps leave 92 pixels each, and 102 on a 390. Ninety-two pixels does not fit a 44px icon
          beside a title, so the icon goes on top and the words under it. `flex: 1 1 0` and
          `minWidth: 0` are what let a card go below its content's natural width instead of pushing
          the row wider than the phone.
        */}
        <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'stretch', gap: 8 }}>
          {choices.map((perk) => (
            <button
              key={perk.id}
              type="button"
              onClick={() => onSelect(perk.id)}
              className="perk-card"
              data-testid="perk-card"
              style={{
                borderColor: perk.accent,
                flex: '1 1 0',
                minWidth: 0,
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                gap: 6,
                padding: '9px 6px',
                textAlign: 'center',
              }}
            >
              <div
                className="perk-icon"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  fontSize: 15,
                  background: `${perk.accent}28`,
                  borderColor: perk.accent,
                }}
              >
                {perk.icon}
              </div>
              <div style={{ minWidth: 0, width: '100%' }}>
                <div style={{ fontWeight: 900, fontSize: 11.5, lineHeight: 1.15, color: '#fff', overflowWrap: 'anywhere' }}>
                  {isAr ? perk.titleAr : perk.titleEn}
                </div>
                <div style={{ fontSize: 10, color: '#bae6fd', marginTop: 3, lineHeight: 1.25, overflowWrap: 'anywhere' }}>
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
