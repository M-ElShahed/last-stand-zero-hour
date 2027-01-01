import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { PerkPickerModal } from '../../components/PerkPickerModal';
import type { PerkDef, PerkId } from '../../game/data';

/**
 * The perk drop: a chip in the HUD that opens the picker, and the picker itself.
 *
 * Split out of LastStandGame for one reason - it can be rendered. The first version of the test for
 * this feature matched strings in the source, so when the chip was disabled the screen went dead and
 * the suite stayed green: a test that passes on the bug and fails on the fix is worse than none.
 * Everything the feature does now happens in this component, so a test can render it with a stub
 * engine and watch the chip appear, the picker open and the choice reach the engine.
 *
 * Two rules live here rather than at the call site:
 * - the chip is hidden when the run has ended, so a Game Over screen cannot show a button that does
 *   nothing;
 * - the hand comes from the engine, which deals it once per drop, so opening the chip twice is not a
 *   reroll.
 */

/** The engine surface this needs, so a test can pass a stub. */
export interface PerkDropEngine {
  offerPerkChoices(): PerkDef[] | null;
  selectPerk(id: PerkId): void;
}

export interface PerkDropProps {
  /** A drop is owed, from `hud.perkReady`. */
  ready: boolean;
  isAr: boolean;
  /** The run has ended: no chip on the Game Over screen. */
  runEnded: boolean;
  engine: PerkDropEngine | null;
  /** Called when the player opens the picker. */
  onOpen?: () => void;
  /** Called with the perk the player took, before it is applied. */
  onChoose?: (id: PerkId) => void;
  /** The chip's words, for a game other than Last Stand. */
  label?: { en: string; ar: string };
  /** The picker's badge and heading, for a game other than Last Stand. */
  pickerCopy?: React.ComponentProps<typeof PerkPickerModal>['copy'];
}

/** One rule, in one place: a chip is up only while a drop is owed and the run is still going. */
export function perkDropVisible(ready: boolean, runEnded: boolean): boolean {
  return Boolean(ready) && !runEnded;
}

/**
 * Ask the engine for the hand, or null when there is nothing to show. Kept out of the click handler
 * so a test can drive it with a stub engine and see exactly what the player's tap does.
 */
export function openPerkDrop(engine: PerkDropEngine | null): PerkDef[] | null {
  const dealt = engine?.offerPerkChoices() ?? null;
  if (!dealt || dealt.length === 0) return null;
  return dealt;
}

/** Apply the card the player took. The engine owns the effect; this only forwards it. */
export function choosePerk(engine: PerkDropEngine | null, id: PerkId): void {
  engine?.selectPerk(id);
}

export const PerkDrop: React.FC<PerkDropProps> = ({ ready, isAr, runEnded, engine, onOpen, onChoose, label, pickerCopy }) => {
  const [choices, setChoices] = useState<PerkDef[] | null>(null);

  if (!perkDropVisible(ready, runEnded)) return null;

  const open = () => {
    const dealt = openPerkDrop(engine);
    if (!dealt) return;
    onOpen?.();
    setChoices(dealt);
  };

  const choose = (id: PerkId) => {
    setChoices(null);
    onChoose?.(id);
    choosePerk(engine, id);
  };

  return (
    <>
      {!choices && (
        <button
          type="button"
          className="reward-toast-pill perk-chip-ready interactive"
          onClick={open}
          data-testid="perk-chip"
          style={{
            cursor: 'pointer',
            // The contrast lives here, not in `.perk-chip-ready`: this inline style wins over any
            // class rule, so a brighter border declared in CSS would be dead code that looks right
            // in the stylesheet and changes nothing on the phone. Same 1px width on purpose - a
            // border on an auto-height button is part of its box, so widening it would make the chip
            // 1px taller and undo the one thing the pulse is allowed to promise.
            border: '1px solid rgba(253,224,71,0.95)',
            background: 'rgba(251,191,36,0.18)',
            color: '#fde047',
            fontWeight: 900,
            fontSize: 12,
            padding: '8px 12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            // The gap above the button row. It lives on the chip rather than on the row so that a
            // run with no drop owed has no gap to pay for.
            marginBottom: 6,
          }}
        >
          <Sparkles size={14} />
          {label ? (isAr ? label.ar : label.en) : isAr ? 'إمداد تكتيكي — اختر قدرة' : 'SUPPLY DROP — PICK A PERK'}
        </button>
      )}

      {choices && <PerkPickerModal choices={choices} isAr={isAr} onSelect={choose} copy={pickerCopy} />}
    </>
  );
};
