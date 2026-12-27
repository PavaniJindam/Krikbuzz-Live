import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getMatchById,
  validateDeliveryInput,
  simulateDelivery,
  resetMatchForNextCycle,
} from './cricket.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATASET_PATH = path.resolve(__dirname, '../db/demo-match-t20.json');

const DEFAULT_INTERVAL_MS = 2000;
const MIN_INTERVAL_MS = 50;
const MAX_INTERVAL_MS = 3000;

let cachedDatasetBalls = null;

function loadDefaultDatasetBalls() {
  if (cachedDatasetBalls) {
    return cachedDatasetBalls;
  }
  const raw = fs.readFileSync(DEFAULT_DATASET_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.balls) || parsed.balls.length === 0) {
    throw new Error('Demo match dataset is missing a valid balls array.');
  }
  cachedDatasetBalls = [...parsed.balls].sort((a, b) => a.seq - b.seq);
  return cachedDatasetBalls;
}

export function resolveIntervalMs(rawInterval) {
  if (rawInterval === undefined || rawInterval === null || rawInterval === '') {
    const envVal = Number(process.env.REPLAY_INTERVAL_MS);
    if (Number.isInteger(envVal) && envVal >= MIN_INTERVAL_MS && envVal <= MAX_INTERVAL_MS) {
      return { intervalMs: envVal };
    }
    return { intervalMs: DEFAULT_INTERVAL_MS };
  }

  if (
    typeof rawInterval !== 'number' ||
    !Number.isInteger(rawInterval) ||
    rawInterval < MIN_INTERVAL_MS ||
    rawInterval > MAX_INTERVAL_MS
  ) {
    return {
      error: `intervalMs must be an integer between ${MIN_INTERVAL_MS} and ${MAX_INTERVAL_MS}.`,
    };
  }

  return { intervalMs: rawInterval };
}

function serializeJob(job) {
  return {
    matchId: job.matchId,
    status: job.status,
    intervalMs: job.intervalMs,
    loop: true,
    cycle: job.cycle,
    nextIndex: job.nextIndex,
    totalDeliveries: job.totalDeliveries,
    processedCount: job.processedCount,
    lastSeq: job.lastSeq,
    lastError: job.lastError,
    startedAt: job.startedAt,
    updatedAt: job.updatedAt,
  };
}

