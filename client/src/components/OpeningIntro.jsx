import { useEffect, useState } from 'react';
import { BrandLogo } from './Icons.jsx';

const INTRO_SESSION_KEY = 'krikbuzz_intro_seen';
const INTRO_DURATION_MS = 2150;

function canShowIntro() {
  if (typeof window === 'undefined') return false;

  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) !== '1';
  } catch {
    return false;
  }
}

export default function OpeningIntro() {
  const [visible, setVisible] = useState(canShowIntro);

  useEffect(() => {
    if (!visible) return undefined;

    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage failures; intro still auto-dismisses normally.
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setVisible(false);
      }
    };

    const timer = window.setTimeout(() => {
      setVisible(false);
    }, INTRO_DURATION_MS);

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className="kb-intro"
      aria-label="Krikbuzz Live opening animation"
      onClick={() => setVisible(false)}
    >
      {/* Stadium atmosphere & floodlight beams */}
      <div className="kb-intro-stadium" aria-hidden="true">
        <div className="kb-intro-sky" />
        <div className="kb-intro-beam kb-intro-beam-left" />
        <div className="kb-intro-beam kb-intro-beam-right" />
        <div className="kb-intro-lamp kb-intro-lamp-left" />
        <div className="kb-intro-lamp kb-intro-lamp-right" />
        <div className="kb-intro-bowl" />
        <div className="kb-intro-turf" />
        <div className="kb-intro-pitch" />
      </div>

      {/* Ball flight, seam spin & stumps impact */}
      <div className="kb-intro-stage" aria-hidden="true">
        <div className="kb-intro-ball-trail" />

        <div className="kb-intro-ball-wrap">
          <svg
            className="kb-intro-ball"
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <radialGradient id="kb-ball-grad" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#f87171" />
                <stop offset="38%" stopColor="#dc2626" />
                <stop offset="82%" stopColor="#7f1d1d" />
                <stop offset="100%" stopColor="#450a0a" />
              </radialGradient>
            </defs>
            <circle cx="24" cy="24" r="21" fill="url(#kb-ball-grad)" />
            <circle cx="24" cy="24" r="20.5" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
            <path
              d="M9 14C17 20 27 28 39 34"
              stroke="#ecfdf5"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeDasharray="3.2 2.4"
            />
            <path
              d="M11 11C19 17 29 25 40 31"
              stroke="rgba(74,222,128,0.85)"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeDasharray="2 3"
            />
            <ellipse cx="16" cy="14" rx="6" ry="3.2" fill="rgba(255,255,255,0.22)" transform="rotate(-28 16 14)" />
          </svg>
        </div>

        <div className="kb-intro-impact-ring" />
        <div className="kb-intro-spark kb-intro-spark-1" />
        <div className="kb-intro-spark kb-intro-spark-2" />
        <div className="kb-intro-spark kb-intro-spark-3" />
        <div className="kb-intro-spark kb-intro-spark-4" />

        <div className="kb-intro-wickets">
          <span className="kb-intro-bail kb-intro-bail-left" />
          <span className="kb-intro-bail kb-intro-bail-right" />
          <span className="kb-intro-stump kb-intro-stump-left" />
          <span className="kb-intro-stump kb-intro-stump-mid" />
          <span className="kb-intro-stump kb-intro-stump-right" />
        </div>
      </div>

      {/* Brand reveal */}
      <div className="kb-intro-brand">
        <div className="kb-intro-logo-wrap">
          <BrandLogo size={54} />
        </div>
        <h1 className="kb-intro-wordmark">
          KRIKBUZZ <span>LIVE</span>
        </h1>
        <div className="kb-intro-underline" aria-hidden="true" />
        <span className="kb-intro-tag">MATCH CENTRE</span>
      </div>

      <button
        type="button"
        className="kb-intro-skip"
        onClick={(event) => {
          event.stopPropagation();
          setVisible(false);
        }}
      >
        Skip
      </button>
    </div>
  );
}
