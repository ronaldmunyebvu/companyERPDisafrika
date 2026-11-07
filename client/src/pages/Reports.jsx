import { useEffect, useState } from 'react';
import { api, queryString } from '../api.js';
import { useAuth } from '../auth.jsx';
import CategoryBreakdown from '../components/CategoryBreakdown.jsx';
import Icon from '../components/Icons.jsx';
import RangePicker from '../components/RangePicker.jsx';
import StatCard from '../components/StatCard.jsx';
import {
  formatMoney,
  formatNumber,
  monthTitle,
  presetRange,
} from '../format.js';

export default function Reports() {
  const { settings } = useAuth();
  const currency = settings?.currency || 'KES';
  const [range, setRange] = useState(() => presetRange('this-year'));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [breakdownType, setBreakdownType] = useState('expense');

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    api
      .get(`/reports${queryString(range)}`)
      .then((result) => {
        if (ignore) return;
        setData(result);
        setError('');
      })
      .catch((requestError) => {
        if (!ignore) setError(requestError.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [range.from, range.to]);

  const totals = data?.totals;
  const previous = data?.previous;
  const exportHref = `/api/transactions/export.csv${queryString(range)}`;

  return (
    <div className="page">
      <div className="page-toolbar">
        <div>
          <h2>Reports</h2>
          <p className="page-subtitle">Understand the numbers behind the business.</p>
        </div>
        <div className="toolbar-actions">
          <a className="btn btn-ghost" href={exportHref} download>
            <Icon name="download" size={16} />
            Export period
          </a>
        </div>
      </div>

      <div className="card range-card">
        <RangePicker range={range} onChange={setRange} />
      </div>

      {error ? (
        <div className="alert alert-error">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="loading-block">
          <span className="spinner" />
          <span>Building your report…</span>
        </div>
      ) : data ? (
        <>
          <div className="stat-grid">
            <StatCard
              label="Income"
              value={formatMoney(totals.income, currency)}
              icon="arrowDown"
              tone="income"
              current={totals.income}
              previous={previous?.income}
            />
            <StatCard
              label="Expenses"
              value={formatMoney(totals.expense, currency)}
              icon="arrowUp"
              tone="expense"
              current={totals.expense}
              previous={previous?.expense}
              invert
            />
            <StatCard
              label="Net balance"
              value={formatMoney(totals.balance, currency)}
              icon="wallet"
              tone="balance"
              hideDelta
              footnote="Income minus expenses"
            />
            <StatCard
              label="Transactions"
              value={formatNumber(totals.count)}
              icon="receipt"
              tone="neutral"
              current={totals.count}
              previous={previous?.count}
            />
          </div>

          {totals.count === 0 ? (
            <div className="card">
              <div className="empty-state">
                <span className="empty-icon">
                  <Icon name="reports" size={28} />
                </span>
                <h3>No activity in this period</h3>
                <p>Choose a different date range or add transactions to see reports.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid-2">
                <section className="card card-wide">
                  <div className="card-head">
                    <div>
                      <h3>Monthly summary</h3>
                      <p className="card-subtitle">Income, expenses and net per month</p>
                    </div>
                  </div>
                  <div className="table-wrap">
                    <table className="table compact">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th className="align-right">Income</th>
                          <th className="align-right">Expenses</th>
                          <th className="align-right">Net</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.monthly.map((row) => {
                          const net = Number(row.income) - Number(row.expense);
                          return (
                            <tr key={row.month}>
                              <td>{monthTitle(row.month)}</td>
                              <td className="align-right amount income">
                                {formatMoney(row.income, currency)}
                              </td>
                              <td className="align-right amount expense">
                                {formatMoney(row.expense, currency)}
                              </td>
                              <td className={`align-right amount ${net >= 0 ? 'income' : 'expense'}`}>
                                {formatMoney(net, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th>Total</th>
                          <th className="align-right">{formatMoney(totals.income, currency)}</th>
                          <th className="align-right">{formatMoney(totals.expense, currency)}</th>
                          <th className="align-right">{formatMoney(totals.balance, currency)}</th>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>

                <section className="card">
                  <div className="card-head">
                    <div>
                      <h3>Category breakdown</h3>
                      <p className="card-subtitle">Share of each category</p>
                    </div>
                    <div className="segmented segmented-sm">
                      <button
                        type="button"
                        className={breakdownType === 'expense' ? 'active' : ''}
                        onClick={() => setBreakdownType('expense')}
                      >
                        Expenses
                      </button>
                      <button
                        type="button"
                        className={breakdownType === 'income' ? 'active' : ''}
                        onClick={() => setBreakdownType('income')}
                      >
                        Income
                      </button>
                    </div>
                  </div>
                  <CategoryBreakdown
                    rows={data.byCategory}
                    currency={currency}
                    type={breakdownType}
                  />
                </section>
              </div>

              <section className="card">
                <div className="card-head">
                  <div>
                    <h3>Payment methods</h3>
                    <p className="card-subtitle">How income was received and expenses paid</p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="table compact">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th className="align-right">Income</th>
                        <th className="align-right">Expenses</th>
                        <th className="align-right">Entries</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byPaymentMethod.map((row) => (
                        <tr key={row.method}>
                          <td>{row.method}</td>
                          <td className="align-right amount income">
                            {formatMoney(row.income, currency)}
                          </td>
                          <td className="align-right amount expense">
                            {formatMoney(row.expense, currency)}
                          </td>
                          <td className="align-right">{formatNumber(row.count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
