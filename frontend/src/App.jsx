import { useEffect, useState } from "react";
import InstagramDashboard from "./InstagramDashboard.jsx";
import { InstagramLogo, PulseLogo } from "./Icons.jsx";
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
        <div className="auth-brand">
          <PulseLogo size={34} />
          <div>
            <h1>PulseML</h1>
            <p className="muted" style={{ marginBottom: 0 }}>
              Sentiment intelligence &amp; continuous ML
            </p>
          </div>
        </div>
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
  const [analytics, setAnalytics] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [activeTab, setActiveTab] = useState("triage");
  const [mode, setMode] = useState("single");
  const [filter, setFilter] = useState("all");
  const [text, setText] = useState("");
  const [batchText, setBatchText] = useState("");
  const [latestResult, setLatestResult] = useState(null);
  const [batchSummary, setBatchSummary] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [message, setMessage] = useState("");

  async function refreshDashboard() {
    const [statusData, predData, analyticsData] = await Promise.all([
      api.status().catch(() => null),
      api.predictions().catch(() => ({ predictions: [] })),
      api.analytics().catch(() => null),
    ]);
    if (statusData) setStatus(statusData);
    if (predData?.predictions) setPredictions(predData.predictions);
    if (analyticsData) setAnalytics(analyticsData);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const igParam = params.get("ig");
    if (igParam === "connected") {
      setActiveTab("instagram");
      setMessage("Instagram account connected! Click Sync Now to fetch posts and comments.");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (igParam === "error") {
      setActiveTab("instagram");
      setMessage("Instagram authorization was cancelled or failed.");
      window.history.replaceState({}, "", window.location.pathname);
    }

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
      setBatchSummary(null);
      setText("");
      await refreshDashboard();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBatchPredict(e) {
    e.preventDefault();
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    setSubmitting(true);
    setMessage("");
    try {
      const data = await api.predictBatch(lines);
      setBatchSummary(data.summary);
      setLatestResult(null);
      setBatchText("");
      await refreshDashboard();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleCsvUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      const lines = raw
        .split(/\r?\n/)
        .map((line) => line.split(",")[0].replace(/^"|"$/g, "").trim())
        .filter((line) => line && line.toLowerCase() !== "text");
      setBatchText(lines.join("\n"));
    };
    reader.readAsText(file);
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
          <div className="brand-mark">
            <PulseLogo size={28} />
            <strong>PulseML</strong>
          </div>
          <span className="pill status-pill">
            <span
              className={`dot ${status?.mlServiceConnected ? "green pulse" : "red"}`}
            />
            {active ? `v${active.version} · ${(active.accuracy * 100).toFixed(1)}% acc` : "ML Offline"}
          </span>
          <div className="mode-toggle nav-tabs">
            <button
              type="button"
              className={`chip ${activeTab === "triage" ? "active-tab" : ""}`}
              onClick={() => setActiveTab("triage")}
            >
              Text &amp; CSV Triage
            </button>
            <button
              type="button"
              className={`chip tab-with-icon ${activeTab === "instagram" ? "active-tab" : ""}`}
              onClick={() => setActiveTab("instagram")}
            >
              <InstagramLogo size={15} />
              <span>Instagram Sentiment</span>
            </button>
          </div>
        </div>
        <div className="user-bar">
          <span className="muted">{user.email}</span>
          <button type="button" className="btn ghost" onClick={logout}>
            Sign Out
          </button>
        </div>
      </header>

      {message && <div className="alert info">{message}</div>}

      {activeTab === "instagram" ? (
        <InstagramDashboard onMessage={setMessage} />
      ) : (
        <>

      {analytics && (
        <section className="analytics-strip">
          <div className="stat">
            <span className="muted">Total Analyzed</span>
            <strong className="mono">{analytics.total}</strong>
          </div>
          <div className="stat">
            <span className="muted">Positive / Negative</span>
            <strong className="mono">
              {analytics.positiveCount} / {analytics.negativeCount}
            </strong>
          </div>
          <div className="stat">
            <span className="muted">Urgent Alerts</span>
            <strong className="mono urgent-text">{analytics.urgentCount}</strong>
          </div>
          <div className="stat">
            <span className="muted">Live Feedback Accuracy</span>
            <strong className="mono">
              {analytics.liveAccuracy !== null
                ? `${(analytics.liveAccuracy * 100).toFixed(1)}%`
                : "Needs feedback"}
            </strong>
          </div>
        </section>
      )}

      <main className="grid">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Customer Review &amp; Ticket Triage</h2>
              <p className="muted">
                Analyze single text or batch-process reviews/CSV in parallel.
              </p>
            </div>
            <div className="mode-toggle">
              <button
                type="button"
                className={`chip ${mode === "single" ? "active-tab" : ""}`}
                onClick={() => setMode("single")}
              >
                Single
              </button>
              <button
                type="button"
                className={`chip ${mode === "batch" ? "active-tab" : ""}`}
                onClick={() => setMode("batch")}
              >
                Batch / CSV
              </button>
            </div>
          </div>

          {mode === "single" ? (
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
          ) : (
            <form onSubmit={handleBatchPredict} className="stack">
              <textarea
                rows={4}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={"Paste 1 review or support ticket per line...\nCheckout keeps timing out with 500 error\nSuper fast delivery and clean UI"}
                required
              />
              <div className="batch-actions">
                <label className="btn file-btn">
                  Upload CSV
                  <input type="file" accept=".csv,.txt" onChange={handleCsvUpload} hidden />
                </label>
                <button type="submit" className="btn primary" disabled={submitting}>
                  {submitting ? "Processing Batch..." : "Run Batch Triage"}
                </button>
              </div>
            </form>
          )}

          {latestResult && (
            <div className="result-box">
              <div className="result-row">
                <span className={`badge ${latestResult.prediction.prediction}`}>
                  {latestResult.prediction.prediction}
                </span>
                {latestResult.prediction.priority === "high" && (
                  <span className="badge urgent">Urgent Alert</span>
                )}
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

          {batchSummary && (
            <div className="result-box">
              <div className="result-row">
                <strong>Batch Complete ({batchSummary.total} items)</strong>
                <span className="mono">{batchSummary.latencyMs} ms</span>
              </div>
              <div className="meta-row muted mono">
                <span>+{batchSummary.positiveCount} Pos / -{batchSummary.negativeCount} Neg</span>
                <span className="urgent-text">{batchSummary.urgentCount} Urgent</span>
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
        <div className="card-head">
          <div>
            <h2>Recent Predictions &amp; Triage Queue</h2>
            <p className="muted">
              High-confidence negative items are flagged Urgent. Label predictions to feed Continuous ML.
            </p>
          </div>
          <div className="mode-toggle">
            <button
              type="button"
              className={`chip ${filter === "all" ? "active-tab" : ""}`}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={`chip ${filter === "urgent" ? "active-tab" : ""}`}
              onClick={() => setFilter("urgent")}
            >
              Urgent
            </button>
            <button
              type="button"
              className={`chip ${filter === "unlabeled" ? "active-tab" : ""}`}
              onClick={() => setFilter("unlabeled")}
            >
              Needs Feedback
            </button>
          </div>
        </div>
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
              {predictions
                .filter((item) => {
                  if (filter === "urgent") {
                    return item.priority === "high" || item.prediction === "negative";
                  }
                  if (filter === "unlabeled") return !item.actualLabel;
                  return true;
                })
                .map((item) => (
                <tr key={item._id}>
                  <td>
                    {item.text}{" "}
                    {item.priority === "high" && (
                      <span className="badge urgent">Urgent</span>
                    )}
                  </td>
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
        </>
      )}
    </div>
  );
}
