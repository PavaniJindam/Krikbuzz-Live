const VALID_PURPOSES = new Set(['commentary', 'ask', 'moderation', 'summary']);

const usageStats = new Map();

function ensurePurposeBucket(purpose) {
  let bucket = usageStats.get(purpose);
  if (!bucket) {
    bucket = { success: 0, timeout: 0, rate_limit: 0, error: 0, empty: 0 };
    usageStats.set(purpose, bucket);
  }
  return bucket;
}

export function sanitizeLlmError(err) {
  const raw = err?.message || String(err || 'Unknown LLM error');
  return raw.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED]').slice(0, 200);
}

export function isLlmRateLimitError(err) {
  const status = Number(err?.status || err?.code);
  const msg = String(err?.message || '');
  return (
    status === 429 ||
    /\b429\b/.test(msg) ||
    msg.toUpperCase().includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('rate limit') ||
    msg.toLowerCase().includes('quota')
  );
}

export function classifyLlmErrorOutcome(err) {
  if (isLlmRateLimitError(err)) return 'rate_limit';
  if (err?.code === 'AI_TIMEOUT' || /timed out/i.test(String(err?.message || ''))) {
    return 'timeout';
  }
  return 'error';
}

/**
 * Log every actual Gemini API request with structured metadata.
 * NEVER logs API keys or prompt contents.
 */
export function logLlmCall({
  purpose,
  outcome,
  matchId = null,
  loopNum = null,
  seq = null,
  model = null,
  durationMs = null,
  detail = null,
  logger = console,
}) {
  const safePurpose = VALID_PURPOSES.has(purpose) ? purpose : 'unknown';
  const safeOutcome = ['success', 'timeout', 'rate_limit', 'error', 'empty'].includes(outcome)
    ? outcome
    : 'error';

  const bucket = ensurePurposeBucket(safePurpose);
  bucket[safeOutcome] = (bucket[safeOutcome] || 0) + 1;

  const entry = {
    tag: 'LLM_CALL',
    purpose: safePurpose,
    outcome: safeOutcome,
    matchId: matchId ?? null,
    loop_num: loopNum ?? null,
    seq: seq ?? null,
    model: model ?? null,
    durationMs: Number.isFinite(durationMs) ? Math.round(durationMs) : null,
  };
  if (detail) {
    entry.detail = sanitizeLlmError(detail);
  }

  const line = `[LLM] ${JSON.stringify(entry)}`;
  if (safeOutcome === 'success' || safeOutcome === 'empty') {
    if (typeof logger.log === 'function') {
      logger.log(line);
    }
  } else if (typeof logger.error === 'function') {
    logger.error(line);
  }

  return entry;
}

export function getLlmCallStats() {
  const out = {};
  for (const [purpose, bucket] of usageStats.entries()) {
    out[purpose] = { ...bucket };
  }
  return out;
}

export function resetLlmCallStats() {
  usageStats.clear();
}
