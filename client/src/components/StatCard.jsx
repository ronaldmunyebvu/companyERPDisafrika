import { percentChange } from '../format.js';
import Icon from './Icons.jsx';

export default function StatCard({
  label,
  value,
  icon,
  tone = 'neutral',
  current,
  previous,
  invert = false,
  footnote = 'vs previous period',
  hideDelta = false,
}) {
  const change =
    hideDelta || previous === null || previous === undefined
      ? null
      : percentChange(current, previous);

  const isGood = change === null ? null : invert ? change <= 0 : change >= 0;

  return (
    <article className={`stat-card tone-${tone}`}>
      <div className="stat-top">
        <span className="stat-icon">
          <Icon name={icon} size={20} />
        </span>
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      <div className="stat-foot">
        {change === null ? (
          <span className="muted">{hideDelta ? footnote : 'No previous data'}</span>
        ) : (
          <>
            <span className={`delta ${isGood ? 'good' : 'bad'}`}>
              <Icon name={change >= 0 ? 'arrowUp' : 'arrowDown'} size={13} />
              {Math.abs(change).toFixed(1)}%
            </span>
            <span className="muted">{footnote}</span>
          </>
        )}
      </div>
    </article>
  );
}
