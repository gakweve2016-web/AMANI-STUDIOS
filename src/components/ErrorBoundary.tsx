import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--studio-canvas)] text-[var(--studio-ink)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] p-8 space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-[var(--studio-bronze)]">Application Recovery</p>
            <h1 className="text-2xl font-semibold">Something went wrong</h1>
            <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">
              We encountered an unexpected error while loading this view. Please reload the page to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] text-sm font-medium hover:bg-[var(--studio-primary-hover)] transition-colors cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
