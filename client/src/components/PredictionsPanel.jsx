import { useState, useMemo } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const BUCKETS = [
  { value: '0-5', label: '0–5', desc: 'Quiet over' },
  { value: '6-10', label: '6–10', desc: 'Steady flow' },
  { value: '11+', label: '11+', desc: 'Big over' },
];

function getDefaultTarget(match, balls) {
  if (!match) return { innings: 1, over: 1 };
  const innings = match.innings === 2 ? 2 : 1;
  const completedOvers = Math.floor((Number(match.legal_balls) || 0) / 6);
  const currentOverNum = completedOvers + 1;
  const ballsIntoCurrentOver = (Number(match.legal_balls) || 0) % 6;
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const overAlreadyStarted =
    ballsIntoCurrentOver > 0 ||
    (lastBall && lastBall.innings === innings && lastBall.over_num === currentOverNum);

  const nextOver = Math.min(
    match.overs_limit || 20,
    overAlreadyStarted ? currentOverNum + 1 : currentOverNum
  );
  return { innings, over: nextOver };
}

function classifySubmitError(err) {
  const msg = err?.message || 'Could not submit prediction.';
  if (err?.status === 0) {
    return { kind: 'network', title: 'Network error', message: msg };
  }
  if (err?.status === 409) {
    const isDuplicate = /already submitted|duplicate/i.test(msg);
    return {
      kind: isDuplicate ? 'duplicate' : 'locked',
      title: isDuplicate ? 'Duplicate prediction' : 'Over locked',
      message: msg,
    };
  }
  if (err?.status === 400) {
    return { kind: 'validation', title: 'Invalid prediction', message: msg };
  }
  if (err?.status === 401 || err?.status === 403) {
    return { kind: 'auth', title: 'Fan access required', message: msg };
  }
  return { kind: 'error', title: 'Submission failed', message: msg };
}

export default function PredictionsPanel({
  match,
  balls = [],
  onPredictionSubmitted,
  onOpenAuth,
}) {
  const { token, user, isAuthenticated } = useAuth();
  const defaultTarget = useMemo(() => getDefaultTarget(match, balls), [match, balls]);

  const [innings, setInnings] = useState(() => defaultTarget.innings);
  const [over, setOver] = useState(() => String(defaultTarget.over));
  const [bucket, setBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', kind?, title, message }

  const matchCompleted = match?.status === 'completed';

  const handleUseNextOpen = () => {
    setInnings(defaultTarget.innings);
    setOver(String(defaultTarget.over));
    setFeedback(null);
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    if (!isAuthenticated || !token) {
      setFeedback({
        type: 'error',
        kind: 'auth',
        title: 'Sign in required',
        message: 'Please sign in with a fan account to submit predictions.',
      });
      return;
    }

    const parsedOver = Number(over);
    if (!Number.isInteger(parsedOver) || parsedOver < 1 || parsedOver > (match?.overs_limit || 20)) {
      setFeedback({
        type: 'error',
        kind: 'validation',
        title: 'Invalid over',
        message: `Over must be a whole number between 1 and ${match?.overs_limit || 20}.`,
      });
      return;
    }

    if (!['0-5', '6-10', '11+'].includes(bucket)) {
      setFeedback({
        type: 'error',
        kind: 'validation',
        title: 'Select a bucket',
        message: 'Please choose 0-5, 6-10, or 11+ runs.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.submitPrediction(
        match.id,
        {
          innings: Number(innings),
          over: parsedOver,
          bucket,
        },
        token
      );
      const saved = data?.prediction;
      setFeedback({
        type: 'success',
        title: 'Prediction locked in',
        message: `Saved ${saved?.bucket || bucket} runs for Innings ${saved?.innings || innings}, Over ${saved?.over || parsedOver}.`,
      });
      onPredictionSubmitted?.(saved);
    } catch (err) {
      const classified = classifySubmitError(err);
      setFeedback({
        type: 'error',
        ...classified,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="content-panel prediction-panel" aria-label="Over predictions">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Fan Game · Scoring Rules</span>
          <h2>Predict Over Runs</h2>
        </div>
        <span className="meta-pill">10 Exact · 3 Adjacent</span>
      </div>

      {!isAuthenticated ? (
        <div className="empty-panel">
          <div className="empty-ball-icon" aria-hidden="true">10</div>
          <h4>Sign in to make predictions</h4>
          <p>Only authenticated fans can predict over run buckets and climb the match leaderboard.</p>
          {onOpenAuth && (
            <button
              type="button"
              className="btn-primary"
              style={{ marginTop: 16 }}
              onClick={onOpenAuth}
            >
              Sign In / Sign Up
            </button>
          )}
        </div>
      ) : user?.role !== 'fan' ? (
        <div className="inline-notice inline-notice-warn">
          <strong>Admin account detected</strong>
          <p>Predictions are restricted to fan accounts. Sign in as a fan to submit picks.</p>
        </div>
      ) : (
        <form className="prediction-form" onSubmit={handleSubmit}>
          <div className="prediction-controls-row">
            <label className="field-group">
              <span>Innings</span>
              <select
                value={innings}
                onChange={(e) => {
                  setInnings(Number(e.target.value));
                  setFeedback(null);
                }}
                disabled={submitting || matchCompleted}
              >
                <option value={1}>Innings 1 ({match.innings === 1 ? match.batting_team : match.bowling_team})</option>
                <option value={2}>Innings 2 ({match.innings === 2 ? match.batting_team : match.bowling_team})</option>
              </select>
            </label>

            <label className="field-group">
              <span>Over (1–{match.overs_limit})</span>
              <div className="over-input-wrap">
                <input
                  type="number"
                  min={1}
                  max={match.overs_limit}
                  step={1}
                  value={over}
                  onChange={(e) => {
                    setOver(e.target.value);
                    setFeedback(null);
                  }}
                  disabled={submitting || matchCompleted}
                  required
                />
                <button
                  type="button"
                  className="btn-link-subtle"
                  onClick={handleUseNextOpen}
                  disabled={submitting || matchCompleted}
                  title="Jump to the next open over"
                >
                  Next open
                </button>
              </div>
            </label>
          </div>

          <div className="field-group">
            <span>Select Run Bucket</span>
            <div className="bucket-grid" role="radiogroup" aria-label="Run prediction bucket">
              {BUCKETS.map((item) => {
                const isSelected = bucket === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`bucket-btn ${isSelected ? 'bucket-btn-active' : ''}`}
                    onClick={() => {
                      setBucket(item.value);
                      setFeedback(null);
                    }}
                    disabled={submitting || matchCompleted}
                  >
                    <strong className="tabular">{item.label}</strong>
                    <small>{item.desc}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {matchCompleted && (
            <div className="inline-notice inline-notice-warn">
              <strong>Match completed</strong>
              <p>All predictions are locked for this finished match.</p>
            </div>
          )}

          {feedback && (
            <div
              className={`inline-notice ${
                feedback.type === 'success'
                  ? 'inline-notice-success'
                  : feedback.kind === 'locked' || feedback.kind === 'duplicate'
                    ? 'inline-notice-warn'
                    : 'inline-notice-error'
              }`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              <strong>{feedback.title}</strong>
              <p>{feedback.message}</p>
            </div>
          )}

          <button
            type="submit"
            className="btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || matchCompleted}
          >
            {submitting ? 'Submitting prediction...' : 'Submit Prediction'}
          </button>

          <p className="prediction-hint">
            One prediction per fan per over. Predictions lock server-side as soon as the over starts.
          </p>
        </form>
      )}
    </section>
  );
}