export function createReplayManager(options = {}) {
  const getMatchByIdFn = options.getMatchByIdFn || getMatchById;
  const simulateDeliveryFn = options.simulateDeliveryFn || simulateDelivery;
  const resetMatchForNextCycleFn = options.resetMatchForNextCycleFn || resetMatchForNextCycle;
  const broadcastBallFn = options.broadcastBallFn || null;
  const onBallCommittedFn = options.onBallCommittedFn || null;
  const getDatasetBallsFn = options.getDatasetBallsFn || loadDefaultDatasetBalls;

  // Map<matchId, job>
  const jobs = new Map();

  function clearJobTimer(job) {
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }
  }

  function scheduleNextTick(job, delayMs = job.intervalMs) {
    clearJobTimer(job);
    if (job.status !== 'running') {
      return;
    }
    job.timer = setTimeout(() => {
      job.timer = null;
      runTick(job);
    }, delayMs);
  }

  async function beginNextCycle(job) {
    const resetResult = await resetMatchForNextCycleFn(job.matchId);
    if (resetResult.error) {
      job.status = 'error';
      job.lastError = resetResult.error;
      job.updatedAt = new Date().toISOString();
      clearJobTimer(job);
      return false;
    }

    job.nextIndex = 0;
    job.cycle += 1;
    job.lastSeq = resetResult.match?.last_seq ?? job.lastSeq;
    job.lastError = null;
    job.updatedAt = new Date().toISOString();
    return true;
  }

  async function runTick(job) {
    if (job.status !== 'running' || job.inFlight) {
      return;
    }

    if (job.nextIndex >= job.balls.length) {
      job.inFlight = true;
      try {
        const restarted = await beginNextCycle(job);
        if (restarted && job.status === 'running') {
          scheduleNextTick(job, job.intervalMs);
        }
      } catch (err) {
        job.status = 'error';
        job.lastError = err.message;
        job.updatedAt = new Date().toISOString();
        clearJobTimer(job);
        console.error(`Replay cycle reset error for match #${job.matchId}:`, err.message);
      } finally {
        job.inFlight = false;
      }
      return;
    }

    job.inFlight = true;
    const rawDelivery = job.balls[job.nextIndex];

    try {
      const { delivery, error: validationError } = validateDeliveryInput(rawDelivery);
      if (validationError) {
        job.status = 'error';
        job.lastError = `Dataset delivery seq=${rawDelivery.seq} invalid: ${validationError}`;
        job.updatedAt = new Date().toISOString();
        return;
      }

      const result = await simulateDeliveryFn(job.matchId, delivery);

      if (result.error) {
        if (result.status === 409) {
          // Match completed externally or reached limit — reset scoring state and loop cleanly.
          const restarted = await beginNextCycle(job);
          if (restarted && job.status === 'running') {
            scheduleNextTick(job, job.intervalMs);
          }
          return;
        }
        job.status = 'error';
        job.lastError = result.error;
        job.updatedAt = new Date().toISOString();
        clearJobTimer(job);
        return;
      }

      job.nextIndex += 1;
      job.processedCount += 1;
      job.lastSeq = result.ball.seq;
      job.updatedAt = new Date().toISOString();

      if (typeof broadcastBallFn === 'function') {
        broadcastBallFn(job.matchId, result.ball, result.match);
      }

      if (typeof onBallCommittedFn === 'function') {
        try {
          onBallCommittedFn(job.matchId, result.ball);
        } catch (hookErr) {
          console.error(`Replay hook error for match #${job.matchId}:`, hookErr.message);
        }
      }

      if (result.match.status === 'completed' || job.nextIndex >= job.balls.length) {
        await beginNextCycle(job);
      }

      // Only schedule next delivery if still running (handles pause called mid-commit).
      if (job.status === 'running') {
        scheduleNextTick(job, job.intervalMs);
      }
    } catch (err) {
      job.status = 'error';
      job.lastError = err.message;
      job.updatedAt = new Date().toISOString();
      clearJobTimer(job);
      console.error(`Replay error for match #${job.matchId}:`, err.message);
    } finally {
      job.inFlight = false;
    }
  }

  async function startReplay(matchId, rawInterval) {
    const existing = jobs.get(matchId);
    if (existing && (existing.status === 'running' || existing.status === 'paused')) {
      return {
        status: 409,
        error: `Replay job is already ${existing.status} for match #${matchId}. Use pause or resume instead.`,
      };
    }

    const { intervalMs, error: intervalError } = resolveIntervalMs(rawInterval);
    if (intervalError) {
      return { status: 400, error: intervalError };
    }

    let match = await getMatchByIdFn(matchId);
    if (!match) {
      return { status: 404, error: 'Match not found.' };
    }

    const balls = getDatasetBallsFn();
    let startIndex = 0;

    if (match.status === 'completed') {
      const resetResult = await resetMatchForNextCycleFn(matchId);
      if (resetResult.error) {
        return { status: resetResult.status, error: resetResult.error };
      }
      match = resetResult.match;
      startIndex = 0;
    } else {
      startIndex = match.last_seq % balls.length;
    }

    const cycle = Math.floor(match.last_seq / balls.length) + 1;
    const now = new Date().toISOString();
    const job = {
      matchId,
      status: 'running',
      intervalMs,
      balls,
      cycle,
      totalDeliveries: balls.length,
      nextIndex: startIndex,
      processedCount: 0,
      lastSeq: match.last_seq,
      lastError: null,
      inFlight: false,
      timer: null,
      startedAt: now,
      updatedAt: now,
    };

    jobs.set(matchId, job);
    // Process first delivery promptly on the next tick, then wait intervalMs between deliveries.
    scheduleNextTick(job, 0);

    return {
      status: 200,
      replay: serializeJob(job),
    };
  }

  function pauseReplay(matchId) {
    const job = jobs.get(matchId);
    if (!job) {
      return { status: 404, error: `No replay job found for match #${matchId}.` };
    }
    if (job.status !== 'running') {
      return {
        status: 409,
        error: `Cannot pause replay: current status is '${job.status}'.`,
      };
    }

    job.status = 'paused';
    job.updatedAt = new Date().toISOString();
    clearJobTimer(job);

    return {
      status: 200,
      replay: serializeJob(job),
    };
  }

  function resumeReplay(matchId, rawInterval) {
    const job = jobs.get(matchId);
    if (!job) {
      return { status: 404, error: `No replay job found for match #${matchId}.` };
    }
    if (job.status !== 'paused') {
      return {
        status: 409,
        error: `Cannot resume replay: current status is '${job.status}'.`,
      };
    }

    if (rawInterval !== undefined && rawInterval !== null && rawInterval !== '') {
      const { intervalMs, error: intervalError } = resolveIntervalMs(rawInterval);
      if (intervalError) {
        return { status: 400, error: intervalError };
      }
      job.intervalMs = intervalMs;
    }

    job.status = 'running';
    job.updatedAt = new Date().toISOString();
    scheduleNextTick(job, 0);

    return {
      status: 200,
      replay: serializeJob(job),
    };
  }

  function getReplayStatus(matchId) {
    const job = jobs.get(matchId);
    if (!job) {
      return null;
    }
    return serializeJob(job);
  }

  function stopAll() {
    for (const job of jobs.values()) {
      clearJobTimer(job);
      if (job.status === 'running' || job.status === 'paused') {
        job.status = 'stopped';
        job.updatedAt = new Date().toISOString();
      }
    }
  }

  return {
    startReplay,
    pauseReplay,
    resumeReplay,
    getReplayStatus,
    stopAll,
  };
}

