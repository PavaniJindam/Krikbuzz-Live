import { BrandLogo, HomeIcon, TrophyIcon, UserIcon, CloseIcon, RadioIcon, InfoIcon } from './Icons.jsx';
import { getTeamMeta } from '../utils/cricket.js';

export default function Sidebar({
  activeView,
  onNavigate,
  matches,
  selectedMatchId,
  onSelectMatch,
  isOpen,
  onClose,
  user,
}) {
  const navItems = [
    { id: 'home', label: 'Home', icon: HomeIcon },
    { id: 'matches', label: 'Matches', icon: TrophyIcon, badge: matches.length || null },
    { id: 'auth', label: user ? 'Account' : 'Login', icon: UserIcon },
  ];

  return (
    <>
      {isOpen && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}

      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              onNavigate('home');
              onClose();
            }}
          >
            <BrandLogo size={36} />
            <div className="brand-copy">
              <span className="brand-title">
                Krikbuzz <span>Live</span>
              </span>
              <span className="brand-sub">Match Centre</span>
            </div>
          </button>
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <span className="sidebar-section-label">Navigation</span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeView === item.id ||
              (activeView === 'match-details' && item.id === 'matches');
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'nav-item-active' : ''}`}
                onClick={() => {
                  onNavigate(item.id);
                  onClose();
                }}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge !== null && item.badge !== undefined && (
                  <span className="nav-badge">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        {matches.length > 0 && (
          <div className="sidebar-matches">
            <span className="sidebar-section-label">
              <RadioIcon size={13} />
              Quick Match Jump
            </span>
            <div className="quick-match-list">
              {matches.slice(0, 5).map((match) => {
                const a = getTeamMeta(match.team_a);
                const b = getTeamMeta(match.team_b);
                const isSelected = selectedMatchId === match.id && activeView === 'match-details';
                return (
                  <button
                    key={match.id}
                    type="button"
                    className={`quick-match-item ${isSelected ? 'quick-match-active' : ''}`}
                    onClick={() => {
                      onSelectMatch(match.id);
                      onClose();
                    }}
                  >
                    <div className="quick-match-top">
                      <span className="quick-match-teams">
                        {a.code} vs {b.code}
                      </span>
                      <span className={`mini-status mini-status-${match.status}`}>
                        {match.status}
                      </span>
                    </div>
                    <span className="quick-match-score tabular">
                      {match.runs}/{match.wickets} ({match.overs})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="sidebar-footer">
          <div className="demo-notice-card">
            <div className="demo-notice-head">
              <InfoIcon size={14} />
              <span>Demo Broadcast Mode</span>
            </div>
            <p>
              Scores shown here come from the backend demo dataset and simulator, not an actual
              live cricket match.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
