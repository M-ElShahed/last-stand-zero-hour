import { X } from 'lucide-react';
import { AUDIO_CHANNELS, GRAPHICS_TIERS, LANGUAGES, channelLabel, settingsCopy, tierLabel, type Language } from './settingsModel';
import type { AudioPrefs } from '../../game/audioPrefs';
import type { GraphicsTier } from '../../platform/graphicsSettings';

interface SettingsModalProps {
  open: boolean;
  lang: Language;
  audio: AudioPrefs;
  graphicsTier: GraphicsTier;
  postFx: boolean;
  onClose: () => void;
  onToggleAudio: (channel: keyof AudioPrefs) => void;
  onLanguage: (lang: Language) => void;
  onGraphicsTier: (tier: GraphicsTier) => void;
  onPostFx: (on: boolean) => void;
}

/**
 * One panel for sound, language and graphics, opened from the lobby's gear and from the pause menu.
 *
 * It renders inside the existing modal shell and reuses the existing tier buttons, so it adds no
 * lobby styling of its own and cannot disturb the look the visual work just settled.
 */
export function SettingsModal({
  open,
  lang,
  audio,
  graphicsTier,
  postFx,
  onClose,
  onToggleAudio,
  onLanguage,
  onGraphicsTier,
  onPostFx,
}: SettingsModalProps) {
  if (!open) return null;
  const copy = settingsCopy(lang);

  const sectionLabel = (text: string) => (
    <div style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', marginTop: 2 }}>{text}</div>
  );

  return (
    <div className="modal-backdrop interactive" role="dialog" aria-modal="true" aria-label={copy.title}>
      <div className="modal-box" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{copy.title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={copy.close} title={copy.close}>
            <X size={16} />
          </button>
        </div>

        {sectionLabel(copy.audio)}
        <div className="gfx-tier-row" role="group" aria-label={copy.audio}>
          {AUDIO_CHANNELS.map((channel) => {
            const on = audio[channel];
            return (
              <button
                key={channel}
                type="button"
                className={`gfx-tier-btn ${on ? 'active' : ''}`}
                aria-pressed={on}
                title={`${channelLabel(channel, lang)}: ${on ? copy.on : copy.off}`}
                onClick={() => onToggleAudio(channel)}
                // One line at 360 in both languages: the state is carried by aria-pressed and the
                // active fill, so the label does not have to spell it out and wrap.
                style={{ flex: 1, whiteSpace: 'nowrap', fontSize: 12, lineHeight: 1.1, minHeight: 34 }}
              >
                {channelLabel(channel, lang)}
              </button>
            );
          })}
        </div>

        {sectionLabel(copy.language)}
        <div className="gfx-tier-row" role="group" aria-label={copy.language}>
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              className={`gfx-tier-btn ${lang === option ? 'active' : ''}`}
              aria-pressed={lang === option}
              onClick={() => onLanguage(option)}
            >
              {option === 'ar' ? copy.arabic : copy.english}
            </button>
          ))}
        </div>

        {sectionLabel(copy.graphics)}
        <div className="gfx-tier-row" role="group" aria-label={copy.graphics}>
          {GRAPHICS_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              className={`gfx-tier-btn ${graphicsTier === tier ? 'active' : ''}`}
              aria-pressed={graphicsTier === tier}
              onClick={() => onGraphicsTier(tier)}
            >
              {tierLabel(tier, lang)}
            </button>
          ))}
        </div>

        {/* The pass can be dropped by the guard on a slow device. This is the player's answer, and it
            wins over the drop for the session - a switch that silently re-drops is worse than none. */}
        <div className="gfx-tier-row" role="group" aria-label={copy.postFx} style={{ marginTop: 8 }}>
          <button
            type="button"
            className={`gfx-tier-btn ${postFx ? 'active' : ''}`}
            aria-pressed={postFx}
            onClick={() => onPostFx(!postFx)}
          >
            {copy.postFx}: {postFx ? copy.on : copy.off}
          </button>
        </div>

        <button className="btn-secondary" style={{ marginTop: 14, width: '100%' }} onClick={onClose}>
          {copy.close}
        </button>
      </div>
    </div>
  );
}

export default SettingsModal;
