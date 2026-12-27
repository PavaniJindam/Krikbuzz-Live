import {
  BrandLogo,
  HomeIcon,
  TrophyIcon,
  UserIcon,
  CloseIcon,
  RadioIcon,
} from './Icons.jsx';
import { MATCH_FEATURES } from '../utils/features.js';
import { getTeamMeta } from '../utils/cricket.js';

export default function Sidebar({
  activeView,
  activeFeatureId,
  onNavigate,
  onOpenFeature,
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

      <aside
        id="main-sidebar"
        className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}
        aria-label="Main navigation"
      >
        <div className="sidebar-brand">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              onNavigate('home');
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
            className="icon-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
            title="Close navigation menu"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          <span className="sidebar-section-label">Navigation</span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'nav-item-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onNavigate(item.id);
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

        <nav className="sidebar-feature-nav" aria-label="Match Centre features">
          <span className="sidebar-section-label">Match Centre</span>
          <div className="sidebar-feature-list">
            {MATCH_FEATURES.map((feature) => {
              const Icon = feature.icon;
              const isActive =
                activeView === 'match-details' && activeFeatureId === feature.id;
              return (
                <button
                  key={feature.id}
                  type="button"
                  className={`nav-item nav-feature-item ${
                    isActive ? 'nav-item-active' : ''
                  }`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    onOpenFeature?.(feature);
                  }}
                >
                  <span
                    className="nav-feature-icon"
                    style={{
                      color: feature.accent,
                      background: feature.accentBg,
                    }}
                  >
                    <Icon size={15} />
                  </span>
                  <span>{feature.label}</span>
                </button>
              );
            })}
          </div>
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
      </aside>
    </>
  );
}
