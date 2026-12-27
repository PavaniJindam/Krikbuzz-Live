import pool from '../db/pool.js';

const VALID_EXTRAS_TYPES = new Set(['wide', 'no_ball', 'bye', 'leg_bye']);
const VALID_WICKET_TYPES = new Set([
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'hit_wicket',
]);

export function parseMatchId(value) {
  if (typeof value !== 'string') {
    return null;
  }
  if (value.trim().toLowerCase() === 'demo') {
    const envDemoId = Number(process.env.DEMO_MATCH_ID);
    return Number.isSafeInteger(envDemoId) && envDemoId > 0 ? envDemoId : 1;
  }
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInOver = safeBalls % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function calculateRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateRequiredRunRate(match) {
  if (
    match.innings !== 2 ||
    match.target === null ||
    match.target === undefined ||
    match.status === 'completed'
  ) {
    return null;
  }

  const runsNeeded = Math.max(0, match.target - match.runs);
  if (runsNeeded === 0) {
    return 0;
  }

  const ballsRemaining = match.overs_limit * 6 - match.legal_balls;
  if (ballsRemaining <= 0) {
    return null;
  }

  return Number(((runsNeeded * 6) / ballsRemaining).toFixed(2));
}

export function formatMatch(row) {
  const overs = formatOvers(row.legal_balls);
  const runRate = calculateRunRate(row.runs, row.legal_balls);
  const requiredRunRate = calculateRequiredRunRate(row);

  return {
    ...row,
    overs,
    run_rate: runRate,
    required_run_rate: requiredRunRate,
    first_innings_overs:
      row.first_innings_legal_balls !== null && row.first_innings_legal_balls !== undefined
        ? formatOvers(row.first_innings_legal_balls)
        : null,
  };
}

export function validateDeliveryInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Delivery payload must be a JSON object.' };
  }

  const rawBatter = body.batter;
  const rawBowler = body.bowler;
  const batter = typeof rawBatter === 'string' ? rawBatter.trim() : '';
  const bowler = typeof rawBowler === 'string' ? rawBowler.trim() : '';

  if (!batter || batter.length > 100) {
    return { error: 'batter is required and must be between 1 and 100 characters.' };
  }
  if (!bowler || bowler.length > 100) {
    return { error: 'bowler is required and must be between 1 and 100 characters.' };
  }

  const rawRunsOffBat = body.runsOffBat ?? body.runs_off_bat ?? 0;
  if (!Number.isInteger(rawRunsOffBat) || rawRunsOffBat < 0 || rawRunsOffBat > 6) {
    return { error: 'runsOffBat must be an integer between 0 and 6.' };
  }

  const rawExtrasType = body.extrasType ?? body.extras_type ?? null;
  let extrasType = null;
  if (rawExtrasType !== null && rawExtrasType !== undefined && rawExtrasType !== '') {
    if (typeof rawExtrasType !== 'string' || !VALID_EXTRAS_TYPES.has(rawExtrasType)) {
      return {
        error: "extrasType must be one of 'wide', 'no_ball', 'bye', 'leg_bye', or null.",
      };
    }
    extrasType = rawExtrasType;
  }

  const rawExtrasRuns = body.extrasRuns ?? body.extras_runs ?? 0;
  if (!Number.isInteger(rawExtrasRuns) || rawExtrasRuns < 0 || rawExtrasRuns > 7) {
    return { error: 'extrasRuns must be an integer between 0 and 7.' };
  }

  if (extrasType === null && rawExtrasRuns !== 0) {
    return { error: 'extrasRuns must be 0 when extrasType is null.' };
  }
  if (extrasType !== null && rawExtrasRuns <= 0) {
    return { error: 'extrasRuns must be at least 1 when extrasType is provided.' };
  }
  if (extrasType !== null && extrasType !== 'no_ball' && rawRunsOffBat !== 0) {
    return { error: `runsOffBat must be 0 on a '${extrasType}' delivery.` };
  }

  const rawIsWicket = body.isWicket ?? body.is_wicket ?? false;
  if (typeof rawIsWicket !== 'boolean') {
    return { error: 'isWicket must be a boolean.' };
  }

  const rawWicketType = body.wicketType ?? body.wicket_type ?? null;
  const rawDismissedBatter = body.dismissedBatter ?? body.dismissed_batter ?? null;

  let wicketType = null;
  let dismissedBatter = null;

  if (rawIsWicket) {
    if (typeof rawWicketType !== 'string' || !VALID_WICKET_TYPES.has(rawWicketType)) {
      return {
        error:
          "wicketType is required when isWicket is true and must be one of 'bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket'.",
      };
    }
    wicketType = rawWicketType;

    if (rawDismissedBatter !== null && rawDismissedBatter !== undefined && rawDismissedBatter !== '') {
      if (
        typeof rawDismissedBatter !== 'string' ||
        rawDismissedBatter.trim().length === 0 ||
        rawDismissedBatter.trim().length > 100
      ) {
        return { error: 'dismissedBatter must be a non-empty string up to 100 characters.' };
      }
      dismissedBatter = rawDismissedBatter.trim();
    } else {
      dismissedBatter = batter;
    }
  } else {
    if (rawWicketType !== null && rawWicketType !== undefined && rawWicketType !== '') {
      return { error: 'wicketType must be null when isWicket is false.' };
    }
    if (
      rawDismissedBatter !== null &&
      rawDismissedBatter !== undefined &&
      rawDismissedBatter !== ''
    ) {
      return { error: 'dismissedBatter must be null when isWicket is false.' };
    }
  }

  // Wides and no-balls do NOT count as legal deliveries in cricket.
  const isLegal = extrasType !== 'wide' && extrasType !== 'no_ball';
  const totalRuns = rawRunsOffBat + rawExtrasRuns;

  return {
    delivery: {
      batter,
      bowler,
      runs_off_bat: rawRunsOffBat,
      extras_type: extrasType,
      extras_runs: rawExtrasRuns,
      total_runs: totalRuns,
      is_legal: isLegal,
      is_wicket: rawIsWicket,
      wicket_type: wicketType,
      dismissed_batter: dismissedBatter,
    },
  };
}

