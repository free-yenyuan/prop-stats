import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCw } from 'lucide-react';
import { Button } from '../ui/Button';

export interface ErrorBoundaryProps {
  resetKey?: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[PropStats ErrorBoundary]', error, info);
  }

  handleReset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        role="alert"
        className="mx-auto my-10 max-w-lg rounded-xl border border-loss-line bg-surface-1 p-6 text-ink"
      >
        <div className="flex items-start gap-3.5">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-loss-line bg-loss-soft text-loss">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-ink">页面渲染出现异常</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">
              本地账本数据不受影响。您可以尝试重新加载当前视图，或返回总览页面。
            </p>
            <pre className="mt-3 max-h-28 overflow-auto rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[11px] text-loss">
              {error.message || 'Unknown render error'}
            </pre>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="sm"
                icon={<RotateCw className="h-3.5 w-3.5" />}
                onClick={this.handleReset}
              >
                重新加载视图
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<Home className="h-3.5 w-3.5" />}
                onClick={() => {
                  window.location.hash = '#/';
                  this.handleReset();
                }}
              >
                返回总览
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
