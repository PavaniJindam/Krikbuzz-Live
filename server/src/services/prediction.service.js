import pool from '../db/pool.js';

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];
const BUCKET_INDEX = new Map(PREDICTION_BUCKETS.map((bucket, idx) => [bucket, idx]));

export function getBucketForRuns(runs) {
  const safeRuns = Number(runs);
  if (safeRuns <= 5) return '0-5';
  if (safeRuns <= 10) return '6-10';
  return '11+';
}

export function calculatePredictionPoints(predictedBucket, actualRuns) {
  const predictedIdx = BUCKET_INDEX.get(predictedBucket);
  if (predictedIdx === undefined) {
    return { actualBucket: getBucketForRuns(actualRuns), points: 0 };
  }
  const actualBucket = getBucketForRuns(actualRuns);
  const actualIdx = BUCKET_INDEX.get(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);

  if (distance === 0) {
    return { actualBucket, points: 10 };
  }
  if (distance === 1) {
    return { actualBucket, points: 3 };
  }
  return { actualBucket, points: 0 };
}

export function validatePredictionInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Prediction payload must be a JSON object.' };
  }

  const { innings, over, bucket } = body;

  if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
    return { error: 'innings must be an integer equal to 1 or 2.' };
  }

  if (!Number.isInteger(over) || over < 1) {
    return { error: 'over must be a positive integer.' };
  }

  if (typeof bucket !== 'string' || !BUCKET_INDEX.has(bucket)) {
    return { error: "bucket must be one of '0-5', '6-10', or '11+'." };
  }

  return {
    prediction: {
      innings,
      over,
      bucket,
    },
  };
}

/**
 * Determine whether predictions for (innings, over) are locked based strictly
 * on the server's persisted match state, legal_balls count, and latest delivery.
 */
export function getPredictionLockReason(match, lastBall, innings, over) {
  if (match.status === 'completed') {
    return 'Match is already completed; predictions are locked.';
  }

  if (innings < match.innings) {
    return `Innings ${innings} has already ended; predictions are locked.`;
  }

  if (innings === match.innings) {
    const completedOvers = Math.floor(match.legal_balls / 6);
    const ballsIntoCurrentOver = match.legal_balls % 6;

    if (over <= completedOvers) {
      return `Over ${over} of innings ${innings} is already completed.`;
    }

    if (over === completedOvers + 1 && ballsIntoCurrentOver > 0) {
      return `Over ${over} of innings ${innings} has already started.`;
    }

    // Also lock if the latest ball in the current cycle is an illegal delivery (wide/no-ball)
    // that already started this over before any legal ball was bowled.
    if (lastBall && lastBall.innings === innings && lastBall.over_num === over) {
      return `Over ${over} of innings ${innings} has already started.`;
    }
  }

  return null;
}

/**
 * Extract deliveries belonging to the latest match cycle (supports looping replay
 * where old deliveries stay in the table and innings resets from 2 back to 1).
 */
export function getCurrentCycleBalls(allBalls) {
  if (!Array.isArray(allBalls) || allBalls.length === 0) {
    return [];
  }

  let cycleStartIdx = 0;
  for (let i = 1; i < allBalls.length; i += 1) {
    if (allBalls[i - 1].innings === 2 && allBalls[i].innings === 1) {
      cycleStartIdx = i;
    }
  }

  return allBalls.slice(cycleStartIdx);
}

/**
 * Build a map of completed overs -> { runs, legalBalls, bucket } strictly from
 * persisted ball data and match innings/completion state.
 */
export function computeCompletedOversMap(match, allBalls) {
  const cycleBalls = getCurrentCycleBalls(allBalls);
  const overStats = new Map();

  for (const ball of cycleBalls) {
    const key = `${ball.innings}:${ball.over_num}`;
    let entry = overStats.get(key);
    if (!entry) {
      entry = { innings: ball.innings, overNum: ball.over_num, runs: 0, legalBalls: 0 };
      overStats.set(key, entry);
    }
    entry.runs += Number(ball.total_runs) || 0;
    if (ball.is_legal) {
      entry.legalBalls += 1;
    }
  }

  const completed = new Map();
  for (const [key, entry] of overStats.entries()) {
    const sixLegalBowled = entry.legalBalls >= 6;
    const innings1EndedEarly = entry.innings === 1 && match.innings === 2;
    const innings2EndedEarly = entry.innings === 2 && match.status === 'completed';

    if (sixLegalBowled || innings1EndedEarly || innings2EndedEarly) {
      completed.set(key, {
        innings: entry.innings,
        overNum: entry.overNum,
        runs: entry.runs,
        legalBalls: entry.legalBalls,
        bucket: getBucketForRuns(entry.runs),
      });
    }
  }

  return completed;
}

