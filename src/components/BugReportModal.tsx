import React, { useState } from 'react';
import { Bug, CheckCircle2, Send, X } from 'lucide-react';
import {
  submitBugReport,
  type BugCategory,
  type BugSeverity,
} from '../firebase';
import { addBreadcrumb } from '../telemetry';

interface Props {
  gameId?: 'platform' | 'last-stand' | 'crownfall' | 'hero-tower-math' | 'crowd-clash' | 'pull-the-pin' | 'bridge-sniper';
  isAr: boolean;
  stage: number;
  heroId?: string;
  weaponId?: string;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: BugCategory; en: string; ar: string }> = [
  { id: 'gameplay', en: 'Gameplay', ar: 'اللعب' },
  { id: 'ui', en: 'UI / Buttons', ar: 'الواجهة' },
  { id: 'graphics', en: 'Graphics / 3D', ar: 'الجرافيكس' },
  { id: 'audio', en: 'Audio', ar: 'الصوت' },
  { id: 'account', en: 'Account / Save', ar: 'الحساب' },
  { id: 'other', en: 'Other', ar: 'أخرى' },
];

const SEVERITIES: Array<{ id: BugSeverity; en: string; ar: string; color: string }> = [
  { id: 'low', en: 'Low', ar: 'بسيطة', color: '#38bdf8' },
  { id: 'medium', en: 'Medium', ar: 'متوسطة', color: '#fbbf24' },
  { id: 'high', en: 'High / Blocker', ar: 'عاجلة', color: '#f87171' },
];

export const BugReportModal: React.FC<Props> = ({
  gameId = 'platform',
  isAr,
  stage,
  heroId,
  weaponId,
  onClose,
}) => {
  const [category, setCategory] = useState<BugCategory>('gameplay');
  const [severity, setSeverity] = useState<BugSeverity>('medium');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (description.trim().length < 3) {
      setError(isAr ? 'اكتب وصف مختصر للمشكلة (3 أحرف على الأقل).' : 'Please describe the issue (at least 3 characters).');
      return;
    }
    setBusy(true);
    try {
      addBreadcrumb(`bug_report:${gameId}:${category}:${severity}`);
      await submitBugReport({
        gameId,
        category,
        severity,
        description,
        stage,
        heroId,
        weaponId,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 42, padding: 14 }}>
      <div className="modal-box" style={{ maxWidth: 386, padding: '18px 16px', textAlign: 'start' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 900, fontSize: 15 }}>
            <Bug size={17} color="#f87171" />
            <span>{isAr ? 'الإبلاغ عن خطأ أو مشكلة' : 'Report a Bug'}</span>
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

        {submitted ? (
          <div style={{ textAlign: 'center', padding: '16px 6px' }}>
            <CheckCircle2 size={40} color="#34d399" style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 900, fontSize: 16, marginBottom: 6 }}>
              {isAr ? 'تم إرسال البلاغ بنجاح!' : 'Bug Report Sent!'}
            </div>
            <div style={{ fontSize: 12.5, color: '#bae6fd', marginBottom: 14 }}>
              {isAr
                ? 'شكراً لمساعدتك — تم إرفاق بيانات المرحلة والجهاز تلقائياً لمراجعتها.'
                : 'Thanks! Stage, device, and recent action logs were attached automatically.'}
            </div>
            <button type="button" className="btn-primary" onClick={onClose} style={{ width: '100%' }}>
              {isAr ? 'عودة للعبة' : 'Back to Game'}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#bae6fd', marginBottom: 5 }}>
                {isAr ? 'نوع المشكلة' : 'Category'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`chip ${category === c.id ? 'active' : ''}`}
                    onClick={() => setCategory(c.id)}
                    style={{ fontSize: 11, padding: '5px 9px' }}
                  >
                    {isAr ? c.ar : c.en}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#bae6fd', marginBottom: 5 }}>
                {isAr ? 'الأهمية' : 'Severity'}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {SEVERITIES.map((sv) => (
                  <button
                    key={sv.id}
                    type="button"
                    className={`chip ${severity === sv.id ? 'active' : ''}`}
                    onClick={() => setSeverity(sv.id)}
                    style={{
                      flex: 1,
                      fontSize: 11,
                      padding: '5px 6px',
                      borderColor: severity === sv.id ? sv.color : undefined,
                    }}
                  >
                    {isAr ? sv.ar : sv.en}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#bae6fd', marginBottom: 5 }}>
                {isAr ? 'اشرح إيه اللي حصل' : 'What happened?'}
              </div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={600}
                required
                placeholder={
                  isAr
                    ? 'مثال: الزعيم في المرحلة 3 وقف مكانه أو الزر مش شغال...'
                    : 'Example: Stage 3 boss froze, button did not respond...'
                }
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  borderRadius: 12,
                  padding: '9px 11px',
                  background: 'rgba(8, 26, 52, 0.85)',
                  border: '1.5px solid rgba(186, 230, 253, 0.28)',
                  color: '#fff',
                  fontSize: 12.5,
                  fontFamily: 'inherit',
                  resize: 'vertical',
                  outline: 'none',
                }}
              />
            </div>

            <div style={{ fontSize: 10.5, color: '#7dd3fc' }}>
              {(() => {
                const parts = [
                  gameId !== 'platform' ? gameId : 'AdGames',
                  stage > 0 ? (isAr ? `المرحلة ${stage}` : `Stage ${stage}`) : null,
                  heroId || null,
                  weaponId || null,
                ].filter(Boolean);
                return isAr
                  ? `📎 سيتم إرفاق: ${parts.join(' • ')} + آخر الخطوات تلقائياً`
                  : `📎 Auto-attached: ${parts.join(' • ')} + recent breadcrumbs`;
              })()}
            </div>

            {error && (
              <div style={{ fontSize: 11.5, color: '#fecaca', background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(248,113,113,0.5)', borderRadius: 10, padding: '7px 10px' }}>
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={busy}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}
            >
              <Send size={14} />
              <span>{busy ? (isAr ? 'جاري الإرسال...' : 'Sending...') : isAr ? 'إرسال البلاغ' : 'Submit Bug Report'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
