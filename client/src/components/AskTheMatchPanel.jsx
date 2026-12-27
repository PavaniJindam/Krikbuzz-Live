import { useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const MAX_QUESTION_LENGTH = 300;

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many extras have been conceded?',
  'What is the current run rate?',
];

function classifyAskError(err) {
  const msg = err?.message || 'Could not get an answer right now.';
  if (err?.status === 0) {
    return { kind: 'network', title: 'Network error', message: msg };
  }
  if (err?.status === 400) {
    return { kind: 'validation', title: 'Invalid question', message: msg };
  }
  if (err?.status === 401 || err?.status === 403) {
    return { kind: 'auth', title: 'Fan access required', message: msg };
  }
  return { kind: 'error', title: 'Request failed', message: msg };
}

function getSourceLabel(source) {
  if (source === 'ai') return 'Grounded AI';
  if (source === 'guard_unsupported') return 'Unavailable';
  if (source === 'guard_injection') return 'Blocked Prompt';
  return 'Match Stats';
}

export default function AskTheMatchPanel({ match, onOpenAuth }) {
  const { token, user, isAuthenticated } = useAuth();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const submittingRef = useRef(false);

  async function submitQuestion(rawText) {
    if (loading || submittingRef.current) return;
    setError(null);

    if (!isAuthenticated || !token) {
      setError({
        kind: 'auth',
        title: 'Sign in required',
        message: 'Please sign in with a fan account to ask questions about this match.',
      });
      return;
    }

    const trimmed = rawText.trim();
    if (trimmed.length < 2) {
      setError({
        kind: 'validation',
        title: 'Question too short',
        message: 'Please enter at least 2 characters.',
      });
      return;
    }

    submittingRef.current = true;
    setQuestion('');
    setLoading(true);
    try {
      const data = await api.askMatch(match.id, { question: trimmed }, token);
      setResult({
        question: trimmed,
        answer: data.answer,
        asOfSeq: data.asOfSeq,
        source: data.source,
        cached: Boolean(data.cached),
        citations: data.citations || null,
      });
    } catch (err) {
      setError(classifyAskError(err));
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  const handleFormSubmit = (event) => {
    event.preventDefault();
    submitQuestion(question);
  };

  const isUnavailable =
    result &&
    (result.source === 'guard_unsupported' ||
      /cannot answer that question/i.test(result.answer || ''));

  return (
    <section className="content-panel ask-panel" aria-label="Ask the Match AI">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Grounded Q&amp;A · Stored Match Data</span>
          <h2>Ask the Match</h2>
        </div>
        <span className="meta-pill">SEQ #{match?.last_seq ?? 0}</span>
      </div>

      {!isAuthenticated ? (
        <div className="empty-panel">
          <div className="empty-ball-icon" aria-hidden="true">AI</div>
          <h4>Sign in to ask about this match</h4>
          <p>Ask factual questions answered strictly from persisted match and delivery data.</p>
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
          <strong>Admin account</strong>
          <p>Ask the Match is restricted to fan accounts. Sign in as a fan to ask questions.</p>
        </div>
      ) : (
        <div className="ask-body">
          <form className="ask-form" onSubmit={handleFormSubmit}>
            <input
              type="text"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                setError(null);
              }}
              placeholder="e.g., Who is the top scorer?"
              maxLength={MAX_QUESTION_LENGTH}
              disabled={loading}
              aria-label="Ask a question about the match"
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || question.trim().length < 2}
            >
              {loading ? 'Thinking...' : 'Ask'}
            </button>
          </form>

          <div className="ask-suggestions" role="group" aria-label="Suggested questions">
            {SUGGESTED_QUESTIONS.map((item) => (
              <button
                key={item}
                type="button"
                className="suggestion-chip"
                disabled={loading}
                onClick={() => {
                  submitQuestion(item);
                }}
              >
                {item}
              </button>
            ))}
          </div>

          {error && (
            <div className="inline-notice inline-notice-error" role="alert">
              <strong>{error.title}</strong>
              <p>{error.message}</p>
            </div>
          )}

          {loading && (
            <div className="ask-loading-card" aria-busy="true">
              <div className="skeleton-box" style={{ height: 18, width: '55%', marginBottom: 8 }} />
              <div className="skeleton-box" style={{ height: 14, width: '90%' }} />
            </div>
          )}

          {result && (
            <article
              className={`ask-answer-card ${isUnavailable ? 'ask-answer-unavailable' : ''}`}
              aria-live="polite"
            >
              <div className="ask-answer-head">
                <span className="ask-q-label">Q: {result.question}</span>
                <div className="ask-answer-badges">
                  <span className={`meta-pill ${isUnavailable ? 'pill-warn' : 'pill-accent'}`}>
                    {getSourceLabel(result.source)}
                  </span>
                  {result.cached && <span className="meta-pill">Cached</span>}
                </div>
              </div>
              <p className="ask-answer-text">{result.answer}</p>
              <div className="ask-answer-foot tabular">
                {result.asOfSeq !== null && result.asOfSeq !== undefined && (
                  <span>As of seq #{result.asOfSeq}</span>
                )}
                {result.citations?.overs && (
                  <span>
                    Innings {result.citations.innings} · {result.citations.overs} ov (
                    {result.citations.deliveriesAnalyzed} deliveries)
                  </span>
                )}
              </div>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
