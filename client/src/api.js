const TOKEN_KEY = "evidyaloka_token";
const USER_KEY = "evidyaloka_user";
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

export function getStoredSession() {
  const token = localStorage.getItem(TOKEN_KEY);
  const rawUser = localStorage.getItem(USER_KEY);
  if (!token || !rawUser) return null;
  try {
    return { token, user: JSON.parse(rawUser) };
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, { method = "GET", body, onUnauthorized } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const isFormData = body instanceof FormData;
  const headers = {};
  if (!isFormData) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
          ? body
          : JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach server. Make sure backend is running on port 5000.");
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (res.status === 401 && onUnauthorized) {
    onUnauthorized();
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  register: (username, password) =>
    request("/api/auth/register", { method: "POST", body: { username, password } }),
  login: (username, password) =>
    request("/api/auth/login", { method: "POST", body: { username, password } }),
  listChats: (onUnauthorized) => request("/api/chats", { onUnauthorized }),
  getChat: (id, onUnauthorized) => request(`/api/chats/${id}`, { onUnauthorized }),
  createChat: (prompt, level, language, imageFile, onUnauthorized, useRag = false) => {
    if (imageFile) {
      const form = new FormData();
      form.append("prompt", prompt);
    form.append("useRag", String(Boolean(useRag)));
      form.append("level", level);
      form.append("language", language);
      form.append("image", imageFile);
      return request("/api/chats", { method: "POST", body: form, onUnauthorized });
    }
    return request("/api/chats", {
      method: "POST",
      body: { prompt, level, language, useRag: Boolean(useRag) },
      onUnauthorized,
    });
  },
  sendMessage: (id, prompt, imageFile, onUnauthorized, useRag = false) => {
    if (imageFile) {
      const form = new FormData();
      form.append("prompt", prompt);
    form.append("useRag", String(Boolean(useRag)));
      form.append("image", imageFile);
      return request(`/api/chats/${id}/messages`, {
        method: "POST",
        body: form,
        onUnauthorized,
      });
    }
    return request(`/api/chats/${id}/messages`, {
      method: "POST",
      body: { prompt, useRag: Boolean(useRag) },
      onUnauthorized,
    });
  },
    uploadRagDoc: async (file, chatId = "pending") => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const form = new FormData();
    form.append("chatId", chatId || "pending");
    form.append("file", file);
    const res = await fetch(`${BASE_URL}/api/chats/rag/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    return res.json();
  },
  getRagStatus: async (onUnauthorized) =>
    request("/api/chats/rag/status", { onUnauthorized }),
  getRagDocs: async (chatId = "pending") => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const res = await fetch(`${BASE_URL}/api/chats/rag/docs?chatId=${encodeURIComponent(chatId || "pending")}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return { docs: [] };
    return res.json();
  },
  deleteRagDoc: async (docId) => {
    const token = localStorage.getItem(TOKEN_KEY) || "";
    const res = await fetch(`${BASE_URL}/api/chats/rag/docs/${docId}`, {
      method: "DELETE",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error("Delete failed");
    return res.json();
  },
  deleteChat: (id, onUnauthorized) =>
    request(`/api/chats/${id}`, { method: "DELETE", onUnauthorized }),
};
