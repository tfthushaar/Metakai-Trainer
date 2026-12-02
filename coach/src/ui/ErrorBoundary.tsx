import { Component, type ReactNode } from 'react';

/** If a screen fails to draw, say so and offer a reload, instead of leaving a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="auth">
        <div className="card auth-card stack">
          <h2>Something went wrong on this screen</h2>
          <p className="muted">Your data is safe. Reload to carry on.</p>
          <button className="btn primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }
}
