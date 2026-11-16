import { Component } from 'react';

// Catches render errors so one broken screen shows a way forward instead of a blank page.
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="auth" role="alert">
        <div className="auth__card">
          <header className="auth__header">
            <h1>This screen hit an error</h1>
            <p className="muted">Scores already recorded are safe on the server. Reload to try again.</p>
          </header>
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </section>
    );
  }
}
