import { GoogleGenAI } from '@google/genai';
import {
  findExistingCommentaryByDelivery,
  saveBallCommentary,
  getBallsMissingCommentary,
} from './cricket.service.js';
import {
  logLlmCall,
  sanitizeLlmError,
  isLlmRateLimitError,
  classifyLlmErrorOutcome,
} from './llmLogger.js';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 60000;
const MAX_COMMENTARY_LENGTH = 280;

const WICKET_LABELS = {
  bowled: 'bowled',
  caught: 'caught',
  lbw: 'LBW',
  run_out: 'run out',
  stumped: 'stumped',
  hit_wicket: 'hit wicket',
};

function sanitizeErrorMessage(err) {
  const raw = err?.message || String(err || 'Unknown AI error');
  // Defense-in-depth: scrub any accidental key-like fragments before logging.
  return raw.replace(/AIza[0-9A-Za-z\-_]{10,}/g, '[REDACTED]').slice(0, 200);
}

function cleanCommentaryText(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_COMMENTARY_LENGTH
    ? `${cleaned.slice(0, MAX_COMMENTARY_LENGTH - 3).trim()}...`
    : cleaned;
}

function isRateLimitError(err) {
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

export function buildFallbackCommentary(ball) {
  const batter = (ball?.batter || 'Batter').trim();
  const bowler = (ball?.bowler || 'Bowler').trim();
  const runsOffBat = Number(ball?.runs_off_bat ?? 0);
  const extrasType = ball?.extras_type ?? null;
  const extrasRuns = Number(ball?.extras_runs ?? 0);
  const totalRuns = Number(ball?.total_runs ?? runsOffBat + extrasRuns);

  if (ball?.is_wicket) {
    const how = WICKET_LABELS[ball.wicket_type] || 'out';
    const outBatter = (ball.dismissed_batter || batter).trim();
    const runNote = totalRuns > 0 ? ` with ${totalRuns} run${totalRuns === 1 ? '' : 's'}` : '';
    if (ball.wicket_type === 'run_out') {
      return `Wicket! ${outBatter} is run out off ${bowler}'s delivery${runNote}.`;
    }
    return `Wicket! ${bowler} dismisses ${outBatter} (${how})${runNote}.`;
  }

  if (extrasType === 'wide') {
    return `Wide from ${bowler} to ${batter}, ${extrasRuns} extra run${extrasRuns === 1 ? '' : 's'}.`;
  }

  if (extrasType === 'no_ball') {
    if (runsOffBat > 0) {
      return `No-ball from ${bowler} to ${batter}, ${runsOffBat} off the bat (${totalRuns} total).`;
    }
    return `No-ball from ${bowler} to ${batter}, ${extrasRuns} extra run${extrasRuns === 1 ? '' : 's'}.`;
  }

  if (extrasType === 'bye') {
    return `${bowler} to ${batter}: ${extrasRuns} bye${extrasRuns === 1 ? '' : 's'}.`;
  }

  if (extrasType === 'leg_bye') {
    return `${bowler} to ${batter}: ${extrasRuns} leg-bye${extrasRuns === 1 ? '' : 's'}.`;
  }

  if (runsOffBat === 6) {
    return `Six! ${batter} clears the rope off ${bowler}.`;
  }

  if (runsOffBat === 4) {
    return `Four! ${batter} finds the boundary off ${bowler}.`;
  }

  if (runsOffBat === 0) {
    return `Dot ball from ${bowler} to ${batter}, no run.`;
  }

  if (runsOffBat === 1) {
    return `${batter} takes 1 run off ${bowler}.`;
  }

  return `${batter} takes ${runsOffBat} runs off ${bowler}.`;
}

export function isFallbackCommentary(text, ball) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return text.trim() === buildFallbackCommentary(ball);
}

export function buildDeliveryKey(ball) {
  return [
    ball.match_id ?? '',
    ball.innings,
    ball.over_num,
    ball.ball_in_over,
    (ball.batter || '').trim().toLowerCase(),
    (ball.bowler || '').trim().toLowerCase(),
    ball.runs_off_bat ?? 0,
    ball.extras_type ?? '',
    ball.extras_runs ?? 0,
    ball.total_runs ?? 0,
    ball.is_legal ? 1 : 0,
    ball.is_wicket ? 1 : 0,
    ball.wicket_type ?? '',
    (ball.dismissed_batter || '').trim().toLowerCase(),
  ].join('|');
}

export function buildCommentaryPrompt(ball) {
  // Intentionally omit over numbers and ball numbers so the model never invents or cites them.
  const deliveryData = {
    batter: ball.batter,
    bowler: ball.bowler,
    runs_off_bat: ball.runs_off_bat,
    extras_type: ball.extras_type ?? null,
    extras_runs: ball.extras_runs ?? 0,
    total_runs: ball.total_runs,
    is_legal: Boolean(ball.is_legal),
    is_wicket: Boolean(ball.is_wicket),
    wicket_type: ball.wicket_type ?? null,
    dismissed_batter: ball.dismissed_batter ?? null,
  };

  return [
    'You are a concise cricket broadcast commentator.',
    'Write EXACTLY ONE short, energetic cricket commentary sentence (max 20 words) using ONLY the facts explicitly present in the delivery data below.',
    'Do NOT mention over numbers, ball numbers, innings numbers, match scores, totals, series context, stadium details, or shot locations.',
    'Do NOT invent any context not present in the JSON.',
    'Return plain text only with no markdown or quotation marks.',
    '',
    `Delivery JSON: ${JSON.stringify(deliveryData)}`,
  ].join('\n');
}

