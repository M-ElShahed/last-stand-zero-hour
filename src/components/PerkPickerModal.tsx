import React from 'react';
import { Sparkles } from 'lucide-react';
import type { PerkDef, PerkId } from '../shared/data/platformData';

interface Props {
  choices: PerkDef[];
  isAr: boolean;
  onSelect: (id: PerkId) => void;
  /** Badge and heading words for a game other than Last Stand. */
  copy?: { badgeEn: string; badgeAr: string; titleEn: string; titleAr: string; renderIcon?: (icon: string) => React.ReactNode };
}

export const PerkPickerModal: React.FC<Props> = ({ choices, isAr, onSelect, copy }) => {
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
          <span>{copy ? (isAr ? copy.badgeAr : copy.badgeEn) : isAr ? 'إمداد تكتيكي — اختر قدرة' : 'TACTICAL SUPPLY DROP'}</span>
        </div>

        <h3 style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 900 }}>
          {copy ? (isAr ? copy.titleAr : copy.titleEn) : isAr ? 'اختر تطويراً للجولة' : 'Choose a Combat Perk'}
        </h3>

        {/*
          Side by side, not stacked. Stacked, three cards took three rows and pushed the choice down
          the screen; the player is choosing between them, and a column makes that a list to read
          rather than a choice to compare.

          The row is why each card is laid out vertically. On a 360-wide phone the box is 360 minus
          18 a side of backdrop, 16 a side of padding and 1.5 a side of border: 289 of content, and
          three cards with two 8px gaps leave 91 pixels each. On a 390 it is 101. Ninety-one pixels
          does not fit a 44px icon beside a title, so the icon goes on top and the words under it.
          `flex: 1 1 0` and `minWidth: 0` are what let a card go below its content's natural width
          instead of pushing the row wider than the phone.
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
                {copy?.renderIcon?.(perk.icon) ?? perk.icon}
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