export function buildLeaderboardFromData(match, balls, predictionRows) {
  const completedOvers = computeCompletedOversMap(match, balls);
  const byUser = new Map();

  for (const row of predictionRows) {
    const userId = row.user_id;
    let entry = byUser.get(userId);
    if (!entry) {
      entry = {
        userId,
        name: row.user_name,
        totalPoints: 0,
        scoredPredictions: 0,
        pendingPredictions: 0,
        exactMatches: 0,
        adjacentMatches: 0,
        totalPredictions: 0,
      };
      byUser.set(userId, entry);
    }

    entry.totalPredictions += 1;
    const overKey = `${row.innings}:${row.over_num}`;
    const overResult = completedOvers.get(overKey);

    if (overResult) {
      const { points } = calculatePredictionPoints(row.bucket, overResult.runs);
      entry.scoredPredictions += 1;
      entry.totalPoints += points;
      if (points === 10) entry.exactMatches += 1;
      else if (points === 3) entry.adjacentMatches += 1;
    } else {
      entry.pendingPredictions += 1;
    }
  }

  const sorted = Array.from(byUser.values()).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.exactMatches !== a.exactMatches) return b.exactMatches - a.exactMatches;
    if (b.scoredPredictions !== a.scoredPredictions) return b.scoredPredictions - a.scoredPredictions;
    return a.name.localeCompare(b.name);
  });

  // Standard competition ranking (1, 1, 3 on ties).
  const leaderboard = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const rank = prev && prev.totalPoints === curr.totalPoints ? leaderboard[i - 1].rank : i + 1;
    leaderboard.push({ rank, ...curr });
  }

  return {
    matchId: match.id,
    completedOversCount: completedOvers.size,
    leaderboard,
  };
}

export async function createPrediction(matchId, userId, input, dbPool = pool) {
  const client = await dbPool.connect();

  try {
    await client.query('BEGIN');

    const matchResult = await client.query(
      `SELECT id, overs_limit, status, innings, legal_balls
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId]
    );

    if (matchResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return { status: 404, error: 'Match not found.' };
    }

    const match = matchResult.rows[0];
    if (input.over > match.overs_limit) {
      await client.query('ROLLBACK');
      return {
        status: 400,
        error: `over must be between 1 and ${match.overs_limit} for this match.`,
      };
    }

    const lastBallResult = await client.query(
      `SELECT innings, over_num, ball_in_over
       FROM balls
       WHERE match_id = $1
       ORDER BY seq DESC
       LIMIT 1`,
      [matchId]
    );
    const lastBall = lastBallResult.rows[0] || null;

    const lockReason = getPredictionLockReason(match, lastBall, input.innings, input.over);
    if (lockReason) {
      await client.query('ROLLBACK');
      return { status: 409, error: lockReason };
    }

    const insertResult = await client.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, user_id, innings, over_num AS over, bucket, points_awarded, status, created_at`,
      [matchId, userId, input.innings, input.over, input.bucket]
    );

    await client.query('COMMIT');
    return { status: 201, prediction: insertResult.rows[0] };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors after a failed connection/transaction.
    }
    if (err.code === '23505') {
      return {
        status: 409,
        error: `You have already submitted a prediction for innings ${input.innings}, over ${input.over}.`,
      };
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function getMatchLeaderboard(matchId, dbPool = pool) {
  const matchResult = await dbPool.query(
    `SELECT id, overs_limit, status, innings, legal_balls
     FROM matches
     WHERE id = $1
     LIMIT 1`,
    [matchId]
  );

  if (matchResult.rowCount === 0) {
    return null;
  }

  const [ballsResult, predictionsResult] = await Promise.all([
    dbPool.query(
      `SELECT seq, innings, over_num, total_runs, is_legal
       FROM balls
       WHERE match_id = $1
       ORDER BY seq ASC`,
      [matchId]
    ),
    dbPool.query(
      `SELECT p.user_id, u.name AS user_name, p.innings, p.over_num, p.bucket
       FROM predictions p
       INNER JOIN users u ON u.id = p.user_id
       WHERE p.match_id = $1
       ORDER BY p.id ASC`,
      [matchId]
    ),
  ]);

  return buildLeaderboardFromData(
    matchResult.rows[0],
    ballsResult.rows,
    predictionsResult.rows
  );
}