export function computeNextMatchState(match, delivery) {
  const maxLegalBalls = match.overs_limit * 6;
  const nextRuns = match.runs + delivery.total_runs;
  const nextWickets = match.wickets + (delivery.is_wicket ? 1 : 0);
  const nextLegalBalls = match.legal_balls + (delivery.is_legal ? 1 : 0);

  if (nextWickets > 10) {
    return { error: 'Cannot record wicket: innings already has 10 wickets.' };
  }
  if (nextLegalBalls > maxLegalBalls) {
    return { error: 'Cannot record delivery: innings overs limit has been reached.' };
  }

  const allOut = nextWickets >= 10;
  const oversFinished = nextLegalBalls >= maxLegalBalls;

  const state = {
    status: 'live',
    innings: match.innings,
    batting_team: match.batting_team,
    bowling_team: match.bowling_team,
    runs: nextRuns,
    wickets: nextWickets,
    legal_balls: nextLegalBalls,
    first_innings_runs: match.first_innings_runs,
    first_innings_wickets: match.first_innings_wickets,
    first_innings_legal_balls: match.first_innings_legal_balls,
    target: match.target,
    winner: match.winner,
    inningsCompleted: false,
    overCompleted: delivery.is_legal && nextLegalBalls % 6 === 0,
  };

  if (match.innings === 1 && (allOut || oversFinished)) {
    state.inningsCompleted = true;
    state.first_innings_runs = nextRuns;
    state.first_innings_wickets = nextWickets;
    state.first_innings_legal_balls = nextLegalBalls;
    state.target = nextRuns + 1;
    state.innings = 2;
    state.batting_team = match.bowling_team;
    state.bowling_team = match.batting_team;
    state.runs = 0;
    state.wickets = 0;
    state.legal_balls = 0;
  } else if (match.innings === 2) {
    const targetReached = match.target !== null && nextRuns >= match.target;
    if (targetReached) {
      state.inningsCompleted = true;
      state.status = 'completed';
      state.winner = match.batting_team;
    } else if (allOut || oversFinished) {
      state.inningsCompleted = true;
      state.status = 'completed';
      if (match.target !== null && nextRuns === match.target - 1) {
        state.winner = 'Tie';
      } else {
        state.winner = match.bowling_team;
      }
    }
  }

  return { state };
}

export async function listMatches() {
  const result = await pool.query(
    `SELECT *
     FROM matches
     ORDER BY id ASC`
  );
  return result.rows.map(formatMatch);
}

export async function getMatchById(matchId) {
  const result = await pool.query(
    `SELECT *
     FROM matches
     WHERE id = $1
     LIMIT 1`,
    [matchId]
  );
  if (result.rowCount === 0) {
    return null;
  }
  return formatMatch(result.rows[0]);
}

