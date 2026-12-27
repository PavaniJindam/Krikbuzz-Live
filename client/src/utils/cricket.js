export function formatMatchTitle(title = '') {
  return String(title).replace(/\s*\(demo\)\s*$/i, '').trim();
}

export function formatOvers(legalBalls) {
  const safe = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function formatStrikeRate(runs, balls) {
  if (!balls || balls <= 0) return '0.0';
  return ((runs * 100) / balls).toFixed(1);
}

export function formatEconomy(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function getTeamMeta(teamName = '') {
  const key = teamName.trim().toLowerCase();
  if (key.includes('india')) {
    return { code: 'IND', accent: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' };
  }
  if (key.includes('australia')) {
    return { code: 'AUS', accent: '#facc15', bg: 'rgba(250, 204, 21, 0.16)' };
  }
  if (key.includes('england')) {
    return { code: 'ENG', accent: '#fb7185', bg: 'rgba(251, 113, 133, 0.16)' };
  }
  if (key.includes('pakistan')) {
    return { code: 'PAK', accent: '#22c55e', bg: 'rgba(34, 197, 94, 0.16)' };
  }
  if (key.includes('new zealand')) {
    return { code: 'NZ', accent: '#e2e8f0', bg: 'rgba(226, 232, 240, 0.14)' };
  }
  if (key.includes('south africa')) {
    return { code: 'SA', accent: '#10b981', bg: 'rgba(16, 185, 129, 0.16)' };
  }
  const code = teamName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 3)
    .toUpperCase();
  return { code: code || 'TM', accent: '#22c55e', bg: 'rgba(34, 197, 94, 0.16)' };
}

export function getDeliveryBadge(ball) {
  if (ball.is_wicket) {
    return { label: 'W', variant: 'wicket', title: `Wicket (${ball.wicket_type || 'out'})` };
  }
  if (ball.extras_type === 'wide') {
    const label = ball.extras_runs > 1 ? `${ball.extras_runs}WD` : 'WD';
    return { label, variant: 'extra', title: `Wide (+${ball.extras_runs})` };
  }
  if (ball.extras_type === 'no_ball') {
    const label = ball.runs_off_bat > 0 ? `NB+${ball.runs_off_bat}` : 'NB';
    return { label, variant: 'extra', title: `No ball (+${ball.total_runs})` };
  }
  if (ball.extras_type === 'bye') {
    return { label: `${ball.extras_runs}B`, variant: 'extra', title: `Bye (+${ball.extras_runs})` };
  }
  if (ball.extras_type === 'leg_bye') {
    return {
      label: `${ball.extras_runs}LB`,
      variant: 'extra',
      title: `Leg bye (+${ball.extras_runs})`,
    };
  }
  if (ball.runs_off_bat === 6) {
    return { label: '6', variant: 'six', title: 'Six runs!' };
  }
  if (ball.runs_off_bat === 4) {
    return { label: '4', variant: 'four', title: 'Four runs!' };
  }
  if (ball.total_runs === 0) {
    return { label: '0', variant: 'dot', title: 'Dot ball' };
  }
  return { label: String(ball.total_runs), variant: 'run', title: `${ball.total_runs} run(s)` };
}

export function getDeliveryDescription(ball) {
  const extrasLabel = {
    wide: 'wide',
    no_ball: 'no-ball',
    bye: 'bye',
    leg_bye: 'leg-bye',
  };
  const wicketLabel = {
    bowled: 'Bowled',
    caught: 'Caught',
    lbw: 'LBW',
    run_out: 'Run out',
    stumped: 'Stumped',
    hit_wicket: 'Hit wicket',
  };

  if (ball.is_wicket) {
    const how = wicketLabel[ball.wicket_type] || 'Wicket';
    const who = ball.dismissed_batter || ball.batter;
    const runPart = ball.total_runs > 0 ? ` • ${ball.total_runs} run(s)` : '';
    return `${how}! ${who} dismissed${runPart}.`;
  }
  if (ball.extras_type === 'no_ball' && ball.runs_off_bat > 0) {
    return `No-ball + ${ball.runs_off_bat} off the bat (${ball.total_runs} runs total).`;
  }
  if (ball.extras_type) {
    return `${ball.extras_runs} ${extrasLabel[ball.extras_type] || ball.extras_type}${
      ball.extras_runs > 1 ? 's' : ''
    } conceded.`;
  }
  if (ball.runs_off_bat === 6) return 'MAXIMUM! Six runs cleared the boundary.';
  if (ball.runs_off_bat === 4) return 'FOUR! Dispatched cleanly to the rope.';
  if (ball.runs_off_bat === 0) return 'Dot ball. Tight line and length.';
  if (ball.runs_off_bat === 1) return 'Single taken to keep the strike rotating.';
  return `${ball.runs_off_bat} runs collected off the delivery.`;
}

export function getMatchHeadline(match) {
  if (!match) return '';
  if (match.status === 'completed') {
    if (match.winner === 'Tie') return 'Match tied';
    if (match.winner === match.batting_team && match.innings === 2) {
      const wicketsLeft = Math.max(0, 10 - match.wickets);
      const ballsLeft = Math.max(0, match.overs_limit * 6 - match.legal_balls);
      return `${match.winner} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'} (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} left)`;
    }
    if (match.winner && match.target !== null && match.target !== undefined) {
      const margin = Math.max(0, match.target - 1 - match.runs);
      return `${match.winner} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
    return match.winner ? `${match.winner} won` : 'Match completed';
  }
  if (match.innings === 2 && match.target !== null && match.target !== undefined) {
    const runsNeeded = Math.max(0, match.target - match.runs);
    const ballsLeft = Math.max(0, match.overs_limit * 6 - match.legal_balls);
    return `${match.batting_team} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsLeft} ball${ballsLeft === 1 ? '' : 's'}`;
  }
  if (match.status === 'upcoming') {
    return `${match.overs_limit}-over contest • Waiting for first ball`;
  }
  return `Innings ${match.innings} in progress • ${match.overs_limit}-over format`;
}

export function getFirstInningsTeam(match) {
  if (!match) return '';
  return match.innings === 1 ? match.batting_team : match.bowling_team;
}

export function getSecondInningsTeam(match) {
  if (!match) return '';
  return match.innings === 2 ? match.batting_team : match.bowling_team;
}

export function buildInningsScorecard(balls, inningsNumber) {
  const inningsBalls = balls.filter((ball) => ball.innings === inningsNumber);
  const battingMap = new Map();
  const bowlingMap = new Map();
  const fallOfWickets = [];

  const extras = {
    wide: 0,
    no_ball: 0,
    bye: 0,
    leg_bye: 0,
    total: 0,
  };

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;

  const ensureBatter = (name) => {
    if (!battingMap.has(name)) {
      battingMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissal: 'not out',
      });
    }
    return battingMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!bowlingMap.has(name)) {
      bowlingMap.set(name, {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      });
    }
    return bowlingMap.get(name);
  };

  for (const ball of inningsBalls) {
    totalRuns += ball.total_runs;
    if (ball.is_legal) {
      legalBalls += 1;
    }
    if (ball.extras_type) {
      extras[ball.extras_type] = (extras[ball.extras_type] || 0) + ball.extras_runs;
      extras.total += ball.extras_runs;
    }

    const batter = ensureBatter(ball.batter);
    batter.runs += ball.runs_off_bat;
    // Wides do not count as a ball faced by the batter.
    if (ball.extras_type !== 'wide') {
      batter.balls += 1;
    }
    if (ball.runs_off_bat === 4) batter.fours += 1;
    if (ball.runs_off_bat === 6) batter.sixes += 1;

    const bowler = ensureBowler(ball.bowler);
    if (ball.is_legal) {
      bowler.legalBalls += 1;
    }
    if (ball.extras_type === 'wide') {
      bowler.wides += ball.extras_runs;
      bowler.runs += ball.extras_runs;
    } else if (ball.extras_type === 'no_ball') {
      bowler.noBalls += ball.extras_runs;
      bowler.runs += ball.total_runs;
    } else if (ball.extras_type !== 'bye' && ball.extras_type !== 'leg_bye') {
      bowler.runs += ball.runs_off_bat;
    }

    if (ball.is_wicket) {
      totalWickets += 1;
      const outName = ball.dismissed_batter || ball.batter;
      const outBatter = ensureBatter(outName);
      const how = ball.wicket_type || 'out';
      if (how === 'run_out') {
        outBatter.dismissal = 'run out';
      } else {
        bowler.wickets += 1;
        outBatter.dismissal = `${how.replace('_', ' ')} b ${ball.bowler}`;
      }
      fallOfWickets.push({
        wicket: totalWickets,
        score: totalRuns,
        batter: outName,
        over: `${ball.over_num - 1}.${Math.min(6, ball.ball_in_over)}`,
        seq: ball.seq,
      });
    }
  }

  return {
    innings: inningsNumber,
    hasData: inningsBalls.length > 0,
    totalRuns,
    totalWickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: legalBalls > 0 ? Number(((totalRuns * 6) / legalBalls).toFixed(2)) : 0,
    extras,
    batting: Array.from(battingMap.values()),
    bowling: Array.from(bowlingMap.values()),
    fallOfWickets,
  };
}
