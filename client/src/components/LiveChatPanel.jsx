import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const MAX_CHAT_LENGTH = 500;

function formatTime(isoString) {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function classifyChatError(err) {
  const msg = err?.message || 'Could not send message.';
  if (err?.status === 0) {
    return { kind: 'network', title: 'Network error', message: msg };
  }
  if (err?.status === 422) {
    return {
      kind: 'moderation',
      title: 'Message blocked by moderation',
      message: msg,
    };
  }
  if (err?.status === 429) {
    const retryAfter = err?.data?.retryAfterSeconds;
    return {
      kind: 'ratelimit',
      title: 'Slow down',
      message: retryAfter
        ? `${msg} Try again in ${retryAfter}s.`
        : msg,
    };
  }
  if (err?.status === 401 || err?.status === 403) {
    return { kind: 'auth', title: 'Fan access required', message: msg };
  }
  if (err?.status === 400) {
    return { kind: 'validation', title: 'Invalid message', message: msg };
  }
  return { kind: 'error', title: 'Message failed', message: msg };
}

export default function LiveChatPanel({ matchId, liveMessages = [], onChatSent, onOpenAuth }) {
  const { token, user, isAuthenticated } = useAuth();
  const [historyMessages, setHistoryMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const listEndRef = useRef(null);

  // Load recent approved messages in chronological order
  useEffect(() => {
    let active = true;
    if (!matchId) return undefined;

    api
      .getChatMessages(matchId, 50)
      .then((data) => {
        if (!active) return;
        setHistoryMessages(Array.isArray(data?.messages) ? data.messages : []);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || 'Failed to load chat history.');
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  // Merge history + live WebSocket messages without duplicates (chronological order)
  const messages = useMemo(() => {
    const byId = new Map();
    for (const msg of historyMessages) {
      byId.set(msg.id, msg);
    }
    for (const msg of liveMessages) {
      if (Number(msg.match_id) === Number(matchId)) {
        byId.set(msg.id, msg);
      }
    }
    return Array.from(byId.values()).sort((a, b) => a.id - b.id);
  }, [historyMessages, liveMessages, matchId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;
    setFeedback(null);

    if (!isAuthenticated || !token) {
      setFeedback({
        kind: 'auth',
        title: 'Sign in required',
        message: 'Please sign in with a fan account to post in live chat.',
      });
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setFeedback({
        kind: 'validation',
        title: 'Empty message',
        message: 'Type a message before sending.',
      });
      return;
    }

    if (trimmed.length > MAX_CHAT_LENGTH) {
      setFeedback({
        kind: 'validation',
        title: 'Message too long',
        message: `Messages must be ${MAX_CHAT_LENGTH} characters or fewer.`,
      });
      return;
    }

    setSending(true);
    try {
      const data = await api.sendChatMessage(matchId, { text: trimmed }, token);
      const saved = data?.message;
      if (saved) {
        setHistoryMessages((prev) => {
          if (prev.some((item) => item.id === saved.id)) {
            return prev;
          }
          return [...prev, saved];
        });
        onChatSent?.(saved);
      }
      setText('');
      setFeedback(null);
    } catch (err) {
      setFeedback(classifyChatError(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="content-panel chat-panel" aria-label="Live match chat">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Moderated · 5 msgs / 10s</span>
          <h2>Live Fan Chat</h2>
        </div>
        <span className="meta-pill tabular">{messages.length} msgs</span>
      </div>

      <div className="chat-messages-box" role="log" aria-live="polite">
        {loading ? (
          <div className="skeleton-stack">
            <div className="skeleton-box" style={{ height: 42 }} />
            <div className="skeleton-box" style={{ height: 42 }} />
          </div>
        ) : loadError ? (
          <div className="inline-notice inline-notice-error" role="alert">
            <strong>Could not load chat</strong>
            <p>{loadError}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <p>No messages yet. Start the match conversation!</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user && user.id === msg.user_id;
            return (
              <div
                key={msg.id}
                className={`chat-bubble ${isMine ? 'chat-bubble-mine' : ''}`}
              >
                <div className="chat-bubble-meta">
                  <strong>{isMine ? `${msg.user_name || 'You'} (You)` : msg.user_name || 'Fan'}</strong>
                  <span className="tabular">{formatTime(msg.created_at)}</span>
                </div>
                <p>{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {feedback && (
        <div
          className={`inline-notice ${
            feedback.kind === 'moderation' || feedback.kind === 'ratelimit'
              ? 'inline-notice-warn'
              : 'inline-notice-error'
          }`}
          style={{ marginTop: 12 }}
          role="alert"
        >
          <strong>{feedback.title}</strong>
          <p>{feedback.message}</p>
        </div>
      )}

      {!isAuthenticated ? (
        <div className="chat-auth-bar">
          <span>Sign in as a fan to join the live conversation.</span>
          {onOpenAuth && (
            <button type="button" className="btn-secondary" onClick={onOpenAuth}>
              Sign In
            </button>
          )}
        </div>
      ) : user?.role !== 'fan' ? (
        <div className="inline-notice inline-notice-warn" style={{ marginTop: 12 }}>
          <strong>Admin account</strong>
          <p>Live chat posting is restricted to fan accounts.</p>
        </div>
      ) : (
        <form className="chat-composer" onSubmit={handleSubmit}>
          <div className="chat-input-wrap">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Share your reaction to the match..."
              maxLength={MAX_CHAT_LENGTH}
              disabled={sending}
              aria-label="Chat message"
            />
            <span
              className={`char-counter tabular ${
                text.length >= MAX_CHAT_LENGTH ? 'char-counter-limit' : ''
              }`}
            >
              {text.length}/{MAX_CHAT_LENGTH}
            </span>
          </div>
          <button type="submit" className="btn-primary" disabled={sending || !text.trim()}>
            {sending ? 'Sending...' : 'Send'}
          </button>
        </form>
      )}
    </section>
  );
}
