import {
  formatMatchTitle,
  getTeamMeta,
  getDeliveryBadge,
  getMatchHeadline,
  getFirstInningsTeam,
} from '../utils/cricket.js';
import { ArrowRightIcon } from './Icons.jsx';

export default function FeaturedScoreboard({
  match,
  balls = [],
  onOpenDetails,
  showDetailsButton = true,
  compact = false,
}) {
  if (!match) return null;

  const teamA = getTeamMeta(match.team_a);
  const teamB = getTeamMeta(match.team_b);
  const battingMeta = getTeamMeta(match.batting_team);
  const firstInningsTeam = getFirstInningsTeam(match);
  const firstMeta = getTeamMeta(firstInningsTeam);
  const headline = getMatchHeadline(match);

  const recentStrip = balls.slice(-8);

  return (
    <section
      className={`hero-board ${compact ? 'hero-board-compact' : ''}`}
      aria-label="Featured match scoreboard"
    >
      <div className="hero-glow" aria-hidden="true" />

      <div className="hero-top-row">
        <div className="hero-badges">
          <span className={`status-pill status-pill-${match.status}`}>
            {match.status === 'live' && <span className="pulse-dot" />}
            {match.status === 'live'
              ? 'LIVE'
              : match.status === 'completed'
                ? 'FINAL'
                : 'UPCOMING'}
          </span>
          <span className="meta-pill">T{match.overs_limit}</span>
          <span className="meta-pill">Innings {match.innings}</span>
        </div>

        <span className="seq-tag tabular">SEQ #{match.last_seq ?? 0}</span>
      </div>

      <div className="hero-main">
        <div className="hero-teams-col">
          <h2 className="hero-title">{formatMatchTitle(match.title)}</h2>

          <div className="hero-matchup">
            <div className="team-chip">
              <span
                className="team-badge"
                style={{ color: teamA.accent, background: teamA.bg, borderColor: `${teamA.accent}44` }}
              >
                {teamA.code}
              </span>
              <span className={`team-label ${match.batting_team === match.team_a ? 'team-batting' : ''}`}>
                {match.team_a}
                {match.batting_team === match.team_a && match.status !== 'completed' && (
                  <span className="bat-indicator" title="Currently batting">●</span>
                )}
              </span>
            </div>

            <span className="vs-divider">vs</span>

            <div className="team-chip">
              <span
                className="team-badge"
                style={{ color: teamB.accent, background: teamB.bg, borderColor: `${teamB.accent}44` }}
              >
                {teamB.code}
              </span>
              <span className={`team-label ${match.batting_team === match.team_b ? 'team-batting' : ''}`}>
                {match.team_b}
                {match.batting_team === match.team_b && match.status !== 'completed' && (
                  <span className="bat-indicator" title="Currently batting">●</span>
                )}
              </span>
            </div>
          </div>

          <p className="hero-headline">{headline}</p>

          {match.first_innings_runs !== null && match.first_innings_runs !== undefined && (
            <div className="first-innings-strip">
              <span className="fi-label">1st Innings</span>
              <span className="fi-value tabular" style={{ color: firstMeta.accent }}>
                {firstMeta.code} {match.first_innings_runs}/{match.first_innings_wickets}{' '}
                <span className="fi-overs">({match.first_innings_overs})</span>
              </span>
              {match.target !== null && match.target !== undefined && (
                <span className="fi-target tabular">Target {match.target}</span>
              )}
            </div>
          )}
        </div>

        <div className="hero-score-col">
          <div className="score-team-row">
            <span className="batting-code" style={{ color: battingMeta.accent }}>
              {battingMeta.code}
            </span>
            <span className="batting-sub">{match.batting_team}</span>
          </div>

          <div className="score-figure tabular">
            {match.runs}
            <span className="score-slash">/</span>
            {match.wickets}
          </div>

          <div className="score-overs tabular">
            <span>{match.overs}</span>
            <span className="overs-cap">/ {match.overs_limit}.0 overs</span>
          </div>
        </div>
      </div>

      <div className="hero-metrics">
        <div className="metric-box">
          <span className="metric-label">Run Rate</span>
          <span className="metric-value tabular">{Number(match.run_rate ?? 0).toFixed(2)}</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Wickets</span>
          <span className="metric-value tabular">{match.wickets}/10</span>
        </div>
        <div className="metric-box">
          <span className="metric-label">Legal Balls</span>
          <span className="metric-value tabular">
            {match.legal_balls}/{match.overs_limit * 6}
          </span>
        </div>
        <div className="metric-box">
          <span className="metric-label">
            {match.required_run_rate !== null && match.required_run_rate !== undefined
              ? 'Req. RR'
              : 'Bowling'}
          </span>
          <span className="metric-value tabular">
            {match.required_run_rate !== null && match.required_run_rate !== undefined
              ? Number(match.required_run_rate).toFixed(2)
              : getTeamMeta(match.bowling_team).code}
          </span>
        </div>
      </div>

      <div className="hero-footer">
        <div className="recent-strip">
          <span className="recent-strip-label">Recent Balls</span>
          {recentStrip.length > 0 ? (
            <div className="ball-bubbles">
              {recentStrip.map((ball) => {
                const badge = getDeliveryBadge(ball);
                return (
                  <span
                    key={ball.seq}
                    className={`ball-bubble ball-${badge.variant}`}
                    title={`#${ball.seq} (${ball.over_num - 1}.${ball.ball_in_over}): ${badge.title}`}
                  >
                    {badge.label}
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="recent-empty">Waiting for first delivery from backend</span>
          )}
        </div>

        {showDetailsButton && (
          <button type="button" className="btn-primary" onClick={() => onOpenDetails(match.id)}>
            <span>Open Match Centre</span>
            <ArrowRightIcon size={16} />
          </button>
        )}
      </div>
    </section>
  );
}