export async function getBallsSince(matchId, sinceSeq) {
  const matchResult = await pool.query(
    `SELECT id, last_seq
     FROM matches
     WHERE id = $1
     LIMIT 1`,
    [matchId]
  );
  if (matchResult.rowCount === 0) {
    return null;
  }

  const ballsResult = await pool.query(
    `SELECT *
     FROM balls
     WHERE match_id = $1
       AND seq > $2
     ORDER BY seq ASC`,
    [matchId, sinceSeq]
  );

  return {
    matchId: matchResult.rows[0].id,
    since: sinceSeq,
    lastSeq: matchResult.rows[0].last_seq,
    balls: ballsResult.rows,
  };
}

export async function findExistingCommentaryByDelivery(matchId, ball, dbPool = pool) {
  const result = await dbPool.query(
    `SELECT seq, ai_commentary
     FROM balls
     WHERE match_id = $1
       AND innings = $2
       AND over_num = $3
       AND ball_in_over = $4
       AND batter = $5
       AND bowler = $6
       AND runs_off_bat = $7
       AND extras_type IS NOT DISTINCT FROM $8
       AND extras_runs = $9
       AND total_runs = $10
       AND is_legal = $11
       AND is_wicket = $12
       AND wicket_type IS NOT DISTINCT FROM $13
       AND dismissed_batter IS NOT DISTINCT FROM $14
       AND ai_commentary IS NOT NULL
       AND char_length(trim(ai_commentary)) > 0
     ORDER BY seq ASC
     LIMIT 1`,
    [
      matchId,
      ball.innings,
      ball.over_num,
      ball.ball_in_over,
      ball.batter,
      ball.bowler,
      ball.runs_off_bat,
      ball.extras_type ?? null,
      ball.extras_runs ?? 0,
      ball.total_runs,
      ball.is_legal,
      ball.is_wicket,
      ball.wicket_type ?? null,
      ball.dismissed_batter ?? null,
    ]
  );

  return result.rowCount > 0 ? result.rows[0] : null;
}

export async function saveBallCommentary(
  matchId,
  seq,
  commentary,
  options = {},
  dbPool = pool
) {
  const replaceFallback = Boolean(options?.replaceFallback);
  const fallbackText = typeof options?.fallbackText === 'string' ? options.fallbackText : null;

  if (replaceFallback && fallbackText) {
    const result = await dbPool.query(
      `UPDATE balls
       SET ai_commentary = $3
       WHERE match_id = $1
         AND seq = $2
         AND (
           ai_commentary IS NULL
           OR char_length(trim(ai_commentary)) = 0
           OR ai_commentary = $4
         )
       RETURNING id, seq, ai_commentary`,
      [matchId, seq, commentary, fallbackText]
    );
    return result.rowCount > 0 ? result.rows[0] : null;
  }

  // Fallback or standard insert: never overwrite existing non-empty commentary.
  const result = await dbPool.query(
    `UPDATE balls
     SET ai_commentary = $3
     WHERE match_id = $1
       AND seq = $2
       AND (ai_commentary IS NULL OR char_length(trim(ai_commentary)) = 0)
     RETURNING id, seq, ai_commentary`,
    [matchId, seq, commentary]
  );

  return result.rowCount > 0 ? result.rows[0] : null;
}

export async function getBallsMissingCommentary({ matchId = null, limit = 100 } = {}, dbPool = pool) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));

  if (matchId !== null && matchId !== undefined) {
    const result = await dbPool.query(
      `SELECT *
       FROM balls
       WHERE match_id = $1
         AND (ai_commentary IS NULL OR char_length(trim(ai_commentary)) = 0)
       ORDER BY seq ASC
       LIMIT $2`,
      [matchId, safeLimit]
    );
    return result.rows;
  }

  const result = await dbPool.query(
    `SELECT *
     FROM balls
     WHERE ai_commentary IS NULL OR char_length(trim(ai_commentary)) = 0
     ORDER BY match_id ASC, seq ASC
     LIMIT $1`,
    [safeLimit]
  );
  return result.rows;
}

