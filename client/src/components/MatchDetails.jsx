import { useMemo, useState } from 'react';
import {
  buildInningsScorecard,
  formatOvers,
  formatStrikeRate,
  formatEconomy,
  getTeamMeta,
} from '../utils/cricket.js';
import FeaturedScoreboard from './FeaturedScoreboard.jsx';
import BallFeed from './BallFeed.jsx';
import PredictionsPanel from './PredictionsPanel.jsx';
import LeaderboardPanel from './LeaderboardPanel.jsx';
import LiveChatPanel from './LiveChatPanel.jsx';
import AskTheMatchPanel from './AskTheMatchPanel.jsx';
import { ArrowLeftIcon } from './Icons.jsx';

function InningsCard({ scorecard, teamName, inningsNumber }) {
  const team = getTeamMeta(teamName);

  if (!scorecard.hasData) return null;

  return (
    <section className="content-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Innings {inningsNumber} · Scorecard</span>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              className="team-badge"
              style={{
                color: team.accent,
                background: team.bg,
                borderColor: `${team.accent}44`,
              }}
            >
              {team.code}
            </span>
            <span>{teamName}</span>
          </h2>
        </div>

        <div className="scorecard-header-score tabular">
          <span>
            {scorecard.totalRuns}/{scorecard.totalWickets}
          </span>
          <small>
            ({scorecard.overs} ov · RR {scorecard.runRate.toFixed(2)})
          </small>
        </div>
      </div>

      <div className="scorecard-table-wrap">
        <table className="scorecard-table">
          <thead>
            <tr>
              <th>Batter</th>
              <th>R</th>
              <th>B</th>
              <th>4s</th>
              <th>6s</th>
              <th>SR</th>
            </tr>
          </thead>
          <tbody>
            {scorecard.batting.map((player) => (
              <tr key={player.name}>
                <td className="batter-cell">
                  <strong>{player.name}</strong>
                  <small>{player.dismissal}</small>
                </td>
                <td className="tabular cell-runs">{player.runs}</td>
                <td className="tabular">{player.balls}</td>
                <td className="tabular">{player.fours}</td>
                <td className="tabular">{player.sixes}</td>
                <td className="tabular">{formatStrikeRate(player.runs, player.balls)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="scorecard-extras">
        <span>
          <strong>Extras</strong> · W {scorecard.extras.wide}, NB {scorecard.extras.no_ball}, B{' '}
          {scorecard.extras.bye}, LB {scorecard.extras.leg_bye}
        </span>
        <strong className="tabular">{scorecard.extras.total}</strong>
      </div>

      <h3 className="scorecard-subhead">Bowling</h3>
      <div className="scorecard-table-wrap">
        <table className="scorecard-table">
          <thead>
            <tr>
              <th>Bowler</th>
              <th>O</th>
              <th>R</th>
              <th>W</th>
              <th>WD</th>
              <th>NB</th>
              <th>Econ</th>
            </tr>
          </thead>
          <tbody>
            {scorecard.bowling.map((player) => (
              <tr key={player.name}>
                <td className="batter-cell">
                  <strong>{player.name}</strong>
                </td>
                <td className="tabular">{formatOvers(player.legalBalls)}</td>
                <td className="tabular">{player.runs}</td>
                <td className={`tabular ${player.wickets > 0 ? 'cell-wicket' : ''}`}>
                  {player.wickets}
                </td>
                <td className="tabular">{player.wides}</td>
                <td className="tabular">{player.noBalls}</td>
                <td className="tabular">{formatEconomy(player.runs, player.legalBalls)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="scorecard-subhead">Fall of Wickets</h3>
      {scorecard.fallOfWickets.length > 0 ? (
        <div className="fall-of-wickets">
          {scorecard.fallOfWickets.map((wicket) => (
            <span key={wicket.seq} className="fow-chip tabular">
              {wicket.wicket}-{wicket.score} ({wicket.batter}, {wicket.over})
            </span>
          ))}
        </div>
      ) : (
        <p className="muted-copy">No wickets fallen in this innings yet.</p>
      )}
    </section>
  );
}

export default function MatchDetails({
  match,
  balls,
  highlightedSeq = null,
  liveChatMessages = [],
  onChatSent,
  onBack,
  onOpenAuth,
}) {
  const [activeTab, setActiveTab] = useState('scorecard'); // scorecard | commentary | predictions | chat
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);

  const firstInningsTeam = match.innings === 1 ? match.batting_team : match.bowling_team;
  const secondInningsTeam = match.innings === 2 ? match.batting_team : match.bowling_team;

  const first = useMemo(() => buildInningsScorecard(balls, 1), [balls]);
  const second = useMemo(() => buildInningsScorecard(balls, 2), [balls]);

  return (
    <div className="match-details-page">
      <button type="button" className="back-button" onClick={onBack}>
        <ArrowLeftIcon size={15} />
        <span>Back to Match Centre</span>
      </button>

      <FeaturedScoreboard
        match={match}
        balls={balls}
        showDetailsButton={false}
        compact
      />

      <div className="details-tabs" role="tablist" aria-label="Match detail sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'scorecard'}
          className={`details-tab ${activeTab === 'scorecard' ? 'details-tab-active' : ''}`}
          onClick={() => setActiveTab('scorecard')}
        >
          Scorecard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'commentary'}
          className={`details-tab ${activeTab === 'commentary' ? 'details-tab-active' : ''}`}
          onClick={() => setActiveTab('commentary')}
        >
          Ball-by-Ball ({balls.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'predictions'}
          className={`details-tab ${activeTab === 'predictions' ? 'details-tab-active' : ''}`}
          onClick={() => setActiveTab('predictions')}
        >
          Predictions &amp; Leaderboard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          className={`details-tab ${activeTab === 'chat' ? 'details-tab-active' : ''}`}
          onClick={() => setActiveTab('chat')}
        >
          Live Chat &amp; Ask AI
        </button>
      </div>

      {activeTab === 'scorecard' ? (
        <>
          {!first.hasData && !second.hasData ? (
            <section className="content-panel">
              <div className="empty-panel">
                <div className="empty-ball-icon" aria-hidden="true">0.0</div>
                <h4>Scorecard awaiting first delivery</h4>
                <p>
                  Batting and bowling figures will populate automatically as deliveries arrive from
                  the backend demo simulator.
                </p>
              </div>
            </section>
          ) : (
            <>
              {second.hasData && (
                <InningsCard scorecard={second} teamName={secondInningsTeam} inningsNumber={2} />
              )}
              <InningsCard scorecard={first} teamName={firstInningsTeam} inningsNumber={1} />
            </>
          )}
        </>
      ) : activeTab === 'predictions' ? (
        <div className="predictions-grid">
          <PredictionsPanel
            match={match}
            balls={balls}
            onOpenAuth={onOpenAuth}
            onPredictionSubmitted={() => setLeaderboardRefreshKey((prev) => prev + 1)}
          />
          <LeaderboardPanel
            matchId={match.id}
            refreshKey={leaderboardRefreshKey + Math.floor((match.legal_balls || 0) / 6)}
          />
        </div>
      ) : activeTab === 'chat' ? (
        <div className="chat-ask-grid">
          <LiveChatPanel
            matchId={match.id}
            liveMessages={liveChatMessages}
            onChatSent={onChatSent}
            onOpenAuth={onOpenAuth}
          />
          <AskTheMatchPanel
            match={match}
            onOpenAuth={onOpenAuth}
          />
        </div>
      ) : (
        <section className="content-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Delivery History</span>
              <h2>Full ball-by-ball timeline</h2>
            </div>
            <span className="demo-label">Demo Data</span>
          </div>
          <BallFeed balls={balls} limit={0} highlightedSeq={highlightedSeq} />
        </section>
      )}
    </div>
  );
}
