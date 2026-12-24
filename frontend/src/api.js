const API_BASE = import.meta.env.VITE_API_URL || "/api";

export function getToken() {
  return localStorage.getItem("token");
}

export function setToken(token) {
  if (token) localStorage.setItem("token", token);
  else localStorage.removeItem("token");
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  register: (payload) =>
    request("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) =>
    request("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/auth/me"),
  status: () => request("/ml/status"),
  predict: (text) =>
    request("/ml/predict", { method: "POST", body: JSON.stringify({ text }) }),
  predictBatch: (texts) =>
    request("/ml/predict-batch", { method: "POST", body: JSON.stringify({ texts }) }),
  analytics: () => request("/ml/analytics"),
  predictions: () => request("/ml/predictions"),
  feedback: (id, actualLabel) =>
    request(`/ml/predictions/${id}/feedback`, {
      method: "PATCH",
      body: JSON.stringify({ actualLabel }),
    }),
  retrain: () => request("/ml/retrain", { method: "POST" }),
  igAuthUrl: () => request("/instagram/auth-url"),
  igDemoConnect: () => request("/instagram/demo-connect", { method: "POST" }),
  igSync: () => request("/instagram/sync", { method: "POST" }),
  igDisconnect: () => request("/instagram/disconnect", { method: "POST" }),
  igDashboard: () => request("/instagram/dashboard"),
  igPostComments: (postId, sentiment = "") =>
    request(
      `/instagram/posts/${postId}/comments${sentiment ? `?sentiment=${sentiment}` : ""}`
    ),
};
