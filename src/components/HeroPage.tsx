import React from 'react';
import { Flame, Shield, Sparkles, Target, X, Zap } from 'lucide-react';
import type { HeroDef } from '../game/data';
import { heroLevelGain, heroPageStats } from '../game/heroPage';

interface Props {
  hero: HeroDef;
  level: number;
  unlocked: boolean;
  equipped: boolean;
  isAr: boolean;
  /** The squad perk, in the words the engine applies it with. */
  passive: { ar: string; en: string } | null;
  weaponName: string;
  cardUrl: string;
  upgradeCost: number;
  gold: number;
  saving: boolean;
  maxLevel: boolean;
  onEquip: () => void;
  onUpgrade: () => void;
  onClose: () => void;
}

const ICONS = { hp: Shield, damage: Flame, crit: Target, speed: Zap } as const;

/**
 * One hero, one page.
 *
 * Everything here is a number the engine computes (see heroPage.ts), so the page cannot claim an
 * effect the run does not apply. The perk is the hero's own squad effect, spelled out with its
 * numbers rather than hidden in a tooltip - "we did not know the passive of each hero" was the
 * complaint that started this.
 */
export const HeroPage: React.FC<Props> = ({
  hero, level, unlocked, equipped, isAr, passive, weaponName, cardUrl,
  upgradeCost, gold, saving, maxLevel, onEquip, onUpgrade, onClose,
}) => {
  const stats = heroPageStats(hero, level);
  const gain = heroLevelGain(hero, level);

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 39 }}>
      <div className="modal-box hero-page" style={{ maxWidth: 400, padding: 14 }}>
        <div className="hero-page-head">
          <div>
            <div className="hero-page-name">{isAr ? hero.nameAr : hero.nameEn}</div>
            <div className="hero-page-role">
              {isAr ? hero.roleAr : hero.roleEn} • Lv.{level}
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} style={{ width: 30, height: 30 }} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <img className="hero-page-card" src={cardUrl} alt="" width={420} height={560} />

        <div className="hero-page-perk">
          <Sparkles size={14} color="#a5f3fc" />
          <div>
            <div className="hero-page-perk-title">{isAr ? 'ميزة الفريق' : 'Squad perk'}</div>
            <div className="hero-page-perk-text">
              {passive ? (isAr ? passive.ar : passive.en) : isAr ? 'مفيش ميزة' : 'No perk'}
            </div>
          </div>
        </div>

        <div className="hero-page-stats">
          {stats.map((s) => {
            const Icon = ICONS[s.key];
            return (
              <div className="hero-page-stat" key={s.key}>
                <Icon size={13} color="#cbd5e1" />
                <span className="hero-page-stat-label">{isAr ? s.ar : s.en}</span>
                <span className="hero-page-stat-value">{s.value}</span>
              </div>
            );
          })}
        </div>

        <div className="hero-page-ult">
          <div className="hero-page-ult-title">{isAr ? hero.ultimateAr : hero.ultimateEn}</div>
          <div className="hero-page-ult-text">{isAr ? hero.ultimateDescAr : hero.ultimateDescEn}</div>
        </div>

        <div className="hero-page-weapon">
          {isAr ? 'السلاح' : 'Weapon'}: <strong>{weaponName}</strong>
        </div>

        {!unlocked ? (
          <button className="deploy-btn" disabled={gold < hero.unlockCost || saving} onClick={onUpgrade}>
            {isAr ? `فتح بـ${hero.unlockCost} ذهب` : `Unlock for ${hero.unlockCost} gold`}
          </button>
        ) : (
          <div className="hero-page-actions">
            <button className={`mini-btn ${equipped ? 'green' : ''}`} disabled={equipped} onClick={onEquip}>
              {equipped ? (isAr ? 'مُختار' : 'Active') : isAr ? 'اختيار' : 'Equip'}
            </button>
            <button className="mini-btn gold" disabled={maxLevel || gold < upgradeCost || saving} onClick={onUpgrade}>
              {maxLevel
                ? isAr ? 'أقصى مستوى' : 'Max level'
                : isAr
                  ? `ترقية ${upgradeCost} • +${gain.hp} صحة +${gain.damage} ضرر`
                  : `Upgrade ${upgradeCost} • +${gain.hp} HP +${gain.damage} dmg`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
