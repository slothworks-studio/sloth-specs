import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[sloth-specs] render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className="h-screen w-screen flex items-center justify-center p-6 qs-blueprint-bg">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/45 qs-panel shadow-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h1 className="text-base font-bold text-rose-600 dark:text-rose-300">
              Sloth Specs hit a startup error
            </h1>
            <p className="text-xs qs-muted leading-relaxed">
              Something prevented the workspace from rendering. Your saved projects are still stored
              locally in your browser.
            </p>
          </div>
          <pre className="text-[11px] font-mono rounded-lg border qs-border-subtle qs-surface-2/60 p-3 overflow-x-auto whitespace-pre-wrap break-words">
            {this.state.error.message || String(this.state.error)}
          </pre>
          <div className="flex flex-wrap gap-2 justify-end">
            <button
              type="button"
              onClick={() => {
                window.location.hash = '';
                window.location.reload();
              }}
              className="qs-btn !text-xs"
            >
              Clear Hash &amp; Reload
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="qs-btn qs-btn-primary !text-xs"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