export function isAutoStartDemoEnabled(rawValue = process.env.AUTO_START_DEMO) {
  return String(rawValue || '').trim().toLowerCase() === 'true';
}

export function resolveDemoMatchId(rawValue = process.env.DEMO_MATCH_ID) {
  const parsed = Number(rawValue);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

export async function maybeAutoStartDemo({
  replayManager,
  dbPool,
  env = process.env,
  logger = console,
  intervalMs = DEFAULT_INTERVAL_MS,
} = {}) {
  if (!isAutoStartDemoEnabled(env.AUTO_START_DEMO)) {
    logger.log('Demo auto-start disabled (set AUTO_START_DEMO=true to enable).');
    return { started: false, reason: 'disabled' };
  }

  const demoMatchId = resolveDemoMatchId(env.DEMO_MATCH_ID);

  const existing = replayManager.getReplayStatus(demoMatchId);
  if (existing && (existing.status === 'running' || existing.status === 'paused')) {
    logger.log(
      `Demo auto-start skipped: replay job for match #${demoMatchId} is already ${existing.status}.`
    );
    return {
      started: false,
      reason: 'already_active',
      matchId: demoMatchId,
      status: existing.status,
    };
  }

  try {
    await dbPool.query('SELECT 1');
  } catch (err) {
    logger.error(
      `Demo auto-start failed: database not ready for match #${demoMatchId}: ${err.message}`
    );
    return { started: false, reason: 'db_not_ready', matchId: demoMatchId };
  }

  try {
    const result = await replayManager.startReplay(demoMatchId, intervalMs);
    if (result.error) {
      if (result.status === 409) {
        logger.log(`Demo auto-start skipped: ${result.error}`);
        return { started: false, reason: 'duplicate', matchId: demoMatchId };
      }
      logger.error(`Demo auto-start failed for match #${demoMatchId}: ${result.error}`);
      return {
        started: false,
        reason: 'start_failed',
        matchId: demoMatchId,
        error: result.error,
      };
    }

    logger.log(
      `Demo auto-start enabled: replay started for match #${demoMatchId} (interval=${result.replay.intervalMs}ms, loop=${result.replay.loop}).`
    );
    return { started: true, matchId: demoMatchId, replay: result.replay };
  } catch (err) {
    logger.error(`Demo auto-start failed for match #${demoMatchId}: ${err.message}`);
    return { started: false, reason: 'start_error', matchId: demoMatchId };
  }
}
