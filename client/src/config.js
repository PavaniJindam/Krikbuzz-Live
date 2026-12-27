const rawApiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:5000').trim();
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, '');

function deriveWsBaseUrl(httpUrl) {
  try {
    const parsed = new URL(httpUrl);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}`;
  } catch {
    return 'ws://localhost:5000';
  }
}

const rawWsUrl = (import.meta.env.VITE_WS_URL || '').trim();
export const WS_BASE_URL = (rawWsUrl || deriveWsBaseUrl(API_BASE_URL)).replace(/\/+$/, '');

export function buildMatchWsUrl(matchId, sinceSeq = 0) {
  const safeSince = Math.max(0, Number(sinceSeq) || 0);
  return `${WS_BASE_URL}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(safeSince)}`;
}
