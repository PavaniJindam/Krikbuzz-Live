import { API_BASE_URL } from '../config.js';

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      cache: method === 'GET' ? 'no-store' : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error = new Error(
      `Unable to reach the Krikbuzz backend at ${API_BASE_URL}. Make sure the server is running.`
    );
    error.status = 0;
    throw error;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || `Request failed with status ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  getHealth: () => request('/api/health'),
  getMatches: () => request('/api/matches'),
  getMatch: (matchId) => request(`/api/matches/${encodeURIComponent(matchId)}`),
  getMatchBalls: (matchId, since = 0) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(since)}`),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  getReplayStatus: (matchId, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/replay`, { token }),
  controlReplay: (matchId, payload, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/replay`, {
      method: 'POST',
      body: payload,
      token,
    }),
  submitPrediction: (matchId, payload, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: payload,
      token,
    }),
  getLeaderboard: (matchId) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
  getChatMessages: (matchId, limit = 50) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=${encodeURIComponent(limit)}`),
  sendChatMessage: (matchId, payload, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: payload,
      token,
    }),
  askMatch: (matchId, payload, token) =>
    request(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: payload,
      token,
    }),
};
