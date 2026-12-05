export function App() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="PromptPlanner home">
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span>PromptPlanner</span>
        </a>
        <span className="topbar-note">A clearer starting point for complex work</span>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <p className="eyebrow">
          <span className="status-dot" aria-hidden="true" />
          Your thinking space, before the prompt
        </p>
        <h1 id="hero-title">
          Think it through.
          <br />
          <span>Then prompt.</span>
        </h1>
        <p className="hero-copy">
          Turn an early idea into a clear, reviewable specification. Discover what is missing, make
          consequential decisions, and keep your intent intact.
        </p>

        <div className="principles" aria-label="Product principles">
          <div className="principle">
            <span className="principle-number">01</span>
            <span>Clarify what matters</span>
          </div>
          <div className="principle">
            <span className="principle-number">02</span>
            <span>Stay in control</span>
          </div>
          <div className="principle">
            <span className="principle-number">03</span>
            <span>Export anywhere</span>
          </div>
        </div>
      </section>

      <footer className="footer">
        <span>Local-first by design. Your intent stays yours.</span>
        <span className="build-status">Foundation workspace · PP-001</span>
      </footer>
    </main>
  );
}
