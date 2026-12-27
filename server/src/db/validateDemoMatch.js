import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatOvers,
  calculateRunRate,
  validateDeliveryInput,
  computeNextMatchState,
} from '../services/cricket.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const datasetPath = path.resolve(__dirname, 'demo-match-t20.json');

const VALID_EXTRAS = new Set(['wide', 'no_ball', 'bye', 'leg_bye']);
const VALID_WICKETS = new Set(['bowled', 'caught', 'lbw', 'run_out', 'stumped', 'hit_wicket']);

function getBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function validateDataset() {
  const raw = fs.readFileSync(datasetPath, 'utf8');
  const dataset = JSON.parse(raw);

  assert.ok(dataset.match && typeof dataset.match === 'object', 'Missing match object');
  assert.ok(Array.isArray(dataset.balls) && dataset.balls.length > 0, 'Missing balls array');

  const { match, summary, balls } = dataset;

  // 1. Validate match schema rules
  assert.notEqual(match.team_a, match.team_b, 'team_a and team_b must differ');
  assert.ok(match.overs_limit > 0 && match.overs_limit <= 50, 'Invalid overs_limit');
  assert.equal(match.status, 'completed', 'Final demo match status must be completed');
  assert.equal(match.innings, 2, 'Completed 2-innings match must end in innings 2');
  assert.equal(match.last_seq, balls.length, 'match.last_seq must equal total deliveries');
  assert.ok(
    match.winner === match.team_a || match.winner === match.team_b || match.winner === 'Tie',
    'Invalid winner value'
  );

  // 2. Replay every ball through cricket.service.js & verify schema.sql CHECK constraints
  let simState = {
    team_a: match.team_a,
    team_b: match.team_b,
    overs_limit: match.overs_limit,
    status: 'upcoming',
    innings: 1,
    batting_team: match.team_a,
    bowling_team: match.team_b,
    runs: 0,
    wickets: 0,
    legal_balls: 0,
    first_innings_runs: null,
    first_innings_wickets: null,
    first_innings_legal_balls: null,
    target: null,
    winner: null,
  };

  let prevSeq = 0;
  const overCounts = new Map();
  const overRuns = new Map();
  const bowlerOvers = { 1: new Map(), 2: new Map() };
  const lastBowler = { 1: null, 2: null };
  const lastOverNum = { 1: 0, 2: 0 };
  const dismissedByInnings = { 1: new Set(), 2: new Set() };
  const extrasSeen = new Set();
  const wicketTypesSeen = new Set();
  let innings1Done = false;

  for (let i = 0; i < balls.length; i += 1) {
    const ball = balls[i];
    const label = `ball index ${i} (seq=${ball.seq})`;

    // Sequence number strictly increasing by 1
    assert.ok(Number.isInteger(ball.seq) && ball.seq > 0, `${label}: seq must be positive integer`);
    assert.equal(ball.seq, prevSeq + 1, `${label}: seq must increment strictly by 1`);
    prevSeq = ball.seq;

    // Validate against cricket.service.js delivery validator
    const { delivery, error } = validateDeliveryInput(ball);
    assert.equal(error, undefined, `${label}: validateDeliveryInput failed -> ${error}`);

    // Exact schema.sql ball checks
    assert.equal(ball.innings, simState.innings, `${label}: innings mismatch`);
    const expectedOver = Math.floor(simState.legal_balls / 6) + 1;
    assert.equal(ball.over_num, expectedOver, `${label}: expected over_num ${expectedOver}, got ${ball.over_num}`);

    const overKey = `${ball.innings}:${ball.over_num}`;
    const expectedBallInOver = (overCounts.get(overKey) || 0) + 1;
    assert.equal(
      ball.ball_in_over,
      expectedBallInOver,
      `${label}: expected ball_in_over ${expectedBallInOver}, got ${ball.ball_in_over}`
    );
    overCounts.set(overKey, expectedBallInOver);
    overRuns.set(overKey, (overRuns.get(overKey) || 0) + ball.total_runs);

    assert.equal(ball.total_runs, ball.runs_off_bat + ball.extras_runs, `${label}: total_runs mismatch`);
    assert.equal(ball.is_legal, delivery.is_legal, `${label}: is_legal mismatch`);

    if (ball.extras_type !== null) {
      assert.ok(VALID_EXTRAS.has(ball.extras_type), `${label}: invalid extras_type`);
      assert.ok(ball.extras_runs > 0, `${label}: extras_runs must be > 0`);
      extrasSeen.add(ball.extras_type);
      if (ball.extras_type !== 'no_ball') {
        assert.equal(ball.runs_off_bat, 0, `${label}: runs_off_bat must be 0 on ${ball.extras_type}`);
      }
    } else {
      assert.equal(ball.extras_runs, 0, `${label}: extras_runs must be 0 when extras_type is null`);
    }

    // Dismissed batter integrity & no zombie batters
    assert.ok(!dismissedByInnings[ball.innings].has(ball.batter), `${label}: dismissed batter ${ball.batter} faced again`);
    if (ball.is_wicket) {
      assert.ok(VALID_WICKETS.has(ball.wicket_type), `${label}: invalid wicket_type`);
      assert.ok(typeof ball.dismissed_batter === 'string' && ball.dismissed_batter.length > 0, `${label}: missing dismissed_batter`);
      assert.ok(!dismissedByInnings[ball.innings].has(ball.dismissed_batter), `${label}: duplicate dismissal of ${ball.dismissed_batter}`);
      dismissedByInnings[ball.innings].add(ball.dismissed_batter);
      wicketTypesSeen.add(ball.wicket_type);
    } else {
      assert.equal(ball.wicket_type, null, `${label}: wicket_type must be null`);
      assert.equal(ball.dismissed_batter, null, `${label}: dismissed_batter must be null`);
    }

    // Bowler rotation checks (no consecutive overs, max 4 overs per bowler)
    if (ball.over_num !== lastOverNum[ball.innings]) {
      assert.notEqual(
        ball.bowler,
        lastBowler[ball.innings],
        `${label}: bowler ${ball.bowler} cannot bowl consecutive overs`
      );
      lastBowler[ball.innings] = ball.bowler;
      lastOverNum[ball.innings] = ball.over_num;
      const count = (bowlerOvers[ball.innings].get(ball.bowler) || 0) + 1;
      assert.ok(count <= 4, `${label}: bowler ${ball.bowler} exceeded 4 overs in innings ${ball.innings}`);
      bowlerOvers[ball.innings].set(ball.bowler, count);
    } else {
      assert.equal(ball.bowler, lastBowler[ball.innings], `${label}: bowler changed mid-over`);
    }

    // Advance state with cricket.service.js
    const { state, error: stateError } = computeNextMatchState(simState, delivery);
    assert.equal(stateError, undefined, `${label}: computeNextMatchState failed -> ${stateError}`);
    if (simState.innings === 1 && state.innings === 2) {
      innings1Done = true;
    }
    simState = { ...simState, ...state };

    if (i < balls.length - 1) {
      assert.notEqual(simState.status, 'completed', `${label}: match completed before final ball in array`);
    }
  }

  // 3. Final state matches dataset.match exactly
  assert.equal(innings1Done, true, 'Dataset must complete innings 1 and enter innings 2');
  assert.equal(simState.status, match.status, 'Final status mismatch');
  assert.equal(simState.innings, match.innings, 'Final innings mismatch');
  assert.equal(simState.batting_team, match.batting_team, 'Final batting_team mismatch');
  assert.equal(simState.bowling_team, match.bowling_team, 'Final bowling_team mismatch');
  assert.equal(simState.runs, match.runs, 'Final runs mismatch');
  assert.equal(simState.wickets, match.wickets, 'Final wickets mismatch');
  assert.equal(simState.legal_balls, match.legal_balls, 'Final legal_balls mismatch');
  assert.equal(simState.first_innings_runs, match.first_innings_runs, 'first_innings_runs mismatch');
  assert.equal(simState.first_innings_wickets, match.first_innings_wickets, 'first_innings_wickets mismatch');
  assert.equal(simState.first_innings_legal_balls, match.first_innings_legal_balls, 'first_innings_legal_balls mismatch');
  assert.equal(simState.target, match.target, 'target mismatch');
  assert.equal(simState.target, match.first_innings_runs + 1, 'target must equal first_innings_runs + 1');
  assert.equal(simState.winner, match.winner, 'winner mismatch');

  // 4. Verify summary block independently
  if (summary && Array.isArray(summary.innings_summaries)) {
    assert.equal(summary.total_deliveries, balls.length, 'summary.total_deliveries mismatch');
    for (const s of summary.innings_summaries) {
      const innBalls = balls.filter((b) => b.innings === s.innings);
      const runs = innBalls.reduce((sum, b) => sum + b.total_runs, 0);
      const wickets = innBalls.filter((b) => b.is_wicket).length;
      const legalBalls = innBalls.filter((b) => b.is_legal).length;
      assert.equal(s.runs, runs, `summary inn ${s.innings} runs mismatch`);
      assert.equal(s.wickets, wickets, `summary inn ${s.innings} wickets mismatch`);
      assert.equal(s.legal_balls, legalBalls, `summary inn ${s.innings} legal_balls mismatch`);
      assert.equal(s.overs, formatOvers(legalBalls), `summary inn ${s.innings} overs mismatch`);
      assert.equal(s.run_rate, calculateRunRate(runs, legalBalls), `summary inn ${s.innings} run_rate mismatch`);
      assert.equal(s.total_deliveries, innBalls.length, `summary inn ${s.innings} total_deliveries mismatch`);
    }
  }

  // Print clean validation report
  const inn1 = summary.innings_summaries[0];
  const inn2 = summary.innings_summaries[1];
  console.log('DEMO MATCH VALIDATION PASSED');
  console.log(`Match: ${match.title}`);
  console.log(`Innings 1 (${inn1.batting_team}): ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov, RR ${inn1.run_rate}, ${inn1.total_deliveries} deliveries, extras ${inn1.extras.total})`);
  console.log(`Innings 2 (${inn2.batting_team}): ${inn2.runs}/${inn2.wickets} (${inn2.overs} ov, RR ${inn2.run_rate}, ${inn2.total_deliveries} deliveries, extras ${inn2.extras.total})`);
  console.log(`Target: ${match.target} | Result: ${summary.result_text}`);
  console.log(`Total deliveries (last_seq): ${match.last_seq}`);
  console.log(`Extras types covered: ${Array.from(extrasSeen).sort().join(', ')}`);
  console.log(`Wicket types covered: ${Array.from(wicketTypesSeen).sort().join(', ')}`);

  // Verify prediction bucket distribution across completed overs
  const buckets = { '0-5': 0, '6-10': 0, '11+': 0 };
  for (const [, r] of overRuns.entries()) {
    buckets[getBucket(r)] += 1;
  }
  console.log(`Over run buckets across match: 0-5=${buckets['0-5']}, 6-10=${buckets['6-10']}, 11+=${buckets['11+']}`);
}

validateDataset();
