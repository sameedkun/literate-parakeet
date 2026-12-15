import { Component, type ReactNode } from "react";

/**
 * Unexpected crash (proposal 0002 §7). The game is saved after every action, so the message can
 * say so, and Home offers to continue it.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="home">
        <div className="home-card crashed" role="alert">
          <h1>Something went wrong</h1>
          <p>Your game was saved after the last move.</p>
          {/* A full page load, so nothing of the broken screen is left over. */}
          <a className="button primary big" href="/">
            Back to home
          </a>
        </div>
      </main>
    );
  }
}
