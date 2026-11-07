import { formatMoney, formatNumber } from '../format.js';

export default function CategoryBreakdown({ rows, currency, type = 'expense' }) {
  const filtered = (rows || [])
    .filter((row) => row.type === type)
    .sort((a, b) => Number(b.amount) - Number(a.amount));

  const total = filtered.reduce((sum, row) => sum + Number(row.amount), 0);

  if (!filtered.length) {
    return (
      <div className="chart-empty">
        <p>No {type === 'expense' ? 'expenses' : 'income'} recorded in this period.</p>
        <span>Category totals will appear here.</span>
      </div>
    );
  }

  return (
    <ul className="breakdown">
      {filtered.map((row) => {
        const share = total > 0 ? (Number(row.amount) / total) * 100 : 0;
        return (
          <li key={`${row.category_id ?? 'none'}-${row.type}`}>
            <div className="breakdown-top">
              <span className="breakdown-name">
                <i className="legend-dot" style={{ background: row.color }} />
                {row.name}
                <span className="muted small">
                  {formatNumber(row.count)} {Number(row.count) === 1 ? 'entry' : 'entries'}
                </span>
              </span>
              <span className="breakdown-amount">{formatMoney(row.amount, currency)}</span>
            </div>
            <div className="progress">
              <div
                className="progress-fill"
                style={{ width: `${Math.max(share, 2)}%`, background: row.color }}
              />
            </div>
            <span className="breakdown-share">{share.toFixed(1)}% of total</span>
          </li>
        );
      })}
    </ul>
  );
}
