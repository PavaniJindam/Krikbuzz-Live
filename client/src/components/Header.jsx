import { MenuIcon, SearchIcon, RefreshIcon, UserIcon } from './Icons.jsx';

const VIEW_META = {
  home: { title: 'Match Centre', subtitle: 'Featured Match & Live Ball-by-Ball Coverage' },
  matches: { title: 'All Matches', subtitle: 'Browse fixtures from the Krikbuzz API' },
  'match-details': { title: 'Match Centre', subtitle: 'Scorecard, commentary, predictions & AI' },
  auth: { title: 'Account', subtitle: 'Fan & admin authentication' },
};

const TAB_SUBTITLES = {
  scorecard: 'Batting, bowling & fall of wickets',
  commentary: 'Full ball-by-ball timeline & commentary',
  predictions: 'Over predictions & fan leaderboard',
  chat: 'Live fan chat & grounded Ask Match AI',
};

const WS_LABELS = {
  live: 'Live Feed',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Disconnected',
  idle: 'Standby',
};

export default function Header({
  activeView,
  activeTab = null,
  searchQuery,
  onSearchChange,
  wsStatus,
  wsLastSeq,
  onReconnectWs,
  user,
  onOpenAuth,
  isMenuOpen = false,
  onToggleMenu,
}) {
  const baseMeta = VIEW_META[activeView] || VIEW_META.home;
  const meta =
    activeView === 'match-details' && activeTab && TAB_SUBTITLES[activeTab]
      ? { ...baseMeta, subtitle: TAB_SUBTITLES[activeTab] }
      : baseMeta;
  const wsLabel = WS_LABELS[wsStatus] || 'Standby';
  const showReconnect = wsStatus === 'disconnected' || wsStatus === 'reconnecting';
  const initials = user?.name
    ? user.name
        .split(/\s+/)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="icon-btn menu-toggle-btn"
          onClick={onToggleMenu}
          aria-expanded={isMenuOpen}
          aria-controls="main-sidebar"
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          title={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          <MenuIcon size={20} />
        </button>
        <div className="topbar-heading">
          <h1>{meta.title}</h1>
          <p>{meta.subtitle}</p>
        </div>
      </div>

      <div className="topbar-right">
        <div className="search-wrap" role="search">
          <SearchIcon size={15} />
          <input
            type="search"
            className="search-input"
            placeholder="Search teams or matches..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search matches"
          />
        </div>

        <div
          className={`ws-pill ws-pill-${wsStatus}`}
          title={`WebSocket status: ${wsLabel}${wsLastSeq > 0 ? ` • Last seq #${wsLastSeq}` : ''}`}
        >
          <span className="ws-dot" />
          <span className="ws-text">{wsLabel}</span>
          {wsLastSeq > 0 && <span className="ws-seq tabular">#{wsLastSeq}</span>}
          {showReconnect && (
            <button
              type="button"
              className="ws-retry-btn"
              onClick={onReconnectWs}
              aria-label="Reconnect live stream"
              title="Reconnect now"
            >
              <RefreshIcon size={13} />
            </button>
          )}
        </div>

        <button type="button" className="profile-btn" onClick={onOpenAuth}>
          {user ? (
            <>
              <span className="avatar">{initials || 'U'}</span>
              <span className="profile-meta">
                <span className="profile-name">{user.name}</span>
                <span className={`profile-role role-${user.role}`}>{user.role}</span>
              </span>
            </>
          ) : (
            <>
              <span className="avatar avatar-guest">
                <UserIcon size={16} />
              </span>
              <span className="profile-meta">
                <span className="profile-name">Sign In</span>
                <span className="profile-role">Fan / Admin</span>
              </span>
            </>
          )}
        </button>
      </div>
    </header>
  );
}
