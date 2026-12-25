import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onCrash?: (message: string, stack: string) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected game error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    const stack = [error?.stack || '', info?.componentStack || ''].filter(Boolean).join('\n');
    this.props.onCrash?.(error?.message || String(error), stack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            background: 'linear-gradient(180deg, #0369a1 0%, #0b2545 100%)',
            color: '#fff',
            fontFamily: 'Cairo, Rajdhani, system-ui, sans-serif',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              maxWidth: 360,
              width: '100%',
              background: 'rgba(16, 41, 76, 0.94)',
              border: '1.5px solid rgba(186, 230, 253, 0.4)',
              borderRadius: 20,
              padding: 22,
            }}
          >
            <h2 style={{ margin: '0 0 8px', color: '#fde047' }}>Game Recovered</h2>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#e0f2fe' }}>
              An unexpected error occurred and was automatically reported.
            </p>
            <div
              style={{
                fontSize: 11,
                color: '#fca5a5',
                background: 'rgba(0,0,0,0.35)',
                padding: '8px 10px',
                borderRadius: 10,
                marginBottom: 14,
                wordBreak: 'break-word',
              }}
            >
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: 12,
                border: '1px solid #fef08a',
                borderBottom: '4px solid #b45309',
                background: 'linear-gradient(180deg, #fde047, #f59e0b)',
                color: '#1c1404',
                fontWeight: 900,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