export async function resetMatchForNextCycle(matchId, dbPool = pool) {
  const client = await dbPool.connect();

  try {
    await client.query('BEGIN');

    const matchResult = await client.query(
      `SELECT id
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId]
    );

    if (matchResult.rowCount === 0) {
      await client.query('ROLLBACK');
      return { status: 404, error: 'Match not found.' };
    }

    // Reset ONLY innings and scoring state so a fresh cycle can start.
    // Never reset last_seq and never delete historical rows in balls.
    const updatedResult = await client.query(
      `UPDATE matches
       SET status = 'live',
           innings = 1,
           batting_team = team_a,
           bowling_team = team_b,
           runs = 0,
           wickets = 0,
           legal_balls = 0,
           first_innings_runs = NULL,
           first_innings_wickets = NULL,
           first_innings_legal_balls = NULL,
           target = NULL,
           winner = NULL,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [matchId]
    );

    await client.query('COMMIT');

    return {
      status: 200,
      match: formatMatch(updatedResult.rows[0]),
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors after a failed connection/transaction.
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function getMatchReplayBalls(matchId, dbPool = pool) {
  const result = await dbPool.query(
    `SELECT seq, innings, over_num, ball_in_over, batter, bowler, runs_off_bat,
            extras_type, extras_runs, total_runs, is_legal, is_wicket, wicket_type,
            dismissed_batter
     FROM balls
     WHERE match_id = $1
     ORDER BY seq ASC`,
    [matchId]
  );
  return result.rows;
}

export async function simulateDelivery(matchId, delivery, dbPool = pool, options = {}) {
  const client = await dbPool.connect();
  const initialCommentary =
    typeof options?.aiCommentary === 'string' && options.aiCommentary.trim().length > 0
      ? options.aiCommentary.trim()
      : null;

  try {
    await client.query('BEGIN');

    // Lock the match row so concurrent simulate requests cannot reuse the same seq.
    const matchResult = await client.query(
      `SELECT *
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
    if (match.status === 'completed') {
      await client.query('ROLLBACK');
      return { status: 409, error: 'Cannot simulate delivery: match is already completed.' };
    }

    const currentInnings = match.innings;
    const overNum = Math.floor(match.legal_balls / 6) + 1;

    // Derive ball_in_over from the immediately preceding delivery so looped cycles
    // restart at 1 without deleting old ball history or modifying the schema.
    const lastBallResult = await client.query(
      `SELECT innings, over_num, ball_in_over
       FROM balls
       WHERE match_id = $1
       ORDER BY seq DESC
       LIMIT 1`,
      [matchId]
    );
    const lastBall = lastBallResult.rows[0];
    const ballInOver =
      lastBall && lastBall.innings === currentInnings && lastBall.over_num === overNum
        ? lastBall.ball_in_over + 1
        : 1;
    const nextSeq = match.last_seq + 1;

    const { state, error: stateError } = computeNextMatchState(match, delivery);
    if (stateError) {
      await client.query('ROLLBACK');
      return { status: 409, error: stateError };
    }

    const ballResult = await client.query(
      `INSERT INTO balls (
        match_id,
        seq,
        innings,
        over_num,
        ball_in_over,
        batter,
        bowler,
        runs_off_bat,
        extras_type,
        extras_runs,
        total_runs,
        is_legal,
        is_wicket,
        wicket_type,
        dismissed_batter,
        ai_commentary
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        matchId,
        nextSeq,
        currentInnings,
        overNum,
        ballInOver,
        delivery.batter,
        delivery.bowler,
        delivery.runs_off_bat,
        delivery.extras_type,
        delivery.extras_runs,
        delivery.total_runs,
        delivery.is_legal,
        delivery.is_wicket,
        delivery.wicket_type,
        delivery.dismissed_batter,
        initialCommentary,
      ]
    );

    const updatedMatchResult = await client.query(
      `UPDATE matches
       SET status = $2,
           innings = $3,
           batting_team = $4,
           bowling_team = $5,
           runs = $6,
           wickets = $7,
           legal_balls = $8,
           first_innings_runs = $9,
           first_innings_wickets = $10,
           first_innings_legal_balls = $11,
           target = $12,
           last_seq = $13,
           winner = $14,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        matchId,
        state.status,
        state.innings,
        state.batting_team,
        state.bowling_team,
        state.runs,
        state.wickets,
        state.legal_balls,
        state.first_innings_runs,
        state.first_innings_wickets,
        state.first_innings_legal_balls,
        state.target,
        nextSeq,
        state.winner,
      ]
    );

    await client.query('COMMIT');

    return {
      status: 201,
      ball: ballResult.rows[0],
      match: formatMatch(updatedMatchResult.rows[0]),
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors after a failed connection/transaction.
    }
    throw err;
  } finally {
    client.release();
  }
}
