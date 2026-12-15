import { useEffect, useState } from "react";
import { api, getToken, setToken } from "./api.js";

function AuthCard({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data =
        mode === "login"
          ? await api.login({ email, password })
          : await api.register({ name, email, password });
      setToken(data.token);
      onAuth(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <h1>PulseML</h1>
        <p className="muted">Minimalist sentiment inference & continuous ML</p>
        <form onSubmit={handleSubmit} className="stack">
          {mode === "register" && (
            <label>
              Name
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Hamza"
                required
              />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              minLength={6}
              required
            />
          </label>
          {error && <div className="alert error">{error}</div>}
          <button type="submit" className="btn primary" disabled={loading}>
            {loading ? "Please wait..." : mode === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setError("");
            setMode(mode === "login" ? "register" : "login");
          }}
        >
          {mode === "login"
            ? "Need an account? Register"
            : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [status, setStatus] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [text, setText] = useState("");
  const [latestResult, setLatestResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [message, setMessage] = useState("");

  async function refreshDashboard() {
    const [statusData, predData] = await Promise.all([
      api.status().catch(() => null),
      api.predictions().catch(() => ({ predictions: [] })),
    ]);
    if (statusData) setStatus(statusData);
    if (predData?.predictions) setPredictions(predData.predictions);
  }

  useEffect(() => {
    async function init() {
      if (!getToken()) {
        setBooting(false);
        return;
      }
      try {
        const { user: me } = await api.me();
        setUser(me);
        await refreshDashboard();
      } catch {
        setToken(null);
      } finally {
        setBooting(false);
      }
    }
    init();
  }, []);

  async function handlePredict(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSubmitting(true);
    setMessage("");
    try {
      const data = await api.predict(text.trim());
      setLatestResult(data);
      setText("");
      await refreshDashboard();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFeedback(id, actualLabel) {
    setMessage("");
    try {
      await api.feedback(id, actualLabel);
      await refreshDashboard();
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function handleRetrain() {
    setRetraining(true);
    setMessage("");
    try {
      const { report } = await api.retrain();
      setMessage(
        `Pipeline complete: v${report.version} | accuracy ${(report.accuracy * 100).toFixed(1)}% | ${
          report.promoted ? "Promoted to production" : "Rejected by quality gate"
        }`
      );
      await refreshDashboard();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setRetraining(false);
    }
  }

  function logout() {
    setToken(null);
    setUser(null);
    setPredictions([]);
    setLatestResult(null);
  }

  if (booting) {
    return <div className="center muted">Loading...</div>;
  }

  if (!user) {
    return (
      <AuthCard
        onAuth={async (u) => {
          setUser(u);
          await refreshDashboard();
        }}
      />
    );
  }

  const active = status?.activeModel;

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <strong>PulseML</strong>
          <span className="pill">
            <span
              className={`dot ${status?.mlServiceConnected ? "green" : "red"}`}
            />
            {active ? `v${active.version} · ${(active.accuracy * 100).toFixed(1)}% acc` : "ML Offline"}
          </span>
        </div>
        <div className="user-bar">
          <span className="muted">{user.email}</span>
          <button type="button" className="btn ghost" onClick={logout}>
            Sign Out
          </button>
        </div>
      </header>

      {message && <div className="alert info">{message}</div>}

      <main className="grid">
        <section className="card">
          <h2>Sentiment Inference</h2>
          <p className="muted">
            Run real-time cloud inference via Express &rarr; FastAPI scikit-learn.
          </p>
          <form onSubmit={handlePredict} className="stack">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Smooth container deployment with zero downtime..."
              required
            />
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? "Analyzing..." : "Analyze Sentiment"}
            </button>
          </form>

          {latestResult && (
            <div className="result-box">
              <div className="result-row">
                <span className={`badge ${latestResult.prediction.prediction}`}>
                  {latestResult.prediction.prediction}
                </span>
                <span className="mono">
                  {(latestResult.prediction.confidence * 100).toFixed(1)}% confidence
                </span>
              </div>
              <div className="meta-row muted mono">
                <span>Model v{latestResult.prediction.modelVersion}</span>
                <span>{latestResult.prediction.latencyMs} ms</span>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Continuous ML Pipeline</h2>
              <p className="muted">
                Retrains on seed data + labeled user feedback with accuracy gating.
              </p>
            </div>
            <button
              type="button"
              className="btn primary"
              onClick={handleRetrain}
              disabled={retraining}
            >
              {retraining ? "Training..." : "Run Retrain"}
            </button>
          </div>

          <div className="stats-grid">
            <div className="stat">
              <span className="muted">Active Version</span>
              <strong className="mono">{active ? `v${active.version}` : "—"}</strong>
            </div>
            <div className="stat">
              <span className="muted">Accuracy / F1</span>
              <strong className="mono">
                {active
                  ? `${(active.accuracy * 100).toFixed(1)}% / ${(active.f1_score * 100).toFixed(1)}%`
                  : "—"}
              </strong>
            </div>
            <div className="stat">
              <span className="muted">Training Samples</span>
              <strong className="mono">{active?.sample_count ?? "—"}</strong>
            </div>
            <div className="stat">
              <span className="muted">MongoDB Feedback</span>
              <strong className="mono">{status?.labeledFeedbackCount ?? 0}</strong>
            </div>
          </div>

          {status?.recentRuns?.length > 0 && (
            <div className="runs">
              <h3>Recent Pipeline Runs</h3>
              <table>
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Accuracy</th>
                    <th>Samples</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {status.recentRuns.map((run) => (
                    <tr key={run._id}>
                      <td className="mono">v{run.version}</td>
                      <td className="mono">{(run.accuracy * 100).toFixed(1)}%</td>
                      <td className="mono">{run.sampleCount}</td>
                      <td>
                        <span className={`badge ${run.promoted ? "positive" : "negative"}`}>
                          {run.promoted ? "Promoted" : "Rejected"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <section className="card history-card">
        <h2>Recent Predictions &amp; Feedback Loop</h2>
        <p className="muted">
          Label predictions below to feed new ground-truth data into the next retrain cycle.
        </p>
        {predictions.length === 0 ? (
          <p className="muted">No predictions yet. Submit text above to begin.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Input Text</th>
                <th>Predicted</th>
                <th>Confidence</th>
                <th>Feedback (Ground Truth)</th>
              </tr>
            </thead>
            <tbody>
              {predictions.map((item) => (
                <tr key={item._id}>
                  <td>{item.text}</td>
                  <td>
                    <span className={`badge ${item.prediction}`}>{item.prediction}</span>
                  </td>
                  <td className="mono">{(item.confidence * 100).toFixed(1)}%</td>
                  <td>
                    <div className="fb-actions">
                      <button
                        type="button"
                        className={`chip ${item.actualLabel === "positive" ? "active-pos" : ""}`}
                        onClick={() => handleFeedback(item._id, "positive")}
                      >
                        Positive
                      </button>
                      <button
                        type="button"
                        className={`chip ${item.actualLabel === "negative" ? "active-neg" : ""}`}
                        onClick={() => handleFeedback(item._id, "negative")}
                      >
                        Negative
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
