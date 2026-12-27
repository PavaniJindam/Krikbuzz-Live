import { getDeliveryBadge, getDeliveryDescription } from '../utils/cricket.js';

export default function BallFeed({
  balls = [],
  limit = 10,
  highlightedSeq = null,
  emptyTitle = 'No deliveries recorded yet',
  emptyCopy = 'Once deliveries are simulated or replayed by the backend, ball-by-ball updates will appear here in real time.',
}) {
  const displayed = limit ? [...balls].reverse().slice(0, limit) : [...balls].reverse();

  if (displayed.length === 0) {
    return (
      <div className="empty-panel">
        <div className="empty-ball-icon" aria-hidden="true">0.0</div>
        <h4>{emptyTitle}</h4>
        <p>{emptyCopy}</p>
      </div>
    );
  }

  return (
    <div className="ball-feed">
      {displayed.map((ball) => {
        const badge = getDeliveryBadge(ball);
        const isHighlighted = highlightedSeq === ball.seq;
        const overLabel = `${ball.over_num - 1}.${ball.ball_in_over}`;

        return (
          <article
            key={ball.seq}
            className={`ball-row ${isHighlighted ? 'ball-row-flash' : ''} ${
              ball.is_wicket ? 'ball-row-wicket' : ''
            }`}
          >
            <div className="ball-row-left">
              <span className={`ball-chip ball-${badge.variant}`} title={badge.title}>
                {badge.label}
              </span>
              <div className="ball-over-col tabular">
                <span className="ball-over">{overLabel}</span>
                <span className="ball-seq">#{ball.seq}</span>
              </div>
            </div>

            <div className="ball-row-body">
              <div className="ball-matchup-line">
                <strong>{ball.bowler}</strong> to <strong>{ball.batter}</strong>
                <span className="inn-tag">Inn {ball.innings}</span>
                {!ball.is_legal && <span className="extra-tag">Extra Ball</span>}
              </div>
              <p className="ball-desc">{ball.ai_commentary || getDeliveryDescription(ball)}</p>
            </div>

            <div className="ball-row-runs tabular">
              <span>{ball.total_runs}</span>
              <small>{ball.total_runs === 1 ? 'run' : 'runs'}</small>
            </div>
          </article>
        );
      })}
    </div>
  );
}
