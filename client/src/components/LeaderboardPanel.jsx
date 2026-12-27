import { useEffect, useState, useCallback } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { RefreshIcon } from './Icons.jsx';

export default function LeaderboardPanel({ matchId, refreshKey = 0 }) {
  const { user } = useAuth();
  const [entries, setEntries] = useState([]);
  const [completedOversCount, setCompletedOversCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLeaderboard = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    try {
      const data = await api.getLeaderboard(matchId);
      setEntries(Array.isArray(data?.leaderboard) ? data.leaderboard : []);
      setCompletedOversCount(Number(data?.completedOversCount) || 0);
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    let active = true;
    if (!matchId) return undefined;

    api
      .getLeaderboard(matchId)
      .then((data) => {
        if (!active) return;
        setEntries(Array.isArray(data?.leaderboard) ? data.leaderboard : []);
        setCompletedOversCount(Number(data?.completedOversCount) || 0);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load leaderboard.');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId, refreshKey]);

  return (
    <section className="content-panel leaderboard-panel" aria-label="Prediction leaderboard">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Rankings · {completedOversCount} Overs Scored</span>
          <h2>Match Leaderboard</h2>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={fetchLeaderboard}
          disabled={loading}
          aria-label="Refresh leaderboard"
        >
          <RefreshIcon size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && entries.length === 0 ? (
        <div className="skeleton-stack">
          <div className="skeleton-box" style={{ height: 48 }} />
          <div className="skeleton-box" style={{ height: 48 }} />
          <div className="skeleton-box" style={{ height: 48 }} />
        </div>
      ) : error ? (
        <div className="inline-notice inline-notice-error" role="alert">
          <strong>Could not load leaderboard</strong>
          <p>{error}</p>
        </div>
      ) : entries.length === 0 ? (
        <div className="empty-panel">
          <div className="empty-ball-icon" aria-hidden="true">#1</div>
          <h4>No predictions yet</h4>
          <p>Submit the first over prediction to appear on the match leaderboard.</p>
        </div>
      ) : (
        <div className="scorecard-table-wrap">
          <table className="scorecard-table leaderboard-table">
            <thead>
              <tr>
                <th style={{ width: 64 }}>Rank</th>
                <th style={{ textAlign: 'left' }}>Fan</th>
                <th>Pts</th>
                <th>Exact</th>
                <th>Pending</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const isMe = user && user.id === entry.userId;
                return (
                  <tr key={entry.userId} className={isMe ? 'leaderboard-row-me' : ''}>
                    <td style={{ textAlign: 'center' }}>
                      <span className={`rank-badge rank-${entry.rank <= 3 ? entry.rank : 'other'} tabular`}>
                        #{entry.rank}
                      </span>
                    </td>
                    <td className="batter-cell" style={{ textAlign: 'left' }}>
                      <strong>
                        {entry.name}
                        {isMe && <span className="me-tag">You</span>}
                      </strong>
                      <small className="tabular">
                        {entry.scoredPredictions} scored · {entry.adjacentMatches} adjacent
                      </small>
                    </td>
                    <td className="tabular leaderboard-points">{entry.totalPoints}</td>
                    <td className="tabular">{entry.exactMatches}</td>
                    <td className="tabular">{entry.pendingPredictions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
