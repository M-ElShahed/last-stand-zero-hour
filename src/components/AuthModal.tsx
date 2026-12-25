import React, { useState } from 'react';
import { Cloud, KeyRound, Mail, User as UserIcon, X } from 'lucide-react';
import {
  formatAuthError,
  registerWithEmail,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
} from '../firebase';

interface Props {
  isAr: boolean;
  hasGuestProgress: boolean;
  onClose: () => void;
  onPopupBlocked: () => void;
}

export const AuthModal: React.FC<Props> = ({
  isAr,
  hasGuestProgress,
  onClose,
  onPopupBlocked,
}) => {
  const [mode, setMode] = useState<'register' | 'login' | 'reset'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const u = await signInWithGoogle();
      if (u) onClose();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        onPopupBlocked();
        onClose();
      } else {
        setError(formatAuthError(err, isAr));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError(isAr ? 'اكتب البريد الإلكتروني أولاً.' : 'Please enter your email.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await resetPassword(trimmedEmail);
        setInfo(
          isAr
            ? 'تم إرسال رابط إعادة تعيين كلمة السر على إيميلك.'
            : 'Password reset link sent to your email.'
        );
        return;
      }

      if (password.length < 6) {
        setError(isAr ? 'كلمة السر يجب أن تكون 6 أحرف على الأقل.' : 'Password must be at least 6 characters.');
        return;
      }

      if (mode === 'register') {
        const callsign = (displayName.trim() || trimmedEmail.split('@')[0] || 'Commander').slice(0, 40);
        await registerWithEmail(trimmedEmail, password, callsign);
      } else {
        await signInWithEmail(trimmedEmail, password);
      }
      onClose();
    } catch (err) {
      setError(formatAuthError(err, isAr));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop interactive" style={{ zIndex: 42, padding: 14 }}>
      <div className="modal-box" style={{ maxWidth: 382, padding: '18px 16px', textAlign: 'start' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 900, fontSize: 15 }}>
            <Cloud size={18} color="#38bdf8" />
            <span>
              {mode === 'reset'
                ? isAr
                  ? 'استرجاع كلمة السر'
                  : 'Reset Password'
                : isAr
                  ? 'حسابك وحفظ التقدم'
                  : 'Save Your Progress'}
            </span>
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

        {hasGuestProgress && mode !== 'reset' && (
          <div
            style={{
              fontSize: 11.5,
              color: '#a7f3d0',
              background: 'rgba(16, 185, 129, 0.16)',
              border: '1px solid rgba(52, 211, 153, 0.45)',
              borderRadius: 10,
              padding: '7px 10px',
              marginBottom: 11,
            }}
          >
            {isAr
              ? '✨ تقدمك الحالي (الذهب والمراحل والأبطال) هيتحفظ تلقائياً في حسابك الجديد!'
              : '✨ Your current guest progress (gold, stages & heroes) will transfer automatically!'}
          </div>
        )}

        {mode !== 'reset' && (
          <>
            <button
              type="button"
              className="auth-google-btn"
              disabled={busy}
              onClick={handleGoogle}
            >
              <Cloud size={16} />
              <span>{isAr ? 'المتابعة بحساب Google' : 'Continue with Google'}</span>
            </button>

            <div className="auth-divider">
              <span>{isAr ? 'أو بالبريد الإلكتروني' : 'or with Email'}</span>
            </div>

            <div className="chapter-tabs" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={`chip ${mode === 'register' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setInfo(null);
                }}
              >
                {isAr ? 'حساب جديد' : 'Create Account'}
              </button>
              <button
                type="button"
                className={`chip ${mode === 'login' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
              >
                {isAr ? 'تسجيل دخول' : 'Sign In'}
              </button>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {mode === 'register' && (
            <label className="auth-field">
              <UserIcon size={14} color="#7dd3fc" />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={isAr ? 'اسم القائد في اللعبة' : 'Commander Name'}
                maxLength={40}
                autoComplete="nickname"
              />
            </label>
          )}

          <label className="auth-field">
            <Mail size={14} color="#7dd3fc" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={isAr ? 'البريد الإلكتروني' : 'Email address'}
              required
              autoComplete="email"
            />
          </label>

          {mode !== 'reset' && (
            <label className="auth-field">
              <KeyRound size={14} color="#7dd3fc" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isAr ? 'كلمة السر (6 أحرف على الأقل)' : 'Password (min 6 chars)'}
                minLength={6}
                required
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              />
            </label>
          )}

          {error && (
            <div style={{ fontSize: 11.5, color: '#fecaca', background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(248,113,113,0.5)', borderRadius: 10, padding: '7px 10px' }}>
              {error}
            </div>
          )}

          {info && (
            <div style={{ fontSize: 11.5, color: '#a7f3d0', background: 'rgba(16,185,129,0.2)', border: '1px solid rgba(52,211,153,0.5)', borderRadius: 10, padding: '7px 10px' }}>
              {info}
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={busy} style={{ width: '100%', marginTop: 2 }}>
            {busy
              ? isAr
                ? 'جاري التنفيذ...'
                : 'Please wait...'
              : mode === 'register'
                ? isAr
                  ? 'إنشاء الحساب وحفظ التقدم'
                  : 'Create Account & Save'
                : mode === 'login'
                  ? isAr
                    ? 'تسجيل الدخول'
                    : 'Sign In'
                  : isAr
                    ? 'إرسال رابط الاسترجاع'
                    : 'Send Reset Link'}
          </button>

          {mode === 'login' && (
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                setError(null);
                setInfo(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#7dd3fc',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '4px 0',
                textAlign: 'center',
              }}
            >
              {isAr ? 'نسيت كلمة السر؟' : 'Forgot password?'}
            </button>
          )}

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#7dd3fc',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                padding: '4px 0',
                textAlign: 'center',
              }}
            >
              {isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
