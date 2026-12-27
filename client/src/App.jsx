import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api/client.js';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { useMatchSocket } from './hooks/useMatchSocket.js';
import { getMatchHeadline, getTeamMeta } from './utils/cricket.js';
import Sidebar from './components/Sidebar.jsx';
import Header from './components/Header.jsx';
import FeaturedScoreboard from './components/FeaturedScoreboard.jsx';
import BallFeed from './components/BallFeed.jsx';
import MatchDetails from './components/MatchDetails.jsx';
import {
  ArrowRightIcon,
  BrandLogo,
  LogOutIcon,
  RefreshIcon,
} from './components/Icons.jsx';
import './App.css';

function MatchCard({ match, isSelected, onSelect }) {
  const teamA = getTeamMeta(match.team_a);
  const teamB = getTeamMeta(match.team_b);
  const headline = getMatchHeadline(match);

  const getTeamScoreText = (teamName) => {
    if (match.batting_team === teamName) {
      return `${match.runs}/${match.wickets} (${match.overs})`;
    }
    if (
      match.first_innings_runs !== null &&
      match.first_innings_runs !== undefined &&
      match.bowling_team === teamName
    ) {
      return `${match.first_innings_runs}/${match.first_innings_wickets} (${match.first_innings_overs})`;
    }
    return match.status === 'upcoming' ? 'Yet to bat' : 'Bowling';
  };

  return (
    <button
      type="button"
      className={`match-card ${isSelected ? 'match-card-selected' : ''}`}
      onClick={() => onSelect(match.id)}
    >
      <div className="match-card-top">
        <span className={`status-pill status-pill-${match.status}`}>
          {match.status === 'live' && <span className="pulse-dot" />}
          {match.status === 'live' ? 'Live Demo' : match.status === 'completed' ? 'Final' : 'Upcoming'}
        </span>
        <span className="match-card-format tabular">T{match.overs_limit} · Demo</span>
      </div>

      <h3 className="match-card-title">{match.title}</h3>

      <div className="match-card-teams">
        <div className="match-card-team-row">
          <span className="match-card-team-id">
            <span
              className="team-badge"
              style={{ color: teamA.accent, background: teamA.bg, borderColor: `${teamA.accent}44` }}
            >
              {teamA.code}
            </span>
            {match.team_a}
          </span>
          <span
            className={`tabular ${
              match.batting_team === match.team_a || match.first_innings_runs !== null
                ? 'match-card-team-score'
                : 'match-card-team-muted'
            }`}
          >
            {getTeamScoreText(match.team_a)}
          </span>
        </div>

        <div className="match-card-team-row">
          <span className="match-card-team-id">
            <span
              className="team-badge"
              style={{ color: teamB.accent, background: teamB.bg, borderColor: `${teamB.accent}44` }}
            >
              {teamB.code}
            </span>
            {match.team_b}
          </span>
          <span
            className={`tabular ${
              match.batting_team === match.team_b || match.first_innings_runs !== null
                ? 'match-card-team-score'
                : 'match-card-team-muted'
            }`}
          >
            {getTeamScoreText(match.team_b)}
          </span>
        </div>
      </div>

      <div className="match-card-footer">
        <span>{headline}</span>
        <span className="match-card-cta">
          Open <ArrowRightIcon size={13} />
        </span>
      </div>
    </button>
  );
}

function AuthPage({ user, onLogout }) {
  const { login, signup } = useAuth();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your name.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await signup({ name, email, password });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (user) {
    const initials = user.name
      ? user.name
          .split(/\s+/)
          .map((p) => p[0])
          .join('')
          .slice(0, 2)
          .toUpperCase()
      : 'U';

    return (
      <section className="content-panel auth-panel">
        <div className="account-card-head">
          <div className="account-avatar-lg">{initials}</div>
          <div>
            <span className="eyebrow">Signed In</span>
            <h2>{user.name}</h2>
            <p className="muted-copy">Krikbuzz Live member</p>
          </div>
        </div>

        <div className="account-rows">
          <div className="account-row">
            <span>Email</span>
            <strong>{user.email}</strong>
          </div>
          <div className="account-row">
            <span>Role</span>
            <strong className={`profile-role role-${user.role}`}>{user.role}</strong>
          </div>
        </div>

        <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={onLogout}>
          <LogOutIcon size={16} />
          <span>Sign out</span>
        </button>
      </section>
    );
  }

  return (
    <section className="content-panel auth-panel">
      <div className="auth-header">
        <div className="auth-logo-wrap">
          <BrandLogo size={44} />
        </div>
        <span className="eyebrow" style={{ display: 'block' }}>
          Krikbuzz Live
        </span>
        <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p>Sign in to access live match updates and your profile.</p>
      </div>

      <div className="auth-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={mode === 'login'}
          className={mode === 'login' ? 'auth-tab active' : 'auth-tab'}
          onClick={() => {
            setMode('login');
            setError('');
          }}
          type="button"
        >
          Login
        </button>
        <button
          role="tab"
          aria-selected={mode === 'signup'}
          className={mode === 'signup' ? 'auth-tab active' : 'auth-tab'}
          onClick={() => {
            setMode('signup');
            setError('');
          }}
          type="button"
        >
          Sign Up
        </button>
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        {mode === 'signup' && (
          <label>
            Full name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name"
              required
            />
          </label>
        )}

        <label>
          Email address
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </label>

        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            required
            minLength={6}
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
        </button>
      </form>
    </section>
  );
}

