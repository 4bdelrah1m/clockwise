import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '../../lib/i18n';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Clockwise crashed', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-[var(--bg)] px-8 text-center">
          <div className="text-4xl" aria-hidden>
            ⏱️
          </div>
          <h1 className="text-[22px] font-bold">{t('error.boundary.title')}</h1>
          <p className="max-w-[300px] text-[14px] leading-6 text-[var(--secondary-label)]">
            {t('error.boundary.body')}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pressable rounded-btn bg-accent px-5 py-3 text-[15px] font-semibold text-white"
          >
            {t('error.boundary.reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
