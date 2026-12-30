import { useEffect, useRef, useState } from "react";
import { InstagramLogo } from "./Icons.jsx";
import { api } from "./api.js";

export default function InstagramDashboard({ onMessage }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [selectedPost, setSelectedPost] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentFilter, setCommentFilter] = useState("");
  const [loadingComments, setLoadingComments] = useState(false);
  const syncingRef = useRef(false);
  const selectedPostRef = useRef(null);
  const filterRef = useRef("");

  selectedPostRef.current = selectedPost;
  filterRef.current = commentFilter;

  async function loadDashboard() {
    try {
      const res = await api.igDashboard();
      setData(res);
    } catch (err) {
      onMessage(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (!data?.account || !autoSync) return undefined;

    const timer = setInterval(async () => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        await api.igSync();
        await loadDashboard();
        if (selectedPostRef.current) {
          const res = await api.igPostComments(
            selectedPostRef.current._id,
            filterRef.current
          );
          setComments(res.comments || []);
        }
      } catch {
        // Silent background retry on next tick
      } finally {
        syncingRef.current = false;
      }
    }, 15000);

    return () => clearInterval(timer);
  }, [data?.account?.igUserId, autoSync]);

  async function handleConnectInstagram() {
    setBusy(true);
    onMessage("");
    try {
      const res = await api.igAuthUrl();
      if (res.configured && res.url) {
        window.location.href = res.url;
        return;
      }
      onMessage(res.message || "Meta App credentials are not configured yet.");
    } catch (err) {
      onMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoConnect() {
    setBusy(true);
    onMessage("");
    try {
      const res = await api.igDemoConnect();
      onMessage(
        `Connected ${res.username} and analyzed ${res.newlyAnalyzed} comments with PulseML.`
      );
      await loadDashboard();
    } catch (err) {
      onMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    setBusy(true);
    onMessage("");
    try {
      const res = await api.igSync();
      onMessage(`Sync complete. Newly analyzed comments: ${res.newlyAnalyzed}`);
      await loadDashboard();
      if (selectedPost) {
        await openPost(selectedPost, commentFilter);
      }
    } catch (err) {
      onMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    setBusy(true);
    onMessage("");
    try {
      await api.igDisconnect();
      setSelectedPost(null);
      setComments([]);
      await loadDashboard();
      onMessage("Instagram account disconnected.");
    } catch (err) {
      onMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openPost(post, sentiment = "") {
    setSelectedPost(post);
    setCommentFilter(sentiment);
    setLoadingComments(true);
    try {
      const res = await api.igPostComments(post._id, sentiment);
      setComments(res.comments || []);
    } catch (err) {
      onMessage(err.message);
    } finally {
      setLoadingComments(false);
    }
  }

  if (loading) {
    return <div className="card muted">Loading Instagram dashboard...</div>;
  }

  const account = data?.account;
  const overview = data?.overview || {
    postsAnalyzed: 0,
    commentsAnalyzed: 0,
    positivePct: 0,
    negativePct: 0,
  };
  const posts = data?.posts || [];

  if (!account) {
    return (
      <section className="card ig-connect-card">
        <div className="ig-hero-badge">
          <InstagramLogo size={42} />
        </div>
        <h2>Instagram Sentiment Analysis</h2>
        <p className="muted ig-hero-sub">
          Connect an Instagram Professional account to fetch eligible posts and comments,
          analyze each comment with PulseML&apos;s sentiment model, and review
          post-wise feedback in real time.
        </p>
        <div className="ig-feature-pills">
          <span className="pill">15s Auto-Sync</span>
          <span className="pill">Post-wise Breakdown</span>
          <span className="pill">TF-IDF + Logistic Regression</span>
        </div>
        <div className="batch-actions ig-hero-actions">
          <button
            type="button"
            className="btn ig-primary"
            onClick={handleConnectInstagram}
            disabled={busy}
          >
            <InstagramLogo size={17} />
            <span>{busy ? "Please wait..." : "Connect Instagram"}</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={handleDemoConnect}
            disabled={busy}
          >
            Load Demo Account
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="stack">
      <div className="card ig-header-card">
        <div className="card-head">
          <div className="ig-title-row">
            <div className="ig-header-icon">
              <InstagramLogo size={32} />
            </div>
            <div>
              <h2>Instagram Sentiment Dashboard</h2>
              <p className="muted" style={{ marginBottom: 0 }}>
                Connected as <strong>@{account.username}</strong>
                {account.lastSyncedAt
                  ? ` · Last synced ${new Date(account.lastSyncedAt).toLocaleString()}`
                  : ""}
              </p>
            </div>
          </div>
          <div className="mode-toggle">
            <span className="pill ig-connected-pill">
              <span className="dot green" />
              Instagram connected
            </span>
            <button
              type="button"
              className={`chip ${autoSync ? "active-tab" : ""}`}
              onClick={() => setAutoSync((v) => !v)}
              title="Automatically sync new Instagram comments every 15 seconds"
            >
              Auto-Sync: {autoSync ? "ON (15s)" : "OFF"}
            </button>
            <button type="button" className="btn" onClick={handleSync} disabled={busy}>
              {busy ? "Syncing..." : "Sync Now"}
            </button>
            <button type="button" className="btn" onClick={handleDisconnect} disabled={busy}>
              Disconnect
            </button>
          </div>
        </div>
      </div>

      <section className="analytics-strip">
        <div className="stat">
          <span className="muted">Posts analyzed</span>
          <strong className="mono big-num">{overview.postsAnalyzed}</strong>
          <span className="muted small-sub">Eligible posts synced</span>
        </div>
        <div className="stat">
          <span className="muted">Comments analyzed</span>
          <strong className="mono big-num">{overview.commentsAnalyzed}</strong>
          <span className="muted small-sub">Comments processed</span>
        </div>
        <div className="stat">
          <span className="muted">Positive comments</span>
          <strong className="mono big-num pos-text">{overview.positivePct}%</strong>
          <span className="muted small-sub">Share of analyzed comments</span>
        </div>
        <div className="stat">
          <span className="muted">Negative comments</span>
          <strong className="mono big-num neg-text">{overview.negativePct}%</strong>
          <span className="muted small-sub">Share of analyzed comments</span>
        </div>
      </section>

      <section className="card">
        <h2>Post-wise sentiment</h2>
        <p className="muted">
          Sentiment is calculated from comments analyzed for each post. Click a post to inspect
          individual comments.
        </p>

        {posts.length === 0 ? (
          <p className="muted">No eligible posts found yet. Click Sync Now to fetch posts.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Instagram post</th>
                  <th>Comments</th>
                  <th>Positive</th>
                  <th>Negative</th>
                  <th>Sentiment split</th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => {
                  const total = post.analyzedCount || 0;
                  const posPct = total > 0 ? Math.round((post.positiveCount / total) * 100) : 0;
                  const negPct = total > 0 ? 100 - posPct : 0;
                  const isSelected = selectedPost?._id === post._id;

                  return (
                    <tr
                      key={post._id}
                      className={`clickable-row ${isSelected ? "selected-row" : ""}`}
                      onClick={() => openPost(post, "")}
                    >
                      <td>
                        <div className="ig-post-cell">
                          {post.mediaUrl ? (
                            <img src={post.mediaUrl} alt="" className="ig-thumb" />
                          ) : (
                            <div className="ig-thumb ig-thumb-fallback">
                              <InstagramLogo size={18} />
                            </div>
                          )}
                          <span>{post.caption || "(No caption)"}</span>
                        </div>
                      </td>
                      <td className="mono">{total}</td>
                      <td className="mono">
                        {total > 0 ? `${posPct}%` : <span className="muted">No comments analyzed</span>}
                      </td>
                      <td className="mono">{total > 0 ? `${negPct}%` : "—"}</td>
                      <td style={{ minWidth: 160 }}>
                        {total > 0 ? (
                          <div className="split-bar">
                            <div className="split-pos" style={{ width: `${posPct}%` }} />
                            <div className="split-neg" style={{ width: `${negPct}%` }} />
                          </div>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedPost && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Post Comments</h2>
              <p className="muted">{selectedPost.caption || "(No caption)"}</p>
            </div>
            <div className="mode-toggle">
              <button
                type="button"
                className={`chip ${commentFilter === "" ? "active-tab" : ""}`}
                onClick={() => openPost(selectedPost, "")}
              >
                All
              </button>
              <button
                type="button"
                className={`chip ${commentFilter === "positive" ? "active-tab" : ""}`}
                onClick={() => openPost(selectedPost, "positive")}
              >
                Positive
              </button>
              <button
                type="button"
                className={`chip ${commentFilter === "negative" ? "active-tab" : ""}`}
                onClick={() => openPost(selectedPost, "negative")}
              >
                Negative
              </button>
            </div>
          </div>

          {loadingComments ? (
            <p className="muted">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="muted">No comments match this filter.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Author</th>
                  <th>Comment</th>
                  <th>Sentiment</th>
                  <th>Confidence</th>
                </tr>
              </thead>
              <tbody>
                {comments.map((c) => (
                  <tr key={c._id}>
                    <td className="mono">
                      {c.authorUsername ? `@${c.authorUsername}` : "—"}
                    </td>
                    <td>{c.text}</td>
                    <td>
                      {c.prediction ? (
                        <span className={`badge ${c.prediction}`}>{c.prediction}</span>
                      ) : (
                        <span className="muted">Pending</span>
                      )}
                    </td>
                    <td className="mono">
                      {c.confidence !== null && c.confidence !== undefined
                        ? `${(c.confidence * 100).toFixed(1)}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