function Dashboard() {
  const { user, logout } = useAuth();

  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(null);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [activeView, setActiveView] = useState('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [highlightedSeq, setHighlightedSeq] = useState(null);
  const [liveChatMessages, setLiveChatMessages] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    let active = true;

    api
      .getMatches()
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : data.matches || [];
        setMatches(list);

        if (list.length > 0) {
          setSelectedMatchId((current) =>
            current && list.some((item) => item.id === current) ? current : list[0].id
          );
        }
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedMatchId) return undefined;

    Promise.all([
      api.getMatch(selectedMatchId),
      api.getMatchBalls(selectedMatchId, 0),
    ])
      .then(([matchData, ballData]) => {
        if (!active) return;
        setMatch(matchData.match || matchData);
        setBalls(ballData.balls || []);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      });

    return () => {
      active = false;
    };
  }, [selectedMatchId]);

  const handleBallEvent = useCallback(
    (event) => {
      const newBall = event.ball;

      setBalls((previous) => {
        if (previous.some((ball) => ball.seq === newBall.seq)) {
          return previous;
        }
        return [...previous, newBall];
      });

      setHighlightedSeq(newBall.seq);

      api
        .getMatch(selectedMatchId)
        .then((data) => {
          const updated = data.match || data;
          setMatch(updated);
          setMatches((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
        })
        .catch(() => {});
    },
    [selectedMatchId]
  );

  const appendChatMessage = useCallback((message) => {
    if (!message || !message.id) return;
    setLiveChatMessages((prev) => {
      if (prev.some((item) => item.id === message.id)) {
        return prev;
      }
      return [...prev, message];
    });
  }, []);

  const handleChatEvent = useCallback(
    (event) => {
      if (event?.message) {
        appendChatMessage(event.message);
      }
    },
    [appendChatMessage]
  );

  const socket = useMatchSocket({
    matchId: selectedMatchId,
    initialSeq: match?.last_seq || 0,
    enabled: Boolean(selectedMatchId),
    onBallEvent: handleBallEvent,
    onChatEvent: handleChatEvent,
  });

  const filteredMatches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return matches.filter((item) => {
      const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
      if (!matchesStatus) return false;
      if (!query) return true;
      return `${item.title} ${item.team_a} ${item.team_b}`.toLowerCase().includes(query);
    });
  }, [matches, searchQuery, statusFilter]);

  const handleNavigate = (view) => {
    setActiveView(view);
    setMenuOpen(false);
  };

  const handleSelectMatch = (id) => {
    setSelectedMatchId(id);
    setActiveView('match-details');
    setMenuOpen(false);
  };

  const handleRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return;
    }

    refreshInFlightRef.current = true;
    setRefreshing(true);

    try {
      const listData = await api.getMatches();
      const list = Array.isArray(listData) ? listData : listData.matches || [];
      setMatches(list);

      const targetMatchId =
        selectedMatchId && list.some((item) => item.id === selectedMatchId)
          ? selectedMatchId
          : list[0]?.id ?? null;

      if (targetMatchId !== selectedMatchId) {
        setSelectedMatchId(targetMatchId);
      }

      if (targetMatchId) {
        const [matchData, ballData] = await Promise.all([
          api.getMatch(targetMatchId),
          api.getMatchBalls(targetMatchId, 0),
        ]);

        const latestMatch = matchData.match || matchData;
        const latestBalls = Array.isArray(ballData?.balls) ? ballData.balls : [];

        setMatch(latestMatch);
        setBalls(latestBalls);
        setMatches((prev) =>
          prev.map((item) => (item.id === latestMatch.id ? latestMatch : item))
        );
      } else {
        setMatch(null);
        setBalls([]);
      }

      setError('');
    } catch (err) {
      setError(
        err?.message
          ? `Failed to refresh scores: ${err.message}`
          : 'Failed to refresh scores. Please try again.'
      );
    } finally {
      refreshInFlightRef.current = false;
      setRefreshing(false);
      setLoading(false);
    }
  }, [selectedMatchId]);

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        matches={matches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={handleSelectMatch}
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        user={user}
      />

      <main className="main-content">
        <Header
          activeView={activeView}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          wsStatus={socket.status}
          wsLastSeq={socket.lastSeq}
          onReconnectWs={socket.reconnectNow}
          user={user}
          onOpenAuth={() => setActiveView('auth')}
          onOpenMenu={() => setMenuOpen(true)}
        />

        <div className="page-content">
          {error && (
            <div className="error-panel" role="alert">
              <div>
                <strong>Connection problem</strong>
                <p>{error}</p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                <span className={refreshing ? 'icon-spin' : ''}>
                  <RefreshIcon size={14} />
                </span>
                <span>{refreshing ? 'Refreshing...' : 'Try again'}</span>
              </button>
            </div>
          )}

          {activeView === 'match-details' && match ? (
            <MatchDetails
              match={match}
              balls={balls}
              highlightedSeq={highlightedSeq}
              liveChatMessages={liveChatMessages}
              onChatSent={appendChatMessage}
              onBack={() => setActiveView('home')}
              onOpenAuth={() => setActiveView('auth')}
            />
          ) : activeView === 'auth' ? (
            <AuthPage
              user={user}
              onLogout={() => {
                logout();
                setActiveView('home');
              }}
            />
          ) : activeView === 'matches' ? (
            <>
              <section className="welcome-row">
                <div>
                  <span className="eyebrow">Fixtures</span>
                  <h2>All Matches</h2>
                  <p>Browse live, upcoming, and completed demo fixtures from the API.</p>
                </div>
                <button
                  type="button"
                  className="refresh-button"
                  onClick={handleRefresh}
                  disabled={refreshing}
                  aria-busy={refreshing}
                >
                  <span className={refreshing ? 'icon-spin' : ''}>
                    <RefreshIcon size={15} />
                  </span>
                  <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                </button>
              </section>

              <div className="filter-pills" role="group" aria-label="Filter matches by status">
                {['all', 'live', 'upcoming', 'completed'].map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`filter-pill ${statusFilter === status ? 'filter-pill-active' : ''}`}
                    onClick={() => setStatusFilter(status)}
                  >
                    {status === 'all' ? 'All Matches' : status.charAt(0).toUpperCase() + status.slice(1)}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="skeleton-stack">
                  <div className="skeleton-box skeleton-panel" />
                  <div className="skeleton-box skeleton-panel" />
                </div>
              ) : filteredMatches.length > 0 ? (
                <div className="match-cards-grid">
                  {filteredMatches.map((item) => (
                    <MatchCard
                      key={item.id}
                      match={item}
                      isSelected={selectedMatchId === item.id}
                      onSelect={handleSelectMatch}
                    />
                  ))}
                </div>
              ) : (
                <section className="content-panel">
                  <div className="empty-panel">
                    <div className="empty-ball-icon" aria-hidden="true">0</div>
                    <h4>No matching fixtures found</h4>
                    <p>Try clearing your search filter or check back once more matches are added.</p>
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              <section className="welcome-row">
                <div>
                  <span className="eyebrow">Krikbuzz Live · Demo Broadcast</span>
                  <h2>Cricket, ball by ball.</h2>
                  <p>Follow every delivery as the featured demo match unfolds in real time.</p>
                </div>
                <button
                  type="button"
                  className="refresh-button"
                  onClick={handleRefresh}
                  disabled={refreshing}
                  aria-busy={refreshing}
                >
                  <span className={refreshing ? 'icon-spin' : ''}>
                    <RefreshIcon size={15} />
                  </span>
                  <span>{refreshing ? 'Refreshing...' : 'Refresh scores'}</span>
                </button>
              </section>

              {loading ? (
                <div className="skeleton-stack">
                  <div className="skeleton-box skeleton-hero" />
                  <div className="skeleton-box skeleton-panel" />
                </div>
              ) : (
                <>
                  {match ? (
                    <FeaturedScoreboard
                      match={match}
                      balls={balls}
                      onOpenDetails={() => setActiveView('match-details')}
                    />
                  ) : (
                    <section className="content-panel">
                      <div className="empty-panel">
                        <div className="empty-ball-icon" aria-hidden="true">KB</div>
                        <h4>No matches available yet</h4>
                        <p>Start the backend and seed a demo match to populate the Match Centre.</p>
                      </div>
                    </section>
                  )}

                  <div className="dashboard-grid">
                    <section className="content-panel">
                      <div className="section-heading">
                        <div>
                          <span className="eyebrow">Live Updates</span>
                          <h2>Ball-by-ball commentary</h2>
                        </div>
                        <div className="section-heading-actions">
                          <span className="demo-label">Demo Data</span>
                          {match && (
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => setActiveView('match-details')}
                            >
                              Full Scorecard
                            </button>
                          )}
                        </div>
                      </div>
                      <BallFeed
                        balls={balls}
                        limit={10}
                        highlightedSeq={highlightedSeq}
                      />
                    </section>

                    <section className="content-panel">
                      <div className="section-heading">
                        <div>
                          <span className="eyebrow">Fixtures</span>
                          <h2>Available matches</h2>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setActiveView('matches')}
                        >
                          View all
                        </button>
                      </div>

                      {filteredMatches.length > 0 ? (
                        <div className="match-cards-stack">
                          {filteredMatches.map((item) => (
                            <MatchCard
                              key={item.id}
                              match={item}
                              isSelected={selectedMatchId === item.id}
                              onSelect={handleSelectMatch}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="empty-panel">
                          <p>No matching fixtures found.</p>
                        </div>
                      )}
                    </section>
                  </div>
                </>
              )}
            </>
          )}

          <footer className="app-footer">
            <span>Krikbuzz Live · Match Centre</span>
            <span>Demonstration match data from backend API — not an official live cricket feed.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Dashboard />
    </AuthProvider>
  );
}