function withTimeout(promise, timeoutMs) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Gemini commentary timed out after ${timeoutMs}ms`);
      err.code = 'AI_TIMEOUT';
      reject(err);
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function createDefaultGenerateFn() {
  let client = null;
  let cachedKey = null;

  return async (prompt, { model }) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.trim().length === 0) {
      return null;
    }

    if (!client || cachedKey !== apiKey) {
      client = new GoogleGenAI({ apiKey });
      cachedKey = apiKey;
    }

    const response = await client.models.generateContent({
      model: model || process.env.GEMINI_MODEL || DEFAULT_MODEL,
      contents: prompt,
    });

    return response?.text ?? null;
  };
}

export function createCommentaryService(options = {}) {
  const findExistingFn = options.findExistingFn || findExistingCommentaryByDelivery;
  const saveFn = options.saveFn || saveBallCommentary;
  const getMissingFn = options.getMissingFn || getBallsMissingCommentary;
  const generateFn = options.generateFn || createDefaultGenerateFn();
  const broadcastCommentaryFn = options.broadcastCommentaryFn || null;
  const timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS;
  const maxConcurrent = Math.max(1, Number(options.maxConcurrent) || DEFAULT_MAX_CONCURRENT);
  const rateLimitCooldownMs =
    Number(options.rateLimitCooldownMs) >= 0
      ? Number(options.rateLimitCooldownMs)
      : DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const model = options.model || process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const logger = options.logger || console;
  const nowFn = options.nowFn || (() => Date.now());
  const isDemoMatchFn =
    options.isDemoMatchFn ||
    ((matchId) => {
      const envDemoId = Number(process.env.DEMO_MATCH_ID);
      const demoId = Number.isSafeInteger(envDemoId) && envDemoId > 0 ? envDemoId : 1;
      return Number(matchId) === demoId;
    });

  // Prevents duplicate concurrent AI calls for identical deliveries in-flight.
  const inFlightKeys = new Set();
  let activeRequests = 0;
  let rateLimitCooldownUntil = 0;

  async function persistFallback(matchId, ball, reason) {
    const fallbackText = buildFallbackCommentary(ball);
    // Fallback NEVER overwrites existing non-empty commentary (replaceFallback = false).
    const saved = await saveFn(matchId, ball.seq, fallbackText, {
      replaceFallback: false,
      fallbackText,
    });
    if (saved && typeof broadcastCommentaryFn === 'function') {
      broadcastCommentaryFn(matchId, ball.seq, fallbackText, false);
    }
    return { status: 'fallback', reason, commentary: fallbackText, saved: Boolean(saved) };
  }

  async function processBallCommentary(matchId, ball, meta = {}) {
    if (!ball || !Number.isInteger(ball.seq)) {
      return { status: 'skipped', reason: 'invalid_ball' };
    }

    const source = meta?.source || 'auto';
    const loopNum = meta?.loopNum ?? ball.loop_num ?? null;

    // Demo replay balls must NEVER call, schedule, queue, retry, or backfill Gemini.
    if (source === 'demo_replay') {
      return { status: 'skipped', reason: 'demo_replay_no_llm' };
    }

    const fallbackText = buildFallbackCommentary(ball);
    const currentText = typeof ball.ai_commentary === 'string' ? ball.ai_commentary.trim() : '';
    const hasRealAiCommentary = currentText.length > 0 && currentText !== fallbackText;

    // Never overwrite existing real AI commentary.
    if (hasRealAiCommentary) {
      return { status: 'skipped', reason: 'already_present', commentary: currentText };
    }

    const deliveryKey = buildDeliveryKey(ball);
    if (inFlightKeys.has(deliveryKey)) {
      return { status: 'skipped', reason: 'in_flight' };
    }

    inFlightKeys.add(deliveryKey);

    let llmStartedAt = null;
    try {
      // 1. Reuse existing non-fallback AI commentary when looping replay repeats a delivery.
      const existing = await findExistingFn(matchId, ball);
      const existingText =
        existing && typeof existing.ai_commentary === 'string'
          ? existing.ai_commentary.trim()
          : '';
      const existingIsAi = existingText.length > 0 && existingText !== fallbackText;

      if (existingIsAi) {
        await saveFn(matchId, ball.seq, existingText, {
          replaceFallback: true,
          fallbackText,
        });
        if (typeof broadcastCommentaryFn === 'function') {
          broadcastCommentaryFn(matchId, ball.seq, existingText, true);
        }
        return { status: 'reused', commentary: existingText };
      }

      // 2. Skip Gemini during 429 cooldown — do NOT repeatedly retry rate-limited requests.
      if (nowFn() < rateLimitCooldownUntil) {
        return await persistFallback(matchId, ball, 'rate_limit_cooldown');
      }

      // 3. Enforce bounded concurrency so we never launch unlimited Gemini requests.
      if (activeRequests >= maxConcurrent) {
        return await persistFallback(matchId, ball, 'concurrency_limit');
      }

      // 4. Generate new commentary from Gemini with strict timeout and structured LLM logging.
      activeRequests += 1;
      let rawText = null;
      llmStartedAt = nowFn();
      try {
        const prompt = buildCommentaryPrompt(ball);
        rawText = await withTimeout(generateFn(prompt, { model, timeoutMs }), timeoutMs);
      } finally {
        activeRequests = Math.max(0, activeRequests - 1);
      }

      const commentary = cleanCommentaryText(rawText);
      const durationMs = nowFn() - llmStartedAt;
      if (!commentary) {
        logLlmCall({
          purpose: 'commentary',
          outcome: 'empty',
          matchId,
          loopNum,
          seq: ball.seq,
          model,
          durationMs,
          logger,
        });
        return await persistFallback(matchId, ball, 'empty_or_unconfigured');
      }

      logLlmCall({
        purpose: 'commentary',
        outcome: 'success',
        matchId,
        loopNum,
        seq: ball.seq,
        model,
        durationMs,
        logger,
      });

      // 5. Save real AI commentary (allowed to replace an existing fallback, never another AI line).
      const saved = await saveFn(matchId, ball.seq, commentary, {
        replaceFallback: true,
        fallbackText,
      });
      if (saved && typeof broadcastCommentaryFn === 'function') {
        broadcastCommentaryFn(matchId, ball.seq, commentary, false);
      }

      return { status: 'generated', commentary, replacedFallback: currentText === fallbackText };
    } catch (err) {
      const rateLimited = isLlmRateLimitError(err);
      if (rateLimited && rateLimitCooldownMs > 0) {
        rateLimitCooldownUntil = nowFn() + rateLimitCooldownMs;
      }

      const code = err?.status || err?.code || '';
      const outcome = classifyLlmErrorOutcome(err);
      if (llmStartedAt !== null) {
        logLlmCall({
          purpose: 'commentary',
          outcome,
          matchId,
          loopNum,
          seq: ball.seq,
          model,
          durationMs: nowFn() - llmStartedAt,
          detail: err,
          logger,
        });
      } else {
        logger.error(
          `AI commentary failed for match #${matchId} seq #${ball.seq}` +
            `${rateLimited ? ' [rate_limit]' : code ? ` [${code}]` : ''}: ` +
            sanitizeLlmError(err)
        );
      }

      // Save deterministic fallback so every ball still has commentary.
      try {
        return await persistFallback(
          matchId,
          ball,
          rateLimited ? 'rate_limit' : code === 'AI_TIMEOUT' ? 'timeout' : 'api_error'
        );
      } catch (saveErr) {
        logger.error(
          `Fallback commentary save failed for match #${matchId} seq #${ball.seq}: ${sanitizeLlmError(saveErr)}`
        );
        return { status: 'failed', reason: rateLimited ? 'rate_limit' : 'api_error' };
      }
    } finally {
      inFlightKeys.delete(deliveryKey);
    }
  }

  function scheduleBallCommentary(matchId, ball, meta = {}) {
    if (meta?.source === 'demo_replay') {
      return;
    }
    // Detach asynchronously so ball persistence & WS broadcasting are never delayed.
    setImmediate(() => {
      processBallCommentary(matchId, ball, meta).catch((err) => {
        logger.error(
          `Unexpected AI commentary error for match #${matchId} seq #${ball?.seq}: ${sanitizeErrorMessage(err)}`
        );
      });
    });
  }

  async function backfillMissingCommentary({ matchId = null, limit = 100 } = {}) {
    const balls = await getMissingFn({ matchId, limit });
    const summary = {
      scanned: balls.length,
      generated: 0,
      reused: 0,
      fallback: 0,
      skipped: 0,
      failed: 0,
    };

    // Sequential backfill respects rate limits and concurrency cap safely.
    // Never call Gemini to backfill demo match balls — use deterministic fallback only.
    for (const ball of balls) {
      const result = isDemoMatchFn(ball.match_id)
        ? await persistFallback(ball.match_id, ball, 'demo_match_no_llm')
        : await processBallCommentary(ball.match_id, ball, { source: 'backfill' });
      if (result.status in summary) {
        summary[result.status] += 1;
      }
    }

    return summary;
  }

  function getStatus() {
    return {
      activeRequests,
      maxConcurrent,
      inFlightKeys: inFlightKeys.size,
      rateLimitedUntil: rateLimitCooldownUntil > nowFn() ? new Date(rateLimitCooldownUntil).toISOString() : null,
    };
  }

  return {
    processBallCommentary,
    scheduleBallCommentary,
    backfillMissingCommentary,
    getStatus,
  };
}
