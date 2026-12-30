import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { prewarmLeaderboard, reportCrash } from './firebase';
import { scheduleIdleOnce } from './shared/idle';
import { addBreadcrumb } from './telemetry';
import './styles.css';

// Benign browser noise that should never be counted as a crash.
const IGNORED_ERRORS = [/ResizeObserver loop/i, /^Script error\.?$/i, /font/i, /AbortError/i];

function isIgnored(message: string): boolean {
  return IGNORED_ERRORS.some((re) => re.test(message));
}

window.addEventListener('error', (event) => {
  const message = String(event.message || event.error?.message || '');
  if (!message || isIgnored(message)) return;
  void reportCrash({
    message,
    stack: event.error?.stack || `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`,
    context: 'window.error',
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const message = String(reason?.message || reason || 'Unhandled promise rejection');
  if (isIgnored(message)) return;
  // Firestore permission errors are already surfaced in-game; still log them for diagnosis.
  void reportCrash({
    message,
    stack: reason?.stack || '',
    context: 'promise.rejection',
  });
});

window.addEventListener('webglcontextlost', () => {
  addBreadcrumb('webgl:contextlost');
  void reportCrash({
    message: 'WebGL rendering context lost',
    context: 'webgl.contextlost',
    force: true,
  });
}, true);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary
      onCrash={(message, stack) =>
        void reportCrash({ message, stack, context: 'react.render', force: true })
      }
    >
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// Warm the Hall of Fame's Firestore channel after the app has painted, so the trophy tap does not
// pay for it. Measured cold cost of that first read on the shipped build: 4.4 to 15.5 seconds.
scheduleIdleOnce(() => {
  void prewarmLeaderboard();
}, {
  requestIdleCallback:
    typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (cb, opts) => window.requestIdleCallback(cb, opts)
      : undefined,
  setTimeout: (cb, ms) => window.setTimeout(cb, ms),
  clearTimeout: (id) => window.clearTimeout(id),
});
