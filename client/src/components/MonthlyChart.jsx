import { formatMoney, monthTitle } from '../format.js';

export default function MonthlyChart({ data, currency }) {
  if (!data?.length) {
    return (
      <div className="chart-empty">
        <p>No activity in this period yet.</p>
        <span>Add your first transaction to see the monthly trend.</span>
      </div>
    );
  }

  const max = Math.max(
    1,
    ...data.flatMap((row) => [Number(row.income), Number(row.expense)])
  );

  return (
    <div className="chart">
      <div className="chart-legend">
        <span>
          <i className="legend-dot income" /> Income
        </span>
        <span>
          <i className="legend-dot expense" /> Expenses
        </span>
      </div>
      <div className="chart-scroll">
        <div
          className="chart-plot"
          style={{ minWidth: Math.max(data.length * 74, 300) }}
        >
          {data.map((row) => {
            const incomeHeight = (Number(row.income) / max) * 100;
            const expenseHeight = (Number(row.expense) / max) * 100;
            return (
              <div className="chart-group" key={row.month}>
                <div className="chart-bars">
                  <div
                    className="chart-bar income"
                    style={{ height: `${Math.max(incomeHeight, row.income > 0 ? 2 : 0)}%` }}
                    title={`Income: ${formatMoney(row.income, currency)}`}
                  />
                  <div
                    className="chart-bar expense"
                    style={{ height: `${Math.max(expenseHeight, row.expense > 0 ? 2 : 0)}%` }}
                    title={`Expenses: ${formatMoney(row.expense, currency)}`}
                  />
                </div>
                <div className="chart-label">{monthTitle(row.month)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
