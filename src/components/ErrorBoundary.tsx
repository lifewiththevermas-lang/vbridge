import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[VBridge ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen vb-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full vb-card rounded-2xl p-6 shadow-xl text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold">VBridge paused unexpectedly</h1>
            <p className="text-sm vb-text-secondary leading-relaxed">
              Your local transcripts, glossary, and settings are safe. You can recover right away.
            </p>
            <div className="text-xs font-mono vb-subtle rounded-xl p-3 text-left break-words vb-text-muted">
              {this.state.errorMessage}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-semibold px-4 py-3 transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Resume VBridge
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[48px] inline-flex items-center justify-center rounded-xl vb-subtle hover:opacity-90 font-medium px-4 py-3 transition cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
