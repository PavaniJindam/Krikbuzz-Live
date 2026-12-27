import { formatMatch, formatOvers, calculateRunRate } from './cricket.service.js';
import { getCurrentCycleBalls } from './prediction.service.js';

function roundTo(value, decimals = 2) {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(decimals));
}

function getInningsTeams(match, inningsNum) {
  if (match.innings === inningsNum) {
    return {
      batting_team: match.batting_team,
      bowling_team: match.bowling_team,
    };
  }
  return {
    batting_team: match.bowling_team,
    bowling_team: match.batting_team,
  };
}

function buildResultText(match) {
  if (match.status !== 'completed' || !match.winner) {
    return null;
  }
  if (match.winner === 'Tie') {
    return 'Match tied';
  }
  if (match.innings === 2 && match.winner === match.batting_team) {
    const wicketsLeft = Math.max(0, 10 - Number(match.wickets || 0));
    const ballsLeft = Math.max(0, Number(match.overs_limit || 20) * 6 - Number(match.legal_balls || 0));
    return `${match.winner} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'} (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} remaining)`;
  }
  if (match.target !== null && match.target !== undefined) {
    const runMargin = Math.max(0, Number(match.target) - 1 - Number(match.runs || 0));
    return `${match.winner} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
  }
  return `${match.winner} won`;
}

function formatDelivery(ball) {
  return {
    seq: ball.seq,
    innings: ball.innings,
    over_num: ball.over_num,
    ball_in_over: ball.ball_in_over,
    over: `${Math.max(0, Number(ball.over_num) - 1)}.${ball.ball_in_over}`,
    batter: ball.batter,
    bowler: ball.bowler,
    runs_off_bat: Number(ball.runs_off_bat) || 0,
    extras_type: ball.extras_type ?? null,
    extras_runs: Number(ball.extras_runs) || 0,
    total_runs: Number(ball.total_runs) || 0,
    is_legal: Boolean(ball.is_legal),
    is_wicket: Boolean(ball.is_wicket),
    wicket_type: ball.wicket_type ?? null,
    dismissed_batter: ball.dismissed_batter ?? null,
  };
}

function buildInningsStats(match, inningsNum, inningsBalls) {
  const { batting_team: battingTeam, bowling_team: bowlingTeam } = getInningsTeams(
    match,
    inningsNum
  );

  const battingMap = new Map();
  const bowlingMap = new Map();
  const overMap = new Map();
  const fallOfWickets = [];
  const partnerships = [];
  const extras = { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, total: 0 };

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let dotBalls = 0;

  let currentPartnership = {
    innings: inningsNum,
    wicket_num: 1,
    start_score: 0,
    end_score: 0,
    runs: 0,
    legal_balls: 0,
    deliveries: 0,
    batters: new Set(),
    broken_by: null,
    dismissed_batter: null,
    active: true,
  };

  const ensureBatter = (name, firstSeenSeq) => {
    if (!battingMap.has(name)) {
      battingMap.set(name, {
        name,
        team: battingTeam,
        innings: inningsNum,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dot_balls: 0,
        dismissed: false,
        dismissal: 'not out',
        first_seen_seq: firstSeenSeq,
        last_seen_seq: firstSeenSeq,
      });
    }
    const entry = battingMap.get(name);
    entry.last_seen_seq = firstSeenSeq;
    return entry;
  };

  const ensureBowler = (name) => {
    if (!bowlingMap.has(name)) {
      bowlingMap.set(name, {
        name,
        team: bowlingTeam,
        innings: inningsNum,
        legal_balls: 0,
        runs_conceded: 0,
        wickets: 0,
        wides: 0,
        no_balls: 0,
        dot_balls: 0,
        fours_conceded: 0,
        sixes_conceded: 0,
      });
    }
    return bowlingMap.get(name);
  };

  const ensureOver = (overNum, bowler) => {
    if (!overMap.has(overNum)) {
      overMap.set(overNum, {
        innings: inningsNum,
        over_num: overNum,
        display_over: `${Math.max(0, overNum - 1)}–${overNum}`,
        bowler,
        runs: 0,
        wickets: 0,
        legal_balls: 0,
        deliveries: 0,
        fours: 0,
        sixes: 0,
        extras: 0,
        dot_balls: 0,
      });
    }
    return overMap.get(overNum);
  };

  for (const ball of inningsBalls) {
    const totalRuns = Number(ball.total_runs) || 0;
    const runsOffBat = Number(ball.runs_off_bat) || 0;
    const extrasRuns = Number(ball.extras_runs) || 0;
    const isLegal = Boolean(ball.is_legal);
    const isWicket = Boolean(ball.is_wicket);

    runs += totalRuns;
    if (isLegal) legalBalls += 1;
    if (totalRuns === 0 && isLegal) dotBalls += 1;
    if (runsOffBat === 4) fours += 1;
    if (runsOffBat === 6) sixes += 1;

    if (ball.extras_type) {
      extras[ball.extras_type] = (extras[ball.extras_type] || 0) + extrasRuns;
      extras.total += extrasRuns;
    }

    // Batter stats: wides do NOT count as balls faced; byes/leg-byes add NO batter runs.
    const batter = ensureBatter(ball.batter, ball.seq);
    batter.runs += runsOffBat;
    if (ball.extras_type !== 'wide') {
      batter.balls += 1;
    }
    if (runsOffBat === 0 && ball.extras_type !== 'wide') {
      batter.dot_balls += 1;
    }
    if (runsOffBat === 4) batter.fours += 1;
    if (runsOffBat === 6) batter.sixes += 1;

    // Bowler stats: concede runs off bat + wides + no-balls (never byes/leg-byes).
    const bowler = ensureBowler(ball.bowler);
    if (isLegal) bowler.legal_balls += 1;
    if (ball.extras_type === 'wide') {
      bowler.wides += extrasRuns;
      bowler.runs_conceded += extrasRuns;
    } else if (ball.extras_type === 'no_ball') {
      bowler.no_balls += extrasRuns;
      bowler.runs_conceded += totalRuns;
    } else if (ball.extras_type !== 'bye' && ball.extras_type !== 'leg_bye') {
      bowler.runs_conceded += runsOffBat;
    }
    if (runsOffBat === 0 && isLegal && (ball.extras_type === null || ball.extras_type === undefined)) {
      bowler.dot_balls += 1;
    }
    if (runsOffBat === 4) bowler.fours_conceded += 1;
    if (runsOffBat === 6) bowler.sixes_conceded += 1;

    // Over stats
    const over = ensureOver(Number(ball.over_num), ball.bowler);
    over.runs += totalRuns;
    over.deliveries += 1;
    if (isLegal) over.legal_balls += 1;
    if (runsOffBat === 4) over.fours += 1;
    if (runsOffBat === 6) over.sixes += 1;
    if (extrasRuns > 0) over.extras += extrasRuns;
    if (totalRuns === 0 && isLegal) over.dot_balls += 1;
    if (isWicket) over.wickets += 1;

    // Partnership stats
    currentPartnership.runs += totalRuns;
    currentPartnership.deliveries += 1;
    if (isLegal) currentPartnership.legal_balls += 1;
    currentPartnership.end_score = runs;
    currentPartnership.batters.add(ball.batter);

    if (isWicket) {
      wickets += 1;
      const outName = ball.dismissed_batter || ball.batter;
      const outBatter = ensureBatter(outName, ball.seq);
      outBatter.dismissed = true;
      currentPartnership.batters.add(outName);
      currentPartnership.dismissed_batter = outName;
      currentPartnership.active = false;

      if (ball.wicket_type === 'run_out') {
        outBatter.dismissal = 'run out';
        currentPartnership.broken_by = 'run out';
      } else {
        bowler.wickets += 1;
        const how = (ball.wicket_type || 'out').replace('_', ' ');
        outBatter.dismissal = `${how} b ${ball.bowler}`;
        currentPartnership.broken_by = ball.bowler;
      }

      fallOfWickets.push({
        seq: ball.seq,
        innings: inningsNum,
        wicket_num: wickets,
        score: runs,
        over: `${Math.max(0, Number(ball.over_num) - 1)}.${ball.ball_in_over}`,
        batter: outName,
        bowler: ball.bowler,
        wicket_type: ball.wicket_type,
      });

      partnerships.push({
        ...currentPartnership,
        batters: Array.from(currentPartnership.batters),
        overs: formatOvers(currentPartnership.legal_balls),
      });

      currentPartnership = {
        innings: inningsNum,
        wicket_num: wickets + 1,
        start_score: runs,
        end_score: runs,
        runs: 0,
        legal_balls: 0,
        deliveries: 0,
        batters: new Set(),
        broken_by: null,
        dismissed_batter: null,
        active: true,
      };
    }
  }

  const inningsCompleted =
    (inningsNum === 1 && match.innings === 2) ||
    (inningsNum === 2 && match.status === 'completed') ||
    wickets >= 10 ||
    legalBalls >= Number(match.overs_limit || 20) * 6;

  if (currentPartnership.deliveries > 0) {
    partnerships.push({
      ...currentPartnership,
      active: !inningsCompleted,
      batters: Array.from(currentPartnership.batters),
      overs: formatOvers(currentPartnership.legal_balls),
    });
  }

  const battingStats = Array.from(battingMap.values())
    .map((b) => ({
      name: b.name,
      team: b.team,
      innings: b.innings,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      dot_balls: b.dot_balls,
      dismissed: b.dismissed,
      dismissal: b.dismissal,
      strike_rate: b.balls > 0 ? roundTo((b.runs * 100) / b.balls, 1) : 0,
      last_seen_seq: b.last_seen_seq,
    }))
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls || a.name.localeCompare(b.name));

  const bowlingStats = Array.from(bowlingMap.values())
    .map((b) => ({
      name: b.name,
      team: b.team,
      innings: b.innings,
      legal_balls: b.legal_balls,
      overs: formatOvers(b.legal_balls),
      runs_conceded: b.runs_conceded,
      wickets: b.wickets,
      wides: b.wides,
      no_balls: b.no_balls,
      dot_balls: b.dot_balls,
      fours_conceded: b.fours_conceded,
      sixes_conceded: b.sixes_conceded,
      economy: calculateRunRate(b.runs_conceded, b.legal_balls),
      figures: `${b.wickets}/${b.runs_conceded}`,
    }))
    .sort(
      (a, b) =>
        b.wickets - a.wickets ||
        a.runs_conceded - b.runs_conceded ||
        a.economy - b.economy ||
        a.name.localeCompare(b.name)
    );

  const overSummaries = Array.from(overMap.values())
    .sort((a, b) => a.over_num - b.over_num)
    .map((o) => ({
      ...o,
      completed:
        o.legal_balls >= 6 ||
        (inningsCompleted && o.over_num === Math.max(...overMap.keys())),
    }));

  // Current batters (only not-out batters observed in the current active innings)
  const currentBatters = inningsCompleted
    ? []
    : battingStats
        .filter((b) => !b.dismissed)
        .sort((a, b) => b.last_seen_seq - a.last_seen_seq)
        .slice(0, 2);

  return {
    innings: inningsNum,
    batting_team: battingTeam,
    bowling_team: bowlingTeam,
    completed: inningsCompleted,
    runs,
    wickets,
    legal_balls: legalBalls,
    deliveries: inningsBalls.length,
    overs: formatOvers(legalBalls),
    run_rate: calculateRunRate(runs, legalBalls),
    fours,
    sixes,
    boundaries: fours + sixes,
    dot_balls: dotBalls,
    extras,
    batting_stats: battingStats,
    bowling_stats: bowlingStats,
    current_batters: currentBatters,
    fall_of_wickets: fallOfWickets,
    partnerships,
    over_summaries: overSummaries,
  };
}

function buildRecentScoringPattern(cycleBalls, activeInningsStats) {
  if (cycleBalls.length === 0) {
    return null;
  }
  const last6 = cycleBalls.slice(-6);
  const last6Runs = last6.reduce((sum, b) => sum + (Number(b.total_runs) || 0), 0);
  const last6Wickets = last6.filter((b) => b.is_wicket).length;
  const last6Boundaries = last6.filter(
    (b) => Number(b.runs_off_bat) === 4 || Number(b.runs_off_bat) === 6
  ).length;
  const last6Dots = last6.filter((b) => b.is_legal && Number(b.total_runs) === 0).length;

  const overs = activeInningsStats?.over_summaries || [];
  const last3Overs = overs.slice(-3);
  const last3OversRuns = last3Overs.reduce((sum, o) => sum + o.runs, 0);
  const last3OversBalls = last3Overs.reduce((sum, o) => sum + o.legal_balls, 0);
  const last3OversWickets = last3Overs.reduce((sum, o) => sum + o.wickets, 0);

  return {
    last_6_deliveries: {
      runs: last6Runs,
      wickets: last6Wickets,
      boundaries: last6Boundaries,
      dots: last6Dots,
      sequence: last6.map((b) =>
        b.is_wicket
          ? 'W'
          : b.extras_type === 'wide'
            ? `${b.extras_runs}WD`
            : b.extras_type === 'no_ball'
              ? `NB${b.runs_off_bat ? `+${b.runs_off_bat}` : ''}`
              : b.extras_type === 'bye'
                ? `${b.extras_runs}B`
                : b.extras_type === 'leg_bye'
                  ? `${b.extras_runs}LB`
                  : String(b.runs_off_bat ?? 0)
      ),
    },
    last_3_overs: {
      overs_count: last3Overs.length,
      runs: last3OversRuns,
      legal_balls: last3OversBalls,
      run_rate: calculateRunRate(last3OversRuns, last3OversBalls),
      wickets: last3OversWickets,
      over_by_over: last3Overs.map((o) => ({
        over_num: o.over_num,
        runs: o.runs,
        wickets: o.wickets,
        bowler: o.bowler,
      })),
    },
  };
}

/**
 * Compute comprehensive, cricket-accurate match statistics strictly from
 * persisted match and current-cycle ball records.
 */
export function buildComprehensiveMatchStats(matchRow, allBalls) {
  const match = formatMatch(matchRow);
  const cycleBalls = getCurrentCycleBalls(allBalls);

  const inn1Balls = cycleBalls.filter((b) => Number(b.innings) === 1);
  const inn2Balls = cycleBalls.filter((b) => Number(b.innings) === 2);

  const inningsSummaries = [];
  let inn1Stats = null;
  let inn2Stats = null;

  if (inn1Balls.length > 0) {
    inn1Stats = buildInningsStats(match, 1, inn1Balls);
    inningsSummaries.push(inn1Stats);
  }
  if (inn2Balls.length > 0) {
    inn2Stats = buildInningsStats(match, 2, inn2Balls);
    inningsSummaries.push(inn2Stats);
  }

  const allBattingStats = inningsSummaries
    .flatMap((inn) => inn.batting_stats)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls || a.name.localeCompare(b.name));

  const allBowlingStats = inningsSummaries
    .flatMap((inn) => inn.bowling_stats)
    .sort(
      (a, b) =>
        b.wickets - a.wickets ||
        a.runs_conceded - b.runs_conceded ||
        a.economy - b.economy ||
        a.name.localeCompare(b.name)
    );

  const maxRuns = allBattingStats.length > 0 ? allBattingStats[0].runs : 0;
  const topScorers = allBattingStats.length > 0 ? allBattingStats.filter((b) => b.runs === maxRuns) : [];

  const maxWickets = allBowlingStats.length > 0 ? allBowlingStats[0].wickets : 0;
  const topWicketTakers =
    allBowlingStats.length > 0 && maxWickets > 0
      ? allBowlingStats.filter((b) => b.wickets === maxWickets)
      : [];

  const totalExtras = inningsSummaries.reduce(
    (acc, inn) => ({
      wide: acc.wide + inn.extras.wide,
      no_ball: acc.no_ball + inn.extras.no_ball,
      bye: acc.bye + inn.extras.bye,
      leg_bye: acc.leg_bye + inn.extras.leg_bye,
      total: acc.total + inn.extras.total,
    }),
    { wide: 0, no_ball: 0, bye: 0, leg_bye: 0, total: 0 }
  );

  const totalFours = inningsSummaries.reduce((sum, inn) => sum + inn.fours, 0);
  const totalSixes = inningsSummaries.reduce((sum, inn) => sum + inn.sixes, 0);
  const totalDotBalls = inningsSummaries.reduce((sum, inn) => sum + inn.dot_balls, 0);

  const wicketsList = inningsSummaries.flatMap((inn) => inn.fall_of_wickets);
  const allPartnerships = inningsSummaries.flatMap((inn) => inn.partnerships);
  const highestPartnership =
    allPartnerships.length > 0
      ? [...allPartnerships].sort((a, b) => b.runs - a.runs || a.legal_balls - b.legal_balls)[0]
      : null;

  const activeInningsStats = match.innings === 2 && inn2Stats ? inn2Stats : inn1Stats;

  // Previous completed over in current innings, or last completed over of innings 1 if innings 2 just started.
  let previousOverSummary = null;
  if (activeInningsStats) {
    const completedOvers = activeInningsStats.over_summaries.filter((o) => o.completed);
    if (completedOvers.length > 0) {
      previousOverSummary = completedOvers[completedOvers.length - 1];
    } else if (match.innings === 2 && inn1Stats && inn1Stats.over_summaries.length > 0) {
      previousOverSummary = inn1Stats.over_summaries[inn1Stats.over_summaries.length - 1];
    }
  }

  const lastDelivery = cycleBalls.length > 0 ? formatDelivery(cycleBalls[cycleBalls.length - 1]) : null;
  const recentDeliveries = cycleBalls.slice(-10).map(formatDelivery);
  const recentScoringPattern = buildRecentScoringPattern(cycleBalls, activeInningsStats);

  // Team-indexed stats map so queries by team name always resolve accurately
  const teamStats = {};
  for (const inn of inningsSummaries) {
    teamStats[inn.batting_team] = {
      team: inn.batting_team,
      opponent: inn.bowling_team,
      innings: inn.innings,
      completed: inn.completed,
      runs: inn.runs,
      wickets: inn.wickets,
      legal_balls: inn.legal_balls,
      overs: inn.overs,
      run_rate: inn.run_rate,
      fours: inn.fours,
      sixes: inn.sixes,
      boundaries: inn.boundaries,
      dot_balls: inn.dot_balls,
      extras: inn.extras,
      top_scorer: inn.batting_stats[0] || null,
      best_bowler_against: inn.bowling_stats.find((b) => b.wickets > 0) || null,
    };
  }

  // First vs second innings comparison
  let comparison = null;
  if (inn1Stats && inn2Stats) {
    const higherRunRateTeam =
      inn1Stats.run_rate > inn2Stats.run_rate
        ? inn1Stats.batting_team
        : inn2Stats.run_rate > inn1Stats.run_rate
          ? inn2Stats.batting_team
          : 'Tie';
    const moreBoundariesTeam =
      inn1Stats.boundaries > inn2Stats.boundaries
        ? inn1Stats.batting_team
        : inn2Stats.boundaries > inn1Stats.boundaries
          ? inn2Stats.batting_team
          : 'Tie';
    const moreSixesTeam =
      inn1Stats.sixes > inn2Stats.sixes
        ? inn1Stats.batting_team
        : inn2Stats.sixes > inn1Stats.sixes
          ? inn2Stats.batting_team
          : 'Tie';
    const moreFoursTeam =
      inn1Stats.fours > inn2Stats.fours
        ? inn1Stats.batting_team
        : inn2Stats.fours > inn1Stats.fours
          ? inn2Stats.batting_team
          : 'Tie';

    comparison = {
      innings_1: {
        team: inn1Stats.batting_team,
        runs: inn1Stats.runs,
        wickets: inn1Stats.wickets,
        overs: inn1Stats.overs,
        run_rate: inn1Stats.run_rate,
        fours: inn1Stats.fours,
        sixes: inn1Stats.sixes,
        boundaries: inn1Stats.boundaries,
        dot_balls: inn1Stats.dot_balls,
        extras: inn1Stats.extras.total,
      },
      innings_2: {
        team: inn2Stats.batting_team,
        runs: inn2Stats.runs,
        wickets: inn2Stats.wickets,
        overs: inn2Stats.overs,
        run_rate: inn2Stats.run_rate,
        fours: inn2Stats.fours,
        sixes: inn2Stats.sixes,
        boundaries: inn2Stats.boundaries,
        dot_balls: inn2Stats.dot_balls,
        extras: inn2Stats.extras.total,
      },
      higher_run_rate_team: higherRunRateTeam,
      higher_run_rate_innings:
        inn1Stats.run_rate > inn2Stats.run_rate
          ? 1
          : inn2Stats.run_rate > inn1Stats.run_rate
            ? 2
            : null,
      more_boundaries_team: moreBoundariesTeam,
      more_sixes_team: moreSixesTeam,
      more_fours_team: moreFoursTeam,
      run_difference: inn1Stats.runs - inn2Stats.runs,
    };
  }

  const runsRemaining =
    match.innings === 2 && match.target !== null && match.status !== 'completed'
      ? Math.max(0, Number(match.target) - Number(match.runs))
      : null;
  const ballsRemaining =
    match.innings === 2 && match.status !== 'completed'
      ? Math.max(0, Number(match.overs_limit) * 6 - Number(match.legal_balls))
      : null;

  const firstInningsTeam = getInningsTeams(match, 1).batting_team;
  const secondInningsTeam = getInningsTeams(match, 2).batting_team;
  const resultText = buildResultText(match);

  // Known player directory for entity extraction
  const knownPlayers = Array.from(
    new Set([
      ...allBattingStats.map((b) => b.name),
      ...allBowlingStats.map((b) => b.name),
    ])
  );

  return {
    match: {
      id: match.id,
      title: match.title,
      team_a: match.team_a,
      team_b: match.team_b,
      format: `T${match.overs_limit}`,
      overs_limit: match.overs_limit,
      status: match.status,
      innings: match.innings,
      batting_team: match.batting_team,
      bowling_team: match.bowling_team,
      first_innings_team: firstInningsTeam,
      second_innings_team: secondInningsTeam,
      runs: match.runs,
      wickets: match.wickets,
      legal_balls: match.legal_balls,
      overs: match.overs,
      run_rate: match.run_rate,
      required_run_rate: match.required_run_rate,
      runs_remaining: runsRemaining,
      balls_remaining: ballsRemaining,
      first_innings_runs: match.first_innings_runs,
      first_innings_wickets: match.first_innings_wickets,
      first_innings_overs: match.first_innings_overs,
      target: match.target,
      winner: match.winner,
      result_text: resultText,
      last_seq: match.last_seq,
    },
    cycle_deliveries_count: cycleBalls.length,
    innings_summaries: inningsSummaries,
    team_stats: teamStats,
    comparison,
    top_scorers: topScorers,
    top_wicket_takers: topWicketTakers,
    batting_stats: allBattingStats,
    bowling_stats: allBowlingStats,
    current_batters: activeInningsStats?.current_batters || [],
    current_partnership: activeInningsStats?.partnerships?.find((p) => p.active) || null,
    partnerships: allPartnerships,
    highest_partnership: highestPartnership,
    total_extras: totalExtras,
    total_fours: totalFours,
    total_sixes: totalSixes,
    total_boundaries: totalFours + totalSixes,
    total_dot_balls: totalDotBalls,
    wickets_list: wicketsList,
    previous_over_summary: previousOverSummary,
    last_delivery: lastDelivery,
    recent_deliveries: recentDeliveries,
    recent_scoring_pattern: recentScoringPattern,
    known_players: knownPlayers,
  };
}
